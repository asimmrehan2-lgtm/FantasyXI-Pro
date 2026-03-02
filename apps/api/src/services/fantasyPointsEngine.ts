import { prisma } from '../config/db';
import { BallEvent } from './dataProviderService';
import { logger } from '../config/logger';
import { getIO } from '../socket';

// ─── Points Config ────────────────────────────────────────────────────────────

const POINTS = {
  batting: {
    perRun: 1,
    boundary: 1,
    six: 2,
    fifty: 8,
    century: 16,
    duck: -2,
    srBonus: [
      { min: 170, pts: 6 },
      { min: 150, pts: 4 },
      { min: 130, pts: 2 },
      { max: 70, min: 60, pts: -2 },
      { max: 60, min: 50, pts: -4 },
      { max: 50, pts: -6 },
    ],
  },
  bowling: {
    perWicket: 25,
    threeWickets: 8,
    fourWickets: 16,
    fiveWickets: 25,
    maiden: 12,
    economyBonus: [
      { max: 5, pts: 6 },
      { min: 5, max: 6, pts: 4 },
      { min: 6, max: 7, pts: 2 },
      { min: 10, max: 11, pts: -2 },
      { min: 11, max: 12, pts: -4 },
      { min: 12, pts: -6 },
    ],
  },
  fielding: {
    catch: 8,
    stumping: 12,
    directRunOut: 6,
    indirectRunOut: 4,
  },
};

// ─── Stat Accumulators ────────────────────────────────────────────────────────

interface BattingStats {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  isDuck: boolean;
}

interface BowlingStats {
  wickets: number;
  legalBalls: number;
  runsConceded: number;
  maidens: number;
}

interface FieldingStats {
  catches: number;
  stumpings: number;
  directRunOuts: number;
  indirectRunOuts: number;
}

// ─── Points Calculators ───────────────────────────────────────────────────────

export function calculateBattingPoints(stats: BattingStats): number {
  let pts = 0;
  const { runs, balls, fours, sixes, isOut, isDuck } = stats;

  // Base points
  pts += runs * POINTS.batting.perRun;
  pts += fours * POINTS.batting.boundary;
  pts += sixes * POINTS.batting.six;

  // Milestones
  if (runs >= 100) pts += POINTS.batting.century;
  else if (runs >= 50) pts += POINTS.batting.fifty;

  // Duck
  if (isDuck && isOut) pts += POINTS.batting.duck;

  // Strike Rate (min 10 balls)
  if (balls >= 10) {
    const sr = (runs / balls) * 100;
    if (sr >= 170) pts += 6;
    else if (sr >= 150) pts += 4;
    else if (sr >= 130) pts += 2;
    else if (sr >= 60 && sr < 70) pts -= 2;
    else if (sr >= 50 && sr < 60) pts -= 4;
    else if (sr < 50) pts -= 6;
  }

  return pts;
}

export function calculateBowlingPoints(stats: BowlingStats): number {
  let pts = 0;
  const { wickets, legalBalls, runsConceded, maidens } = stats;

  // Per wicket
  pts += wickets * POINTS.bowling.perWicket;

  // Wicket bonuses
  if (wickets >= 5) pts += POINTS.bowling.fiveWickets;
  else if (wickets >= 4) pts += POINTS.bowling.fourWickets;
  else if (wickets >= 3) pts += POINTS.bowling.threeWickets;

  // Maidens
  pts += maidens * POINTS.bowling.maiden;

  // Economy (min 2 overs = 12 balls)
  if (legalBalls >= 12) {
    const overs = legalBalls / 6;
    const economy = runsConceded / overs;

    if (economy < 5) pts += 6;
    else if (economy < 6) pts += 4;
    else if (economy < 7) pts += 2;
    else if (economy >= 10 && economy < 11) pts -= 2;
    else if (economy >= 11 && economy < 12) pts -= 4;
    else if (economy >= 12) pts -= 6;
  }

  return pts;
}

export function calculateFieldingPoints(stats: FieldingStats): number {
  return (
    stats.catches * POINTS.fielding.catch +
    stats.stumpings * POINTS.fielding.stumping +
    stats.directRunOuts * POINTS.fielding.directRunOut +
    stats.indirectRunOuts * POINTS.fielding.indirectRunOut
  );
}

export function applyMultiplier(
  points: number,
  isCaptain: boolean,
  isViceCaptain: boolean
): number {
  if (isCaptain) return points * 2;
  if (isViceCaptain) return points * 1.5;
  return points;
}

// ─── Live Ball Processor ──────────────────────────────────────────────────────

