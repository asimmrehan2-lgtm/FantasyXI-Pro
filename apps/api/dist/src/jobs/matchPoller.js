"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startMatchPoller = startMatchPoller;
const dataProviderService_1 = require("../services/dataProviderService");
const fantasyPointsEngine_1 = require("../services/fantasyPointsEngine");
const db_1 = require("../config/db");
const logger_1 = require("../config/logger");
const redis_1 = require("../config/redis");
async function startMatchPoller() {
    const providerName = process.env.DATA_PROVIDER === 'espn' ? 'ESPN' : 'Cricbuzz';
    logger_1.logger.info(`🔄 ${providerName} match poller started`);
    // ── Poll live matches on configured interval (default 20s) ────────────────
    const interval = Number(process.env.POLL_INTERVAL_MS) || 20000;
    setInterval(async () => {
        try {
            const matches = await dataProviderService_1.DataProviderService.getLiveMatches();
            for (const m of matches) {
                // Upsert teams + match into DB
                const homeTeam = await db_1.prisma.cricketTeam.upsert({
                    where: { externalId: m.homeTeam.externalId },
                    update: { name: m.homeTeam.name, shortName: m.homeTeam.shortName },
                    create: {
                        externalId: m.homeTeam.externalId,
                        name: m.homeTeam.name,
                        shortName: m.homeTeam.shortName,
                    },
                });
                const awayTeam = await db_1.prisma.cricketTeam.upsert({
                    where: { externalId: m.awayTeam.externalId },
                    update: { name: m.awayTeam.name, shortName: m.awayTeam.shortName },
                    create: {
                        externalId: m.awayTeam.externalId,
                        name: m.awayTeam.name,
                        shortName: m.awayTeam.shortName,
                    },
                });
                const dbMatch = await db_1.prisma.match.upsert({
                    where: { externalId: m.externalId },
                    update: {
                        status: m.status,
                        // Prisma JSON fields expect a serializable value; cast to any to satisfy types
                        scoreData: Array.isArray(m.scoreData) ? m.scoreData : [],
                    },
                    create: {
                        externalId: m.externalId,
                        homeTeamId: homeTeam.id,
                        awayTeamId: awayTeam.id,
                        format: m.format,
                        status: m.status,
                        venue: m.venue,
                        scheduledAt: m.scheduledAt,
                        // same casting on create path
                        scoreData: Array.isArray(m.scoreData) ? m.scoreData : [],
                    },
                });
                // ── Only process ball events for LIVE matches ──
                if (m.status !== 'LIVE')
                    continue;
                // Lock at toss time
                if (!dbMatch.lockedAt) {
                    await db_1.prisma.match.update({
                        where: { id: dbMatch.id },
                        data: { lockedAt: new Date() },
                    });
                    logger_1.logger.info(`[Poller] Match locked: ${m.homeTeam.shortName} vs ${m.awayTeam.shortName}`);
                }
                // Ball-by-ball events
                const balls = await dataProviderService_1.DataProviderService.getBallByBall(m.externalId);
                for (const ball of balls) {
                    const ballKey = `processed:ball:${m.externalId}:${ball.ball}`;
                    const alreadyDone = await redis_1.redis.get(ballKey);
                    if (alreadyDone)
                        continue;
                    await (0, fantasyPointsEngine_1.processBallEvent)(ball, dbMatch.id);
                    // Mark as processed (expire after 48h)
                    await redis_1.redis.set(ballKey, '1', 'EX', 172800);
                }
            }
        }
        catch (err) {
            logger_1.logger.error('[Poller] Error in match poll cycle', err);
        }
    }, 20000);
    // ── Sync squads for UPCOMING matches every 10 min ───────────────────────────
    setInterval(async () => {
        try {
            const upcoming = await db_1.prisma.match.findMany({
                where: { status: 'UPCOMING' },
                orderBy: { scheduledAt: 'asc' },
                take: 5,
            });
            for (const m of upcoming) {
                await dataProviderService_1.DataProviderService.syncMatchToDB(m.externalId);
            }
        }
        catch (err) {
            logger_1.logger.error('[Poller] Squad sync error', err);
        }
    }, 10 * 60 * 1000);
}
