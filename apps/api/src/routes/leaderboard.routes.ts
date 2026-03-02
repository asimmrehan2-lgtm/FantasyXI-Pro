import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../config/db';
import { getLeaderboard } from '../config/redis';
import { authenticate } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();

router.get('/tournament/:id', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tournament = await prisma.tournament.findUnique({
      where: { id: req.params.id as string },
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
    }) as any;

    if (!tournament) throw new AppError(404, 'Tournament not found');

    // Get Redis leaderboard (sorted by points)
    const redisBoard = await getLeaderboard(tournament.id, 100);

    // Build enriched response
    let board;
    if (redisBoard.length > 0) {
      board = redisBoard.map((entry: any, idx: number) => {
        const dbEntry = tournament.entries.find((e: any) => e.userId === entry.userId);
        const captain = dbEntry?.fantasyTeam.players.find((p: any) => p.isCaptain)?.matchPlayer.player;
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
    } else {
      // Fall back to DB if Redis is cold
      board = tournament.entries
        .sort((a: any, b: any) => b.fantasyTeam.totalPoints - a.fantasyTeam.totalPoints)
        .map((entry: any, idx: number) => {
          const captain = entry.fantasyTeam.players.find((p: any) => p.isCaptain)?.matchPlayer.player;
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
  } catch (err) {
    next(err);
  }
});

export default router;