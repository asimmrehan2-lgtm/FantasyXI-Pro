import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/db';
import { authenticate, AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getLeaderboard } from '../config/redis';

const router = Router();

const CreateTournamentSchema = z.object({
  name: z.string().min(3).max(50),
  matchId: z.string(),
  maxPlayers: z.number().min(2).max(100),
  entryCoins: z.number().min(0).max(500).default(0),
});

const JoinTournamentSchema = z.object({
  fantasyTeamId: z.string(),
});

router.post('/', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const data = CreateTournamentSchema.parse(req.body);

    const match = await prisma.match.findUnique({ where: { id: data.matchId } });
    if (!match || match.status === 'COMPLETED') {
      throw new AppError(400, 'Invalid or completed match');
    }

    const tournament = await prisma.tournament.create({
      data: {
        ...data,
        creatorId: req.userId!,
      },
    });

    return res.status(201).json(tournament);
  } catch (err) {
    next(err);
  }
});

router.post('/join/:inviteCode', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { fantasyTeamId } = JoinTournamentSchema.parse(req.body);

    const tournament = await prisma.tournament.findUnique({
      where: { inviteCode: req.params.inviteCode as string },
      include: { _count: { select: { entries: true } } },
    });

    if (!tournament) throw new AppError(404, 'Tournament not found');
    if (tournament.status === 'LOCKED' || tournament.status === 'COMPLETED') {
      throw new AppError(400, 'Tournament is locked');
    }
    if (tournament._count.entries >= tournament.maxPlayers) {
      throw new AppError(400, 'Tournament is full');
    }

    // Check team belongs to user and is for this match
    const team = await prisma.fantasyTeam.findFirst({
      where: { id: fantasyTeamId, userId: req.userId!, matchId: tournament.matchId },
    });
    if (!team) throw new AppError(400, 'Invalid team for this tournament');

    // Deduct coins
    if (tournament.entryCoins > 0) {
      const user = await prisma.user.findUnique({ where: { id: req.userId! } });
      if (!user || user.virtualCoins < tournament.entryCoins) {
        throw new AppError(400, 'Insufficient virtual coins');
      }

      await prisma.$transaction([
        prisma.user.update({
          where: { id: req.userId! },
          data: { virtualCoins: { decrement: tournament.entryCoins } },
        }),
        prisma.transaction.create({
          data: {
            userId: req.userId!,
            amount: -tournament.entryCoins,
            type: 'ENTRY_FEE',
            description: `Joined tournament: ${tournament.name}`,
          },
        }),
      ]);
    }

    const entry = await prisma.tournamentEntry.create({
      data: {
        tournamentId: tournament.id,
        userId: req.userId!,
        fantasyTeamId,
      },
    });

    return res.status(201).json(entry);
  } catch (err) {
    next(err);
  }
});

router.get('/:id/leaderboard', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const leaderboard = await getLeaderboard(req.params.id as string);

    // Enrich with user data
    const userIds = leaderboard.map(l => l.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, username: true, avatar: true },
    });

    const entries = await prisma.tournamentEntry.findMany({
      where: { tournamentId: req.params.id as string },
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
  } catch (err) {
    next(err);
  }
});

// ── GET /api/tournaments/invite/:code (public — returns match info) ──────────
router.get('/invite/:code', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const tournament = await prisma.tournament.findUnique({
      where: { inviteCode: req.params.code as string },
      include: {
        match: { include: { homeTeam: true, awayTeam: true } },
        entries: { select: { id: true } },
      },
    }) as any;
    if (!tournament) throw new AppError(404, 'Tournament not found');

    return res.json({
      id: tournament.id,
      name: tournament.name,
      matchId: tournament.matchId,
      maxPlayers: tournament.maxPlayers,
      entryCount: tournament.entries.length,
      status: tournament.status,
      match: tournament.match,
    });
  } catch (err) {
    next(err);
  }
});

export default router;