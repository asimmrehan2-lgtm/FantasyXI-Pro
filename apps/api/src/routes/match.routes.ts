import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../config/db';
import { DataProviderService } from '../services/dataProviderService';
import { authenticate, requireAdmin, AuthRequest } from '../middleware/auth';
import { getCache, setCache } from '../config/redis';
import { AppError } from '../middleware/errorHandler';

const router = Router();

// ── GET /api/matches/live ─────────────────────────────────────────────────────
router.get('/live', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const cacheKey = 'api:matches:live';
    const cached = await getCache(cacheKey);
    if (cached) return res.json(cached);

    // Fetch from provider + sync to DB
    const normalized = await DataProviderService.getLiveMatches();

    for (const m of normalized) {
      // Upsert teams
      const homeTeam = await prisma.cricketTeam.upsert({
        where: { externalId: m.homeTeam.externalId },
        update: { name: m.homeTeam.name, shortName: m.homeTeam.shortName },
        create: { externalId: m.homeTeam.externalId, name: m.homeTeam.name, shortName: m.homeTeam.shortName },
      });
      const awayTeam = await prisma.cricketTeam.upsert({
        where: { externalId: m.awayTeam.externalId },
        update: { name: m.awayTeam.name, shortName: m.awayTeam.shortName },
        create: { externalId: m.awayTeam.externalId, name: m.awayTeam.name, shortName: m.awayTeam.shortName },
      });

      // Upsert match
      await prisma.match.upsert({
        where: { externalId: m.externalId },
        update: { status: m.status, scoreData: m.scoreData as any ?? undefined },
        create: {
          externalId: m.externalId,
          homeTeamId: homeTeam.id,
          awayTeamId: awayTeam.id,
          format: m.format,
          status: m.status,
          venue: m.venue,
          scheduledAt: m.scheduledAt,
          scoreData: m.scoreData as any ?? undefined,
        },
      });
    }

    // Return enriched DB matches
    const matches = await prisma.match.findMany({
      where: { status: { in: ['LIVE', 'UPCOMING'] } },
      include: { homeTeam: true, awayTeam: true },
      orderBy: [
        { status: 'asc' }, // LIVE first
        { scheduledAt: 'asc' },
      ],
    });

    await setCache(cacheKey, matches, 20);
    return res.json(matches);
  } catch (err) {
    next(err);
  }
});

// ── GET /api/matches/debug/espn ───────────────────────────────────────────────
// TEMP: see exactly what ESPN is sending
router.get('/debug/espn', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const matches = await DataProviderService.getLiveMatches();
    return res.json({
      total: matches.length,
      matches: matches.map(m => ({
        id: m.externalId,
        title: m.title,
        format: m.format,
        status: m.status,
        home: m.homeTeam.name,
        away: m.awayTeam.name,
        venue: m.venue,
      }))
    });
  } catch (err) { next(err); }
});

// ── GET /api/matches/debug/status ───────────────────────────────────────────
// TEMP: inspect normalized data including series and score
router.get('/debug/status', async (_req, res, next) => {
  try {
    const matches = await DataProviderService.getLiveMatches();
    return res.json({
      total: matches.length,
      byStatus: {
        live:      matches.filter(m => m.status === 'LIVE').length,
        upcoming:  matches.filter(m => m.status === 'UPCOMING').length,
        completed: matches.filter(m => m.status === 'COMPLETED').length,
      },
      matches: matches.map(m => ({
        id:     m.externalId,
        home:   m.homeTeam.shortName,
        away:   m.awayTeam.shortName,
        status: m.status,
        series: m.seriesName,
        score:  m.scoreData,
      }))
    });
  } catch (err) { next(err); }
});

// ── GET /api/matches/debug/clearcache ───────────────────────────────────────
// One-time administrative route to purge the Redis cache. Remove after use.
router.get('/debug/clearcache', async (_req, res) => {
  const { redis } = await import('../config/redis');
  await redis.flushall();
  res.json({ ok: true, message: 'Cache cleared' });
});

// ── GET /api/matches/:id ──────────────────────────────────────────────────────
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const match = await prisma.match.findUnique({
      where: { id: req.params.id as string },
      include: {
        homeTeam: true,
        awayTeam: true,
        matchPlayers: {
          include: { player: { include: { team: true } } },
          orderBy: { fantasyPoints: 'desc' },
        },
      },
    });
    if (!match) throw new AppError(404, 'Match not found');
    return res.json(match);
  } catch (err) {
    next(err);
  }
});

// ── GET /api/matches/:id/squad ────────────────────────────────────────────────
router.get('/:id/squad', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const match = await prisma.match.findUnique({ where: { id: req.params.id as string } });
    if (!match) throw new AppError(404, 'Match not found');

    const cacheKey = `api:squad:${match.id}`;
    const cached = await getCache(cacheKey);
    if (cached) return res.json(cached);

    // Sync squad from provider
    await DataProviderService.syncMatchToDB(match.externalId);

    // Fetch synced players for this match
    const squad = await prisma.player.findMany({
      where: {
        team: {
          OR: [
            { id: match.homeTeamId },
            { id: match.awayTeamId },
          ],
        },
      },
      include: { team: true },
      orderBy: { credits: 'desc' },
    });

    // Upsert MatchPlayer records
    for (const player of squad) {
      await prisma.matchPlayer.upsert({
        where: { matchId_playerId: { matchId: match.id, playerId: player.id } },
        update: {},
        create: { matchId: match.id, playerId: player.id },
      });
    }

    // Return with matchPlayer IDs
    const matchPlayers = await prisma.matchPlayer.findMany({
      where: { matchId: match.id },
      include: { player: { include: { team: true } } },
      orderBy: { player: { credits: 'desc' } },
    });

    await setCache(cacheKey, matchPlayers, 120);
    return res.json(matchPlayers);
  } catch (err) {
    next(err);
  }
});

// ── GET /api/matches/:id/scorecard ────────────────────────────────────────────
router.get('/:id/scorecard', async (req: Request, res: Response, next: NextFunction) => {
  try {
    // req.params can be string or string[]; ensure we use a single string
    const idParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const match = await prisma.match.findUnique({ where: { id: idParam } });
    if (!match) throw new AppError(404, 'Match not found');

    const scorecard = await DataProviderService.getScorecard(match.externalId);
    if (!scorecard) throw new AppError(503, 'Scorecard not available yet');

    return res.json(scorecard);
  } catch (err) {
    next(err);
  }
});

// ── POST /api/matches/sync (admin) ────────────────────────────────────────────
router.post('/sync', authenticate, requireAdmin, async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await DataProviderService.getLiveMatches();
    return res.json({ ok: true, message: 'Sync triggered' });
  } catch (err) {
    next(err);
  }
});

export default router;