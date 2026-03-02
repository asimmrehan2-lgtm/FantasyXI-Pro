import axios, { AxiosInstance } from 'axios';
import { logger } from '../../config/logger';
import {
  NormalizedMatch,
  NormalizedPlayer,
  BallEvent,
} from '../dataProviderService';

// ─── ESPN Cricinfo Internal API ───────────────────────────────────────────────
// These are the exact endpoints their own website uses.
// No API key needed. We spoof a browser User-Agent.

const ESPN_BASE = 'https://hs-consumer-api.espncricinfo.com';
const ESPN_CDN  = 'https://www.espncricinfo.com';

function buildClient(): AxiosInstance {
  return axios.create({
    baseURL: ESPN_BASE,
    timeout: 12000,
    headers: {
      'User-Agent':
        process.env.ESPN_USER_AGENT ||
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Origin': 'https://www.espncricinfo.com',
      'Referer': 'https://www.espncricinfo.com/',
    },
  });
}

const client = buildClient();

// ─── ESPN Raw Types (abbreviated) ────────────────────────────────────────────

interface EspnMatchSummary {
  objectId: string;
  slug: string;
  title: string;
  status: string;           // "Live", "Upcoming", "Complete"
  statusText: string;
  format: string;           // "T20I", "ODI", "Test"
  startDate: string;
  ground: { name: string; country: string };
  teams: Array<{
    team: {
      id: number;
      name: string;
      abbreviation: string;
      imageUrl?: string;
    };
    isHome: boolean;
    innings?: Array<{
      runs: number;
      wickets: number;
      overs: string;
      target?: number;
    }>;
  }>;
  series: { objectId: string };
}

interface EspnCurrentMatchesResponse {
  matches: EspnMatchSummary[];
  pagination?: { total: number };
}

interface EspnSquadPlayer {
  id: number;
  name: string;
  longName: string;
  slug: string;
  primaryTeam: { id: number; name: string; abbreviation: string };
  role: string;      // "Batter", "Bowler", "All-rounder", "Wicketkeeper"
  imageUrl?: string;
  battingStyle?: string;
  bowlingStyle?: string;
}

interface EspnLiveMatchResponse {
  match: EspnMatchSummary & {
    liveInning?: {
      batting: Array<{
        player: { id: number; name: string };
        runs: number;
        balls: number;
        fours: number;
        sixes: number;
        strikeRate: number;
        isOut: boolean;
      }>;
      bowling: Array<{
        player: { id: number; name: string };
        overs: string;
        maidens: number;
        runs: number;
        wickets: number;
        economy: number;
      }>;
      recentBalls: string[]; // e.g. ["1", "W", "4", "6", "0", "2"]
      currentOver: {
        balls: string[];
        overNumber: number;
      };
    };
  };
}

// ─── Normalisers ──────────────────────────────────────────────────────────────

function normalizeFormat(raw: string): 'T20' | 'ODI' | 'TEST' {
  const f = raw?.toUpperCase() || '';
  if (f.includes('T20')) return 'T20';
  if (f.includes('ODI') || f.includes('LIST A')) return 'ODI';
  return 'TEST';
}

function normalizeStatus(raw: string): 'UPCOMING' | 'LIVE' | 'COMPLETED' | 'ABANDONED' {
  const s = raw?.toLowerCase() || '';
  if (s.includes('live') || s.includes('progress')) return 'LIVE';
  if (s.includes('won') || s.includes('drawn') || s.includes('tied') || s === 'complete') return 'COMPLETED';
  if (s.includes('abandon') || s.includes('cancel') || s.includes('no result')) return 'ABANDONED';
  return 'UPCOMING';
}

function normalizeRole(raw: string): NormalizedPlayer['role'] {
  const r = raw?.toLowerCase() || '';
  if (r.includes('wicket')) return 'WICKETKEEPER';
  if (r.includes('all')) return 'ALL_ROUNDER';
  if (r.includes('bowl')) return 'BOWLER';
  return 'BATSMAN';
}

function buildScoreData(teams: EspnMatchSummary['teams']): Record<string, unknown>[] {
  const scores: Record<string, unknown>[] = [];
  for (const t of teams) {
    for (const inn of t.innings || []) {
      scores.push({
        team: t.team.abbreviation,
        r: inn.runs,
        w: inn.wickets,
        o: parseFloat(inn.overs),
        target: inn.target,
      });
    }
  }
  return scores;
}

// ─── ESPN Cricinfo Provider ───────────────────────────────────────────────────

export class EspnCricinfoProvider {
  // Cache match IDs we've seen: externalId → { seriesId, matchId }
  private matchMeta = new Map<string, { seriesId: string; matchId: string }>();

