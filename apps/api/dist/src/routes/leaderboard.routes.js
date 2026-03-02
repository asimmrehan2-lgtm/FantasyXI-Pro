"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const db_1 = require("../config/db");
const redis_1 = require("../config/redis");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const router = (0, express_1.Router)();
router.get('/tournament/:id', auth_1.authenticate, async (req, res, next) => {
    try {
        const tournament = await db_1.prisma.tournament.findUnique({
            where: { id: req.params.id },
            include: {
                match: { include: { homeTeam: true, awayTeam: true } },
                entries: {
                    include: {
                        user: { select: { id: true, username: true, avatar: true } },
                        fantasyTeam: {
                            include: {
                                players: {
                                    include: {
                                        matchPlayer: {
                                            include: { player: true },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });
        if (!tournament)
            throw new errorHandler_1.AppError(404, 'Tournament not found');
        // Get Redis leaderboard (sorted by points)
        const redisBoard = await (0, redis_1.getLeaderboard)(tournament.id, 100);
        // Build enriched response
        let board;
        if (redisBoard.length > 0) {
            board = redisBoard.map((entry, idx) => {
                const dbEntry = tournament.entries.find((e) => e.userId === entry.userId);
                const captain = dbEntry?.fantasyTeam.players.find((p) => p.isCaptain)?.matchPlayer.player;
                return {
                    rank: idx + 1,
                    userId: entry.userId,
                    username: dbEntry?.user.username,
                    avatar: dbEntry?.user.avatar,
                    totalPoints: entry.score,
                    captainName: captain?.name,
                    teamName: dbEntry?.fantasyTeam.name,
                };
            });
        }
        else {
            // Fall back to DB if Redis is cold
            board = tournament.entries
                .sort((a, b) => b.fantasyTeam.totalPoints - a.fantasyTeam.totalPoints)
                .map((entry, idx) => {
                const captain = entry.fantasyTeam.players.find((p) => p.isCaptain)?.matchPlayer.player;
                return {
                    rank: idx + 1,
                    userId: entry.userId,
                    username: entry.user.username,
                    avatar: entry.user.avatar,
                    totalPoints: entry.fantasyTeam.totalPoints,
                    captainName: captain?.name,
                    teamName: entry.fantasyTeam.name,
                };
            });
        }
        return res.json({
            tournament: {
                id: tournament.id,
                name: tournament.name,
                status: tournament.status,
                inviteCode: tournament.inviteCode,
                maxPlayers: tournament.maxPlayers,
                match: tournament.match,
                entryCount: tournament.entries.length,
            },
            leaderboard: board,
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
