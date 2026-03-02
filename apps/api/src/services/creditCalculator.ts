import { prisma } from '../config/db';
import { logger } from '../config/logger';

interface PlayerStatInput {
  recentRuns: number[];        // last 5 matches
  recentWickets: number[];
  recentFantasyPoints: number[];
  strikeRate: number;
  economy: number;
  selectionPct: number;
}

export function calculatePlayerCredits(stats: PlayerStatInput): number {
  let credit = 7.0; // base

  // Recent form (weighted average, recent more important)
  const weights = [0.35, 0.25, 0.2, 0.12, 0.08];
  const avgFantasyPts = stats.recentFantasyPoints.reduce(
    (sum, pts, i) => sum + pts * (weights[i] || 0),
    0
  );

  // Map avg fantasy points to credit delta
  if (avgFantasyPts >= 80) credit += 4.0;
  else if (avgFantasyPts >= 60) credit += 3.0;
  else if (avgFantasyPts >= 40) credit += 2.0;
  else if (avgFantasyPts >= 20) credit += 1.0;
  else if (avgFantasyPts < 10) credit -= 1.0;

  // Strike rate bonus
  if (stats.strikeRate >= 160) credit += 0.5;
  else if (stats.strikeRate < 100) credit -= 0.5;

  // Economy bonus (bowlers)
  if (stats.economy > 0) {
    if (stats.economy < 6) credit += 0.5;
    else if (stats.economy > 10) credit -= 0.5;
  }

  // Popularity adjustment (high selection = slight credit bump)
  if (stats.selectionPct >= 70) credit += 0.5;

  // Clamp to valid range 6.0 – 12.0
  return Math.min(12.0, Math.max(6.0, parseFloat(credit.toFixed(1))));
}

export async function updateAllPlayerCredits(matchId: string): Promise<void> {
  const matchPlayers = await prisma.matchPlayer.findMany({
    where: { matchId },
    include: {
      player: {
        include: {
          creditHistory: { orderBy: { createdAt: 'desc' }, take: 5 },
        },
      },
    },
  });

  for (const mp of matchPlayers) {
    const player = mp.player;
    
    // Fetch last 5 fantasy points from PointsLog aggregation
    const recentLogs = await prisma.pointsLog.groupBy({
      by: ['matchPlayerId'],
      where: { matchPlayerId: mp.id },
      _sum: { points: true },
    });

    const totalPoints = recentLogs[0]?._sum.points || 0;

    const stats: PlayerStatInput = {
      recentRuns: [],
      recentWickets: [],
      recentFantasyPoints: [totalPoints],
      strikeRate: (mp.batting as Record<string, number> | null)?.sr || 0,
      economy: (mp.bowling as Record<string, number> | null)?.economy || 0,
      selectionPct: player.selectionPct,
    };

    const newCredit = calculatePlayerCredits(stats);
    const oldCredit = player.credits;

    if (Math.abs(newCredit - oldCredit) >= 0.5) {
      await prisma.$transaction([
        prisma.player.update({
          where: { id: player.id },
          data: { credits: newCredit },
        }),
        prisma.creditHistory.create({
          data: {
            playerId: player.id,
            oldCredit,
            newCredit,
            reason: 'Post-match performance update',
          },
        }),
      ]);

      logger.info(`Credit updated: ${player.name} ${oldCredit} → ${newCredit}`);
    }
  }
}