  // ── 1. Live & Upcoming Matches ──────────────────────────────────────────────
  async getLiveMatches(): Promise<NormalizedMatch[]> {
    const results: NormalizedMatch[] = [];

    try {
      // Fetch from multiple ESPN filter categories in parallel
      const requests = await Promise.allSettled([
        client.get<EspnCurrentMatchesResponse>(
          '/v1/pages/matches/current',
          { params: { lang: 'en', filterKey: 'international' } }
        ),
        client.get<EspnCurrentMatchesResponse>(
          '/v1/pages/matches/current',
          { params: { lang: 'en', filterKey: 'live' } }
        ),
        client.get<EspnCurrentMatchesResponse>(
          '/v1/pages/matches/current',
          { params: { lang: 'en', filterKey: 'upcoming' } }
        ),
      ]);

      const seen = new Set<string>();

      for (const result of requests) {
        if (result.status !== 'fulfilled') continue;

        for (const m of result.value.data.matches || []) {
          if (seen.has(m.objectId)) continue;
          seen.add(m.objectId);

          const home = m.teams.find(t => t.isHome) || m.teams[0];
          const away = m.teams.find(t => !t.isHome) || m.teams[1];
          if (!home || !away) continue;

          this.matchMeta.set(m.objectId, {
            seriesId: m.series?.objectId || '',
            matchId: m.objectId,
          });

          results.push({
            externalId: m.objectId,
            title: m.title,
            homeTeam: {
              externalId: String(home.team.id),
              name: home.team.name,
              shortName: home.team.abbreviation,
              logo: home.team.imageUrl,
            },
            awayTeam: {
              externalId: String(away.team.id),
              name: away.team.name,
              shortName: away.team.abbreviation,
              logo: away.team.imageUrl,
            },
            format: normalizeFormat(m.format),
            status: normalizeStatus(m.status),
            venue: `${m.ground?.name || ''}${m.ground?.country ? ', ' + m.ground.country : ''}`,
            scheduledAt: new Date(m.startDate),
            scoreData: buildScoreData(m.teams),
          });
        }
      }
    } catch (err) {
      logger.error('[ESPN] getLiveMatches error', err);
    }

    logger.info(`[ESPN] Fetched ${results.length} total matches`);
    return results;
  }

  // ── 2. Squad ────────────────────────────────────────────────────────────────
  async getMatchSquad(matchExternalId: string): Promise<NormalizedPlayer[]> {
    const meta = this.matchMeta.get(matchExternalId);
    if (!meta) {
      logger.warn(`[ESPN] No meta for match ${matchExternalId} — run getLiveMatches first`);
      return [];
    }

    try {
      const { data } = await client.get(`/v1/pages/match/squads`, {
        params: {
          lang: 'en',
          seriesId: meta.seriesId,
          matchId: meta.matchId,
        },
      });

      const players: NormalizedPlayer[] = [];

      for (const squadTeam of data?.squads || []) {
        const teamId   = String(squadTeam.team?.id || squadTeam.teamId);
        const teamAbbr = squadTeam.team?.abbreviation || teamId;

        for (const p of squadTeam.players || []) {
          players.push({
            externalId:    String(p.id || p.player?.id),
            name:          p.longName || p.name || p.player?.name,
            photo:         p.imageUrl || p.player?.imageUrl,
            teamExternalId: teamId,
            teamName:      squadTeam.team?.name || teamAbbr,
            teamShortName: teamAbbr,
            role:          normalizeRole(p.role || p.player?.role || ''),
          });
        }
      }

      logger.info(`[ESPN] Fetched ${players.length} players for match ${matchExternalId}`);
      return players;
    } catch (err) {
      logger.error(`[ESPN] getMatchSquad error for ${matchExternalId}`, err);
      return [];
    }
  }

  // ── 3. Ball-by-Ball ─────────────────────────────────────────────────────────
  async getBallByBall(matchExternalId: string): Promise<BallEvent[]> {
    const meta = this.matchMeta.get(matchExternalId);
    if (!meta) return [];

    try {
      const { data } = await client.get<EspnLiveMatchResponse>(
        '/v1/pages/match/live',
        {
          params: {
            lang: 'en',
            seriesId: meta.seriesId,
            matchId: meta.matchId,
          },
        }
      );

      const events: BallEvent[] = [];
      const liveInning = data.match?.liveInning;
      if (!liveInning?.currentOver) return [];

      const overNum = liveInning.currentOver.overNumber;

      liveInning.currentOver.balls.forEach((ball, idx) => {
        const isWicket = ball === 'W' || ball.includes('W');
        const isWide   = ball.includes('wd');
        const isNoBall = ball.includes('nb');
        const runs     = isWicket ? 0 : parseInt(ball) || 0;
        const isFour   = runs === 4 && !isWide;
        const isSix    = runs === 6;

        // Get batsman & bowler from live inning arrays
        const batsman = liveInning.batting?.[0];
        const bowler  = liveInning.bowling?.[liveInning.bowling.length - 1];

        if (!batsman || !bowler) return;

        events.push({
          matchExternalId,
          ball: `${overNum}.${idx + 1}`,
          batsmanExternalId: String(batsman.player.id),
          bowlerExternalId:  String(bowler.player.id),
          runs,
          isFour,
          isSix,
          isWicket,
          wicketType: isWicket ? 'wicket' : undefined,
          isLegal: !isWide && !isNoBall,
        });
      });

      return events;
    } catch (err) {
      logger.error(`[ESPN] getBallByBall error for ${matchExternalId}`, err);
      return [];
    }
  }

  // ── 4. Full Scorecard ───────────────────────────────────────────────────────
  async getScorecard(matchExternalId: string): Promise<Record<string, unknown> | null> {
    const meta = this.matchMeta.get(matchExternalId);
    if (!meta) return null;

    try {
      const { data } = await client.get('/v1/pages/match/scorecard', {
        params: {
          lang: 'en',
          seriesId: meta.seriesId,
          matchId: meta.matchId,
        },
      });

      return data;
    } catch (err) {
      logger.error(`[ESPN] getScorecard error`, err);
      return null;
    }
  }

  // ── 5. Player Stats ─────────────────────────────────────────────────────────
  async getPlayerStats(playerExternalId: string): Promise<Record<string, unknown>> {
    try {
      const { data } = await client.get(`/v1/pages/player/stats`, {
        params: { lang: 'en', playerId: playerExternalId },
      });
      return data || {};
    } catch (err) {
      logger.error(`[ESPN] getPlayerStats error for ${playerExternalId}`, err);
      return {};
    }
  }
}

export const espnProvider = new EspnCricinfoProvider();
