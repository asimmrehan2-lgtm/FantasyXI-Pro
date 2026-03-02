"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../config/db");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const redis_1 = require("../config/redis");
const router = (0, express_1.Router)();
const CreateTournamentSchema = zod_1.z.object({
    name: zod_1.z.string().min(3).max(50),
    matchId: zod_1.z.string(),
    maxPlayers: zod_1.z.number().min(2).max(100),
    entryCoins: zod_1.z.number().min(0).max(500).default(0),
});
const JoinTournamentSchema = zod_1.z.object({
    fantasyTeamId: zod_1.z.string(),
});
router.post('/', auth_1.authenticate, async (req, res, next) => {
    try {
        const data = CreateTournamentSchema.parse(req.body);
        const match = await db_1.prisma.match.findUnique({ where: { id: data.matchId } });
        if (!match || match.status === 'COMPLETED') {
            throw new errorHandler_1.AppError(400, 'Invalid or completed match');
        }
        const tournament = await db_1.prisma.tournament.create({
            data: {
                ...data,
                creatorId: req.userId,
            },
        });
        return res.status(201).json(tournament);
    }
    catch (err) {
        next(err);
    }
});
router.post('/join/:inviteCode', auth_1.authenticate, async (req, res, next) => {
    try {
        const { fantasyTeamId } = JoinTournamentSchema.parse(req.body);
        const tournament = await db_1.prisma.tournament.findUnique({
            where: { inviteCode: req.params.inviteCode },
            include: { _count: { select: { entries: true } } },
        });
        if (!tournament)
            throw new errorHandler_1.AppError(404, 'Tournament not found');
        if (tournament.status === 'LOCKED' || tournament.status === 'COMPLETED') {
            throw new errorHandler_1.AppError(400, 'Tournament is locked');
        }
        if (tournament._count.entries >= tournament.maxPlayers) {
            throw new errorHandler_1.AppError(400, 'Tournament is full');
        }
        // Check team belongs to user and is for this match
        const team = await db_1.prisma.fantasyTeam.findFirst({
            where: { id: fantasyTeamId, userId: req.userId, matchId: tournament.matchId },
        });
        if (!team)
            throw new errorHandler_1.AppError(400, 'Invalid team for this tournament');
        // Deduct coins
        if (tournament.entryCoins > 0) {
            const user = await db_1.prisma.user.findUnique({ where: { id: req.userId } });
            if (!user || user.virtualCoins < tournament.entryCoins) {
                throw new errorHandler_1.AppError(400, 'Insufficient virtual coins');
            }
            await db_1.prisma.$transaction([
                db_1.prisma.user.update({
                    where: { id: req.userId },
                    data: { virtualCoins: { decrement: tournament.entryCoins } },
                }),
                db_1.prisma.transaction.create({
                    data: {
                        userId: req.userId,
                        amount: -tournament.entryCoins,
                        type: 'ENTRY_FEE',
                        description: `Joined tournament: ${tournament.name}`,
                    },
                }),
            ]);
        }
        const entry = await db_1.prisma.tournamentEntry.create({
            data: {
                tournamentId: tournament.id,
                userId: req.userId,
                fantasyTeamId,
            },
        });
        return res.status(201).json(entry);
    }
    catch (err) {
        next(err);
    }
});
router.get('/:id/leaderboard', auth_1.authenticate, async (req, res, next) => {
    try {
        const leaderboard = await (0, redis_1.getLeaderboard)(req.params.id);
        // Enrich with user data
        const userIds = leaderboard.map(l => l.userId);
        const users = await db_1.prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, username: true, avatar: true },
        });
        const entries = await db_1.prisma.tournamentEntry.findMany({
            where: { tournamentId: req.params.id },
            include: {
                fantasyTeam: {
                    include: {
                        players: {
                            where: { isCaptain: true },
                            include: { matchPlayer: { include: { player: true } } },
                        },
                    },
                },
            },
        });
        const enriched = leaderboard.map(l => {
            const user = users.find(u => u.id === l.userId);
            const entry = entries.find(e => e.userId === l.userId);
            const captain = entry?.fantasyTeam.players[0]?.matchPlayer.player;
            return {
                ...l,
                username: user?.username,
                avatar: user?.avatar,
                captainName: captain?.name,
            };
        });
        return res.json(enriched);
    }
    catch (err) {
        next(err);
    }
});
// ── GET /api/tournaments/invite/:code (public — returns match info) ──────────
router.get('/invite/:code', async (req, res, next) => {
    try {
        const tournament = await db_1.prisma.tournament.findUnique({
            where: { inviteCode: req.params.code },
            include: {
                match: { include: { homeTeam: true, awayTeam: true } },
                entries: { select: { id: true } },
            },
        });
        if (!tournament)
            throw new errorHandler_1.AppError(404, 'Tournament not found');
        return res.json({
            id: tournament.id,
            name: tournament.name,
            matchId: tournament.matchId,
            maxPlayers: tournament.maxPlayers,
            entryCount: tournament.entries.length,
            status: tournament.status,
            match: tournament.match,
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
