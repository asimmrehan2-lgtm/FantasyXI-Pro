import { getCache, setCache } from '../config/redis';
import { prisma } from '../config/db';
import { logger } from '../config/logger';
import { cricbuzzProvider } from './providers/cricbuzzProvider';
import { espnProvider } from './providers/espnCricinfoProvider';

// choose which source to use; default to cricbuzz for now
const provider =
  process.env.DATA_PROVIDER === 'espn' ? espnProvider : cricbuzzProvider;

// ─── Canonical internal types ─────────────────────────────────────────────────

export interface NormalizedMatch {
  externalId: string;
  title?: string;
  homeTeam: {
    externalId: string;
    name: string;
    shortName: string;
    logo?: string;
  };
  awayTeam: {
    externalId: string;
    name: string;
    shortName: string;
    logo?: string;
  };
  format: 'T20' | 'ODI' | 'TEST';
  status: 'UPCOMING' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
  venue: string;
  scheduledAt: Date;
  scoreData?: Record<string, unknown>[] | Record<string, unknown>;
  seriesName?: string;
}

export interface NormalizedPlayer {
  externalId: string;
  name: string;
  photo?: string;
  teamExternalId: string;
  teamName?: string;
  teamShortName?: string;
  role: 'BATSMAN' | 'BOWLER' | 'ALL_ROUNDER' | 'WICKETKEEPER';
}

export interface BallEvent {
  matchExternalId: string;
  ball: string;
  batsmanExternalId: string;
  bowlerExternalId: string;
  runs: number;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicketType?: string;
  fielderExternalId?: string;
  isLegal: boolean;
}

// ─── Cached Public API ────────────────────────────────────────────────────────

export const DataProviderService = {

  async getLiveMatches(): Promise<NormalizedMatch[]> {
    // cache key is provider‑agnostic now since we may fall back
    const key = 'matches:live';
    // tests run without a real redis instance, so bypass cache when testing
    if (process.env.NODE_ENV !== 'test') {
      const cached = await getCache<NormalizedMatch[]>(key);
      if (cached) return cached;
    }

    try {
      const matches = await provider.getLiveMatches();
      // if our primary provider returned nothing, try ESPN as a backup
      if (matches.length === 0 && provider !== espnProvider) {
        logger.warn('[DataProvider] primary provider returned 0 matches, trying ESPN fallback');
        const fallback = await espnProvider.getLiveMatches();
        if (process.env.NODE_ENV !== 'test') {
          await setCache(key, fallback, 20);
        }
        return fallback;
      }

      if (process.env.NODE_ENV !== 'test') {
        await setCache(key, matches, 20);
      }
      return matches;
    } catch (err) {
      logger.warn('[DataProvider] primary provider failed, falling back to ESPN', err);
      if (provider !== espnProvider) {
        const matches = await espnProvider.getLiveMatches();
        await setCache(key, matches, 20);
        return matches;
      }
      throw err; // already ESPN, let caller handle
    }
  },

  async getMatchSquad(matchExternalId: string): Promise<NormalizedPlayer[]> {
    const key = `squad:${matchExternalId}`;
    if (process.env.NODE_ENV !== 'test') {
      const cached = await getCache<NormalizedPlayer[]>(key);
      if (cached) return cached;
    }

    try {
      const squad = await provider.getMatchSquad(matchExternalId);
      if (squad.length > 0) await setCache(key, squad, 300);
      return squad;
    } catch (err) {
      logger.warn('[DataProvider] getMatchSquad failed, falling back to ESPN', err);
      if (provider !== espnProvider) {
        const squad = await espnProvider.getMatchSquad(matchExternalId);
        if (squad.length > 0) await setCache(key, squad, 300);
        return squad;
      }
      throw err;
    }
  },

  async getBallByBall(matchExternalId: string): Promise<BallEvent[]> {
    return provider.getBallByBall(matchExternalId);
  },

  async getScorecard(matchExternalId: string) {
    const key = `scorecard:${matchExternalId}`;
    if (process.env.NODE_ENV !== 'test') {
      const cached = await getCache(key);
      if (cached) return cached;
    }

    const data = await provider.getScorecard(matchExternalId);
    if (data && process.env.NODE_ENV !== 'test') await setCache(key, data, 30);
    return data;
  },

  // ── Sync squad from external provider → PostgreSQL ────────────────────────────
  async syncMatchToDB(matchExternalId: string): Promise<void> {
    const squad = await this.getMatchSquad(matchExternalId);
    if (squad.length === 0) {
      logger.warn(`[Sync] Empty squad for ${matchExternalId}`);
      return;
    }

    logger.info(`[Sync] Syncing ${squad.length} players for ${matchExternalId}`);

    for (const player of squad) {
      // Upsert team
      const team = await prisma.cricketTeam.upsert({
        where:  { externalId: player.teamExternalId },
        update: {
          name:      player.teamName      || player.teamExternalId,
          shortName: player.teamShortName || player.teamExternalId,
        },
        create: {
          externalId: player.teamExternalId,
          name:       player.teamName      || player.teamExternalId,
          shortName:  player.teamShortName || player.teamExternalId,
        },
      });

      // Upsert player with external credit algorithm (originally from ESPN sink)
      const credits = calculateInitialCredits(player.role);
      await prisma.player.upsert({
        where:  { externalId: player.externalId },
        update: { name: player.name, photo: player.photo },
        create: {
          externalId: player.externalId,
          name:       player.name,
          photo:      player.photo,
          teamId:     team.id,
          role:       player.role,
          credits,
          selectionPct: 0,
        },
      });
    }
  },
};

// Role-based default credits when no history exists
function calculateInitialCredits(role: NormalizedPlayer['role']): number {
  switch (role) {
    case 'WICKETKEEPER': return 8.5;
    case 'BATSMAN':      return 8.0;
    case 'ALL_ROUNDER':  return 8.5;
    case 'BOWLER':       return 8.0;
  }
}