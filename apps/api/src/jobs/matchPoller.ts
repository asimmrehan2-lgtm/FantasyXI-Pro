import { DataProviderService } from '../services/dataProviderService';
import { processBallEvent } from '../services/fantasyPointsEngine';
import { prisma } from '../config/db';
import { logger } from '../config/logger';
import { redis } from '../config/redis';

export async function startMatchPoller(): Promise<void> {
  const providerName = process.env.DATA_PROVIDER === 'espn' ? 'ESPN' : 'Cricbuzz';
  logger.info(`🔄 ${providerName} match poller started`);

  // ── Poll live matches on configured interval (default 20s) ────────────────
  const interval = Number(process.env.POLL_INTERVAL_MS) || 20_000;
  setInterval(async () => {
    try {
      const matches = await DataProviderService.getLiveMatches();

      for (const m of matches) {
        // Upsert teams + match into DB
        const homeTeam = await prisma.cricketTeam.upsert({
          where:  { externalId: m.homeTeam.externalId },
          update: { name: m.homeTeam.name, shortName: m.homeTeam.shortName },
          create: {
            externalId: m.homeTeam.externalId,
            name:       m.homeTeam.name,
            shortName:  m.homeTeam.shortName,
          },
        });

        const awayTeam = await prisma.cricketTeam.upsert({
          where:  { externalId: m.awayTeam.externalId },
          update: { name: m.awayTeam.name, shortName: m.awayTeam.shortName },
          create: {
            externalId: m.awayTeam.externalId,
            name:       m.awayTeam.name,
            shortName:  m.awayTeam.shortName,
          },
        });

        const dbMatch = await prisma.match.upsert({
          where:  { externalId: m.externalId },
          update: {
            status:    m.status,
            // Prisma JSON fields expect a serializable value; cast to any to satisfy types
          scoreData: Array.isArray(m.scoreData) ? (m.scoreData as any) : ([] as any),
          },
          create: {
            externalId:  m.externalId,
            homeTeamId:  homeTeam.id,
            awayTeamId:  awayTeam.id,
            format:      m.format,
            status:      m.status,
            venue:       m.venue,
            scheduledAt: m.scheduledAt,
            // same casting on create path
            scoreData:   Array.isArray(m.scoreData) ? (m.scoreData as any) : ([] as any),
          },
        });

        // ── Only process ball events for LIVE matches ──
        if (m.status !== 'LIVE') continue;

        // Lock at toss time
        if (!dbMatch.lockedAt) {
          await prisma.match.update({
            where: { id: dbMatch.id },
            data:  { lockedAt: new Date() },
          });
          logger.info(`[Poller] Match locked: ${m.homeTeam.shortName} vs ${m.awayTeam.shortName}`);
        }

        // Ball-by-ball events
        const balls = await DataProviderService.getBallByBall(m.externalId);

        for (const ball of balls) {
          const ballKey = `processed:ball:${m.externalId}:${ball.ball}`;
          const alreadyDone = await redis.get(ballKey);
          if (alreadyDone) continue;

          await processBallEvent(ball, dbMatch.id);

          // Mark as processed (expire after 48h)
          await redis.set(ballKey, '1', 'EX', 172800);
        }
      }
    } catch (err) {
      logger.error('[Poller] Error in match poll cycle', err);
    }
  }, 20_000);

  // ── Sync squads for UPCOMING matches every 10 min ───────────────────────────
  setInterval(async () => {
    try {
      const upcoming = await prisma.match.findMany({
        where: { status: 'UPCOMING' },
        orderBy: { scheduledAt: 'asc' },
        take: 5,
      });

      for (const m of upcoming) {
        await DataProviderService.syncMatchToDB(m.externalId);
      }
    } catch (err) {
      logger.error('[Poller] Squad sync error', err);
    }
  }, 10 * 60 * 1000);
}