import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../config/db';
import { authenticate, AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();

const CreateTeamSchema = z.object({
  matchId: z.string(),
  name: z.string().min(1).max(30).optional(),
  players: z.array(z.object({
    matchPlayerId: z.string(),
    isCaptain: z.boolean().default(false),
    isViceCaptain: z.boolean().default(false),
  })).length(11),
});

router.post('/', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { matchId, name, players } = CreateTeamSchema.parse(req.body);

    // Validation checks
    const captains = players.filter(p => p.isCaptain);
    const vcs = players.filter(p => p.isViceCaptain);
    if (captains.length !== 1) throw new AppError(400, 'Must select exactly 1 captain');
    if (vcs.length !== 1) throw new AppError(400, 'Must select exactly 1 vice captain');
    if (players.some(p => p.isCaptain && p.isViceCaptain)) {
      throw new AppError(400, 'Captain and vice captain must be different players');
    }

    // Fetch match players with their details
    const matchPlayerIds = players.map(p => p.matchPlayerId);
    const matchPlayers = await prisma.matchPlayer.findMany({
      where: { id: { in: matchPlayerIds }, matchId },
      include: { player: true },
    });

    if (matchPlayers.length !== 11) throw new AppError(400, 'Invalid players selected');

    // Credit check (total <= 100)
    const totalCredits = matchPlayers.reduce((sum, mp) => sum + mp.player.credits, 0);
    if (totalCredits > 100) throw new AppError(400, `Total credits ${totalCredits.toFixed(1)} exceeds 100`);

    // Role validation
    const roles = matchPlayers.map(mp => mp.player.role);
    const wks = roles.filter(r => r === 'WICKETKEEPER').length;
    const bats = roles.filter(r => r === 'BATSMAN').length;
    const ars = roles.filter(r => r === 'ALL_ROUNDER').length;
    const bwls = roles.filter(r => r === 'BOWLER').length;

    if (wks < 1 || wks > 4) throw new AppError(400, 'Need 1–4 wicketkeepers');
    if (bats < 3 || bats > 6) throw new AppError(400, 'Need 3–6 batsmen');
    if (ars < 1 || ars > 4) throw new AppError(400, 'Need 1–4 all-rounders');
    if (bwls < 3 || bwls > 6) throw new AppError(400, 'Need 3–6 bowlers');

    // Max 7 from same team
    const teamCounts = matchPlayers.reduce<Record<string, number>>((acc, mp) => {
      acc[mp.player.teamId] = (acc[mp.player.teamId] || 0) + 1;
      return acc;
    }, {});
    if (Object.values(teamCounts).some(c => c > 7)) {
      throw new AppError(400, 'Max 7 players from one team');
    }

    // Create fantasy team
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (match?.status !== 'UPCOMING') throw new AppError(400, 'Match is locked or started');

    const fantasyTeam = await prisma.fantasyTeam.create({
      data: {
        userId: req.userId!,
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
  } catch (err) {
    next(err);
  }
});

router.get('/my/:matchId', authenticate, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const teams = await prisma.fantasyTeam.findMany({
      where: { userId: req.userId!, matchId: req.params.matchId as string },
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
  } catch (err) {
    next(err);
  }
});

export default router;