"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../config/db");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
const CreateTeamSchema = zod_1.z.object({
    matchId: zod_1.z.string(),
    name: zod_1.z.string().min(1).max(30).optional(),
    players: zod_1.z.array(zod_1.z.object({
        matchPlayerId: zod_1.z.string(),
        isCaptain: zod_1.z.boolean().default(false),
        isViceCaptain: zod_1.z.boolean().default(false),
    })).length(11),
});
router.post('/', auth_1.authenticate, async (req, res, next) => {
    try {
        const { matchId, name, players } = CreateTeamSchema.parse(req.body);
        // Validation checks
        const captains = players.filter(p => p.isCaptain);
        const vcs = players.filter(p => p.isViceCaptain);
        if (captains.length !== 1)
            throw new errorHandler_1.AppError(400, 'Must select exactly 1 captain');
        if (vcs.length !== 1)
            throw new errorHandler_1.AppError(400, 'Must select exactly 1 vice captain');
        if (players.some(p => p.isCaptain && p.isViceCaptain)) {
            throw new errorHandler_1.AppError(400, 'Captain and vice captain must be different players');
        }
        // Fetch match players with their details
        const matchPlayerIds = players.map(p => p.matchPlayerId);
        const matchPlayers = await db_1.prisma.matchPlayer.findMany({
            where: { id: { in: matchPlayerIds }, matchId },
            include: { player: true },
        });
        if (matchPlayers.length !== 11)
            throw new errorHandler_1.AppError(400, 'Invalid players selected');
        // Credit check (total <= 100)
        const totalCredits = matchPlayers.reduce((sum, mp) => sum + mp.player.credits, 0);
        if (totalCredits > 100)
            throw new errorHandler_1.AppError(400, `Total credits ${totalCredits.toFixed(1)} exceeds 100`);
        // Role validation
        const roles = matchPlayers.map(mp => mp.player.role);
        const wks = roles.filter(r => r === 'WICKETKEEPER').length;
        const bats = roles.filter(r => r === 'BATSMAN').length;
        const ars = roles.filter(r => r === 'ALL_ROUNDER').length;
        const bwls = roles.filter(r => r === 'BOWLER').length;
        if (wks < 1 || wks > 4)
            throw new errorHandler_1.AppError(400, 'Need 1–4 wicketkeepers');
        if (bats < 3 || bats > 6)
            throw new errorHandler_1.AppError(400, 'Need 3–6 batsmen');
        if (ars < 1 || ars > 4)
            throw new errorHandler_1.AppError(400, 'Need 1–4 all-rounders');
        if (bwls < 3 || bwls > 6)
            throw new errorHandler_1.AppError(400, 'Need 3–6 bowlers');
        // Max 7 from same team
        const teamCounts = matchPlayers.reduce((acc, mp) => {
            acc[mp.player.teamId] = (acc[mp.player.teamId] || 0) + 1;
            return acc;
        }, {});
        if (Object.values(teamCounts).some(c => c > 7)) {
            throw new errorHandler_1.AppError(400, 'Max 7 players from one team');
        }
        // Create fantasy team
        const match = await db_1.prisma.match.findUnique({ where: { id: matchId } });
        if (match?.status !== 'UPCOMING')
            throw new errorHandler_1.AppError(400, 'Match is locked or started');
        const fantasyTeam = await db_1.prisma.fantasyTeam.create({
            data: {
                userId: req.userId,
                matchId,
                name: name || 'My Team',
                players: {
                    create: players.map(p => ({
                        matchPlayerId: p.matchPlayerId,
                        isCaptain: p.isCaptain,
                        isViceCaptain: p.isViceCaptain,
                    })),
                },
            },
            include: {
                players: { include: { matchPlayer: { include: { player: true } } } },
            },
        });
        return res.status(201).json(fantasyTeam);
    }
    catch (err) {
        next(err);
    }
});
router.get('/my/:matchId', auth_1.authenticate, async (req, res, next) => {
    try {
        const teams = await db_1.prisma.fantasyTeam.findMany({
            where: { userId: req.userId, matchId: req.params.matchId },
            include: {
                players: {
                    include: {
                        matchPlayer: {
                            include: { player: { include: { team: true } } },
                        },
                    },
                },
            },
        });
        return res.json(teams);
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
