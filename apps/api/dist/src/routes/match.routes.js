"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../config/db");
const dataProviderService_1 = require("../services/dataProviderService");
const auth_1 = require("../middleware/auth");
const redis_1 = require("../config/redis");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
// ── GET /api/matches/live ─────────────────────────────────────────────────────
router.get('/live', async (_req, res, next) => {
    try {
        const cacheKey = 'api:matches:live';
        const cached = await (0, redis_1.getCache)(cacheKey);
        if (cached)
            return res.json(cached);
        // Fetch from provider + sync to DB
        const normalized = await dataProviderService_1.DataProviderService.getLiveMatches();
        for (const m of normalized) {
            // Upsert teams
            const homeTeam = await db_1.prisma.cricketTeam.upsert({
                where: { externalId: m.homeTeam.externalId },
                update: { name: m.homeTeam.name, shortName: m.homeTeam.shortName },
                create: { externalId: m.homeTeam.externalId, name: m.homeTeam.name, shortName: m.homeTeam.shortName },
            });
            const awayTeam = await db_1.prisma.cricketTeam.upsert({
                where: { externalId: m.awayTeam.externalId },
                update: { name: m.awayTeam.name, shortName: m.awayTeam.shortName },
                create: { externalId: m.awayTeam.externalId, name: m.awayTeam.name, shortName: m.awayTeam.shortName },
            });
            // Upsert match
            await db_1.prisma.match.upsert({
                where: { externalId: m.externalId },
                update: { status: m.status, scoreData: m.scoreData ?? undefined },
                create: {
                    externalId: m.externalId,
                    homeTeamId: homeTeam.id,
                    awayTeamId: awayTeam.id,
                    format: m.format,
                    status: m.status,
                    venue: m.venue,
                    scheduledAt: m.scheduledAt,
                    scoreData: m.scoreData ?? undefined,
                },
            });
        }
        // Return enriched DB matches
        const matches = await db_1.prisma.match.findMany({
            where: { status: { in: ['LIVE', 'UPCOMING'] } },
            include: { homeTeam: true, awayTeam: true },
            orderBy: [
                { status: 'asc' }, // LIVE first
                { scheduledAt: 'asc' },
            ],
        });
        await (0, redis_1.setCache)(cacheKey, matches, 20);
        return res.json(matches);
    }
    catch (err) {
        next(err);
    }
});
// ── GET /api/matches/debug/espn ───────────────────────────────────────────────
// TEMP: see exactly what ESPN is sending
router.get('/debug/espn', async (_req, res, next) => {
    try {
        const matches = await dataProviderService_1.DataProviderService.getLiveMatches();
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
    }
    catch (err) {
        next(err);
    }
});
// ── GET /api/matches/debug/status ───────────────────────────────────────────
// TEMP: inspect normalized data including series and score
router.get('/debug/status', async (_req, res, next) => {
    try {
        const matches = await dataProviderService_1.DataProviderService.getLiveMatches();
        return res.json({
            total: matches.length,
            byStatus: {
                live: matches.filter(m => m.status === 'LIVE').length,
                upcoming: matches.filter(m => m.status === 'UPCOMING').length,
                completed: matches.filter(m => m.status === 'COMPLETED').length,
            },
            matches: matches.map(m => ({
                id: m.externalId,
                home: m.homeTeam.shortName,
                away: m.awayTeam.shortName,
                status: m.status,
                series: m.seriesName,
                score: m.scoreData,
            }))
        });
    }
    catch (err) {
        next(err);
    }
});
// ── GET /api/matches/debug/clearcache ───────────────────────────────────────
// One-time administrative route to purge the Redis cache. Remove after use.
router.get('/debug/clearcache', async (_req, res) => {
    const { redis } = await Promise.resolve().then(() => __importStar(require('../config/redis')));
    await redis.flushall();
    res.json({ ok: true, message: 'Cache cleared' });
});
// ── GET /api/matches/:id ──────────────────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
    try {
        const match = await db_1.prisma.match.findUnique({
            where: { id: req.params.id },
            include: {
                homeTeam: true,
                awayTeam: true,
                matchPlayers: {
                    include: { player: { include: { team: true } } },
                    orderBy: { fantasyPoints: 'desc' },
                },
            },
        });
        if (!match)
            throw new errorHandler_1.AppError(404, 'Match not found');
        return res.json(match);
    }
    catch (err) {
        next(err);
    }
});
// ── GET /api/matches/:id/squad ────────────────────────────────────────────────
router.get('/:id/squad', async (req, res, next) => {
    try {
        const match = await db_1.prisma.match.findUnique({ where: { id: req.params.id } });
        if (!match)
            throw new errorHandler_1.AppError(404, 'Match not found');
        const cacheKey = `api:squad:${match.id}`;
        const cached = await (0, redis_1.getCache)(cacheKey);
        if (cached)
            return res.json(cached);
        // Sync squad from provider
        await dataProviderService_1.DataProviderService.syncMatchToDB(match.externalId);
        // Fetch synced players for this match
        const squad = await db_1.prisma.player.findMany({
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
            await db_1.prisma.matchPlayer.upsert({
                where: { matchId_playerId: { matchId: match.id, playerId: player.id } },
                update: {},
                create: { matchId: match.id, playerId: player.id },
            });
        }
        // Return with matchPlayer IDs
        const matchPlayers = await db_1.prisma.matchPlayer.findMany({
            where: { matchId: match.id },
            include: { player: { include: { team: true } } },
            orderBy: { player: { credits: 'desc' } },
        });
        await (0, redis_1.setCache)(cacheKey, matchPlayers, 120);
        return res.json(matchPlayers);
    }
    catch (err) {
        next(err);
    }
});
// ── GET /api/matches/:id/scorecard ────────────────────────────────────────────
router.get('/:id/scorecard', async (req, res, next) => {
    try {
        // req.params can be string or string[]; ensure we use a single string
        const idParam = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const match = await db_1.prisma.match.findUnique({ where: { id: idParam } });
        if (!match)
            throw new errorHandler_1.AppError(404, 'Match not found');
        const scorecard = await dataProviderService_1.DataProviderService.getScorecard(match.externalId);
        if (!scorecard)
            throw new errorHandler_1.AppError(503, 'Scorecard not available yet');
        return res.json(scorecard);
    }
    catch (err) {
        next(err);
    }
});
// ── POST /api/matches/sync (admin) ────────────────────────────────────────────
router.post('/sync', auth_1.authenticate, auth_1.requireAdmin, async (_req, res, next) => {
    try {
        await dataProviderService_1.DataProviderService.getLiveMatches();
        return res.json({ ok: true, message: 'Sync triggered' });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