export async function processBallEvent(event: BallEvent, matchId: string): Promise<void> {
  try {
    const io = getIO();

    // Get match players
    const [batsman, bowler] = await Promise.all([
      prisma.matchPlayer.findFirst({
        where: {
          matchId,
          player: { externalId: event.batsmanExternalId },
        },
        include: { player: true },
      }),
      prisma.matchPlayer.findFirst({
        where: {
          matchId,
          player: { externalId: event.bowlerExternalId },
        },
        include: { player: true },
      }),
    ]);

    if (!batsman || !bowler) return;

    const pointsToLog: Array<{
      matchPlayerId: string;
      event: string;
      points: number;
      description: string;
      ball: string;
    }> = [];

    // ── Batting events ──
    if (event.runs > 0) {
      const runPts = event.runs;
      pointsToLog.push({
        matchPlayerId: batsman.id,
        event: 'RUN',
        points: runPts,
        description: `${event.runs} run(s)`,
        ball: event.ball,
      });

      if (event.isSix) {
        pointsToLog.push({
          matchPlayerId: batsman.id,
          event: 'SIX',
          points: POINTS.batting.six,
          description: 'Six hit bonus',
          ball: event.ball,
        });
      } else if (event.isFour) {
        pointsToLog.push({
          matchPlayerId: batsman.id,
          event: 'FOUR',
          points: POINTS.batting.boundary,
          description: 'Four hit bonus',
          ball: event.ball,
        });
      }
    }

    // ── Wicket events ──
    if (event.isWicket) {
      pointsToLog.push({
        matchPlayerId: bowler.id,
        event: 'WICKET',
        points: POINTS.bowling.perWicket,
        description: `Wicket taken`,
        ball: event.ball,
      });

      // Fielding event
      if (event.fielderExternalId) {
        const fielder = await prisma.matchPlayer.findFirst({
          where: { matchId, player: { externalId: event.fielderExternalId } },
        });
        if (fielder) {
          const isStumping = event.wicketType === 'stumped';
          const isDirect = event.wicketType === 'run out';
          pointsToLog.push({
            matchPlayerId: fielder.id,
            event: isStumping ? 'STUMPING' : isDirect ? 'RUN_OUT_DIRECT' : 'CATCH',
            points: isStumping ? 12 : isDirect ? 6 : 8,
            description: isStumping ? 'Stumping' : isDirect ? 'Direct run out' : 'Catch',
            ball: event.ball,
          });
        }
      }
    }

    // ── Persist all points logs ──
    if (pointsToLog.length > 0) {
      await prisma.pointsLog.createMany({ data: pointsToLog });

      // Update matchPlayer fantasy points
      for (const log of pointsToLog) {
        await prisma.matchPlayer.update({
          where: { id: log.matchPlayerId },
          data: { fantasyPoints: { increment: log.points } },
        });
      }

      // Emit via WebSocket
      io.to(`match:${matchId}`).emit('points_update', {
        ball: event.ball,
        events: pointsToLog,
      });

      // Update all fantasy team totals for this match
      await updateFantasyTeamTotals(matchId);
    }
  } catch (err) {
    logger.error('processBallEvent error', err);
  }
}

// ─── Recalculate Fantasy Team Totals ─────────────────────────────────────────

async function updateFantasyTeamTotals(matchId: string): Promise<void> {
  const io = getIO();

  const fantasyTeams = await prisma.fantasyTeam.findMany({
    where: { matchId },
    include: {
      players: {
        include: {
          matchPlayer: true,
        },
      },
      tournamentEntries: {
        include: { tournament: true },
      },
    },
  });

  for (const team of fantasyTeams) {
    let total = 0;

    for (const fp of team.players) {
      const basePoints = fp.matchPlayer.fantasyPoints;
      const adjusted = applyMultiplier(basePoints, fp.isCaptain, fp.isViceCaptain);
      total += adjusted;

      await prisma.fantasyTeamPlayer.update({
        where: { id: fp.id },
        data: { pointsEarned: adjusted },
      });
    }

    await prisma.fantasyTeam.update({
      where: { id: team.id },
      data: { totalPoints: total },
    });

    // Update leaderboard in Redis for each tournament
    for (const entry of team.tournamentEntries) {
      const { updateLeaderboardScore } = await import('../config/redis');
      await updateLeaderboardScore(entry.tournamentId, entry.userId, total);

      io.to(`tournament:${entry.tournamentId}`).emit('leaderboard_update', {
        userId: entry.userId,
        totalPoints: total,
        tournamentId: entry.tournamentId,
      });
    }
  }
}