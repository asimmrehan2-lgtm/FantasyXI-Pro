import axios, { AxiosInstance } from 'axios';
import { logger } from '../../config/logger';
import {
  NormalizedMatch,
  NormalizedPlayer,
  BallEvent,
} from '../dataProviderService';

const now = () => Date.now();

function matchIsExpired(startDate: string, endDate: string): boolean {
  const start = Number(startDate) || 0;
  const end   = Number(endDate)   || 0;
  const t     = now();

  // If endDate exists and has passed → expired
  if (end > 0 && t > end) {
    console.log(`[EXPIRED] endDate passed: end=${new Date(end).toISOString()}, now=${new Date(t).toISOString()}`);
    return true;
  }

  // If no endDate but T20 started over 4h ago → expired
  if (end === 0 && start > 0 && t > start + 4 * 3600000) {
    console.log(`[EXPIRED] No endDate, started 4h+ ago: start=${new Date(start).toISOString()}`);
    return true;
  }

  return false;
}

const BASE_URL = 'https://cricbuzz-cricket.p.rapidapi.com';

function buildClient(): AxiosInstance {
  const key = process.env.RAPIDAPI_KEY || 'c53e4bd796msh054ac5fe410a5eep14bb70jsn542a5f514339';
  
  console.log('[Cricbuzz] API Key loaded:', key ? key.slice(0, 8) + '...' : 'MISSING');
  
  return axios.create({
    baseURL: BASE_URL,
    timeout: 10000,
    headers: {
      'X-RapidAPI-Key':  key,
      'X-RapidAPI-Host': 'cricbuzz-cricket.p.rapidapi.com',
    },
  });
}

const client = buildClient();

// ─── Normalizers ──────────────────────────────────────────────────────────────

function normalizeFormat(raw: string): 'T20' | 'ODI' | 'TEST' {
  const f = (raw || '').toUpperCase();
  if (f.includes('T20') || f.includes('TWENTY')) return 'T20';
  if (f.includes('ODI') || f.includes('ONE DAY')) return 'ODI';
  return 'TEST';
}

function normalizeStatus(state: string, status?: string): NormalizedMatch['status'] {
  const s = (state || status || '').toLowerCase().trim();

  // COMPLETED — all the ways Cricbuzz says it's done
  if (
    s === 'complete'          ||
    s === 'completed'         ||
    s === 'stumps'            ||
    s === 'abandon'           ||
    s === 'abandoned'         ||
    s === 'no result'         ||
    s.includes('won')         ||
    s.includes('win')         ||
    s.includes('drawn')       ||
    s.includes('draw')        ||
    s.includes('tied')        ||
    s.includes('cancelled')   ||
    s.includes('canceled')    ||
    s.includes('match tied')  ||
    s.includes('no result')
  ) return 'COMPLETED';

  // LIVE — all the ways Cricbuzz says it's in progress
  if (
    s === 'in progress'         ||
    s === 'toss'                ||
    s === 'rain break'          ||
    s === 'tea break'           ||
    s === 'lunch break'         ||
    s === 'innings break'       ||
    s === 'strategic timeout'   ||
    s === 'drink break'         ||
    s === 'drinks break'        ||
    s === 'dinner break'        ||
    s === 'stumps'              ||
    s === 'day\'s play'         ||
    s.includes('in progress')   ||
    s.includes('live')          ||
    s.includes('break')         ||
    s.includes('timeout')       ||
    s.includes('toss')          ||
    s.includes('opt to')        ||
    s.includes('need')          ||
    s.includes('require')       ||
    s.includes('batting')       ||
    s.includes('bowling')       ||
    s.includes('day')
  ) return 'LIVE';

  if (s.includes('abandon') || s.includes('cancel')) return 'ABANDONED';

  return 'UPCOMING';
}

function normalizeRole(raw: string): NormalizedPlayer['role'] {
  const r = (raw || '').toLowerCase();
  if (r.includes('wk') || r.includes('keeper')) return 'WICKETKEEPER';
  if (r.includes('allrounder') || r.includes('all-rounder') || r.includes('all rounder')) return 'ALL_ROUNDER';
  if (r.includes('bowl')) return 'BOWLER';
  return 'BATSMAN';
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export class CricbuzzProvider {
  // Store match seriesId for squad fetching
  private matchSeries = new Map<string, string>();

  // simple client‑side throttle when we hit rate limit
  private rateLimitedUntil = 0; // timestamp in ms

  private isRateLimited(): boolean {
    return Date.now() < this.rateLimitedUntil;
  }

  private handleRateLimit() {
    // pause for 60 seconds when a 429 occurs
    this.rateLimitedUntil = Date.now() + 60_000;
    logger.warn('[Cricbuzz] rate limit triggered, pausing requests for 60s');
  }

  // ── 1. Live + Upcoming Matches ──────────────────────────────────────────────
  async getLiveMatches(): Promise<NormalizedMatch[]> {
    const results: NormalizedMatch[] = [];
    const seen = new Set<string>();
    const now = Date.now();

    try {
      const [liveRes, upcomingRes] = await Promise.allSettled([
        client.get('/matches/v1/live'),
        client.get('/matches/v1/upcoming'),
      ]);

      const allData: Array<{ typeMatches?: unknown[] }> = [];
      if (liveRes.status     === 'fulfilled') allData.push(liveRes.value.data);
      if (upcomingRes.status === 'fulfilled') allData.push(upcomingRes.value.data);

      for (const data of allData) {
        for (const typeMatch of (data.typeMatches || []) as Array<{
          matchType?: string;
          seriesMatches?: unknown[];
        }>) {
          for (const seriesItem of typeMatch.seriesMatches || []) {
            // Skip ad objects
            const item = seriesItem as { seriesAdWrapper?: unknown; ad?: unknown };
            if (item.ad || !item.seriesAdWrapper) continue;

            const wrapper = item.seriesAdWrapper as {
              seriesId?: number;
              seriesName?: string;
              matches?: Array<{
                matchInfo?: {
                  matchId?:     number;
                  seriesName?:  string;
                  matchFormat?: string;
                  startDate?:   string;
                  endDate?:     string;
                  state?:       string;
                  stateTitle?:  string;
                  status?:      string;
                  venueInfo?: {
                    ground?: string;
                    city?:   string;
                  };
                  team1?: {
                    teamId?:   number;
                    teamName?: string;
                    teamSName?: string;
                    imageId?:  number;
                  };
                  team2?: {
                    teamId?:   number;
                    teamName?:  string;
                    teamSName?: string;
                    imageId?:   number;
                  };
                };
                matchScore?: {
                  team1Score?: {
                    inngs1?: { runs?: number; wickets?: number; overs?: number };
                    inngs2?: { runs?: number; wickets?: number; overs?: number };
                  };
                  team2Score?: {
                    inngs1?: { runs?: number; wickets?: number; overs?: number };
                    inngs2?: { runs?: number; wickets?: number; overs?: number };
                  };
                };
              }>;
            };

            for (const match of wrapper.matches || []) {
              const info = match.matchInfo;
              if (!info) continue;

              const matchId = String(info.matchId || '');
              if (!matchId || seen.has(matchId)) continue;

              // skip matches that are clearly expired according to new rules
              if (matchIsExpired(info.startDate || '', info.endDate || '')) {
                console.log(`[SKIP] ${info.team1?.teamSName} vs ${info.team2?.teamSName} - expired`);
                continue;
              }

              const startTime = Number(info.startDate) || 0;
              const endTime   = Number(info.endDate)   || 0;

              // ── Hard time filters ──────────────────────────────────────────
              // 1. Match end time has passed → skip
              if (endTime > 0 && now > endTime) continue;

              // 2. No endDate but started over 8 hours ago → skip
              if (endTime === 0 && startTime > 0 && now > startTime + 8 * 3600000) continue;

              // 3. Only show upcoming matches within 7 days
              if (startTime > now + 7 * 24 * 3600000) continue;
              // ──────────────────────────────────────────────────────────────

              seen.add(matchId);

              const team1 = info.team1;
              const team2 = info.team2;
              if (!team1 || !team2) continue;

              // Determine status from state fields
              const rawState = (info.stateTitle || info.state || '').toLowerCase();
              let status: NormalizedMatch['status'] = 'UPCOMING';

              if (
                rawState.includes('progress') ||
                rawState.includes('toss')     ||
                rawState.includes('break')    ||
                rawState.includes('timeout')  ||
                rawState.includes('opt to')   ||
                rawState.includes('need')     ||
                rawState.includes('day')      ||
                rawState.includes('stumps')   ||
                rawState === 'live'
              ) {
                status = 'LIVE';
              }

              // Double-check: if start time hasn't arrived yet, it's upcoming
              if (startTime > now) status = 'UPCOMING';

              // Build scores
              const scoreData: Array<{team:string;r:number;w:number;o:number}> = [];

              const pushScore = (
                short: string,
                inn?: { runs?: number; wickets?: number; overs?: number }
              ) => {
                if (inn?.runs !== undefined) {
                  scoreData.push({
                    team: short,
                    r: inn.runs    ?? 0,
                    w: inn.wickets ?? 0,
                    o: inn.overs   ?? 0,
                  });
                }
              };

              const t1 = team1.teamSName || '';
              const t2 = team2.teamSName || '';

              pushScore(t1, match.matchScore?.team1Score?.inngs1);
              pushScore(t1, match.matchScore?.team1Score?.inngs2);
              pushScore(t2, match.matchScore?.team2Score?.inngs1);
              pushScore(t2, match.matchScore?.team2Score?.inngs2);

              results.push({
                externalId: matchId,
                title:      `${team1.teamName} vs ${team2.teamName}`,
                seriesName: info.seriesName || wrapper.seriesName || '',
                homeTeam: {
                  externalId: String(team1.teamId),
                  name:       team1.teamName  || t1,
                  shortName:  t1,
                  logo: team1.imageId
                    ? `https://cricbuzz-cricket.p.rapidapi.com/img/v1/i1/c${team1.imageId}/i.jpg`
                    : undefined,
                },
                awayTeam: {
                  externalId: String(team2.teamId),
                  name:       team2.teamName  || t2,
                  shortName:  t2,
                  logo: team2.imageId
                    ? `https://cricbuzz-cricket.p.rapidapi.com/img/v1/i1/c${team2.imageId}/i.jpg`
                    : undefined,
                },
                format:      normalizeFormat(info.matchFormat || ''),
                status,
                venue:       [info.venueInfo?.ground, info.venueInfo?.city]
                               .filter(Boolean).join(', '),
                scheduledAt: new Date(startTime || now),
                scoreData,
              });
            }
          }
        }
      }
    } catch (err) {
      logger.error('[Cricbuzz] getLiveMatches error:', err);
    }

    // Sort: LIVE first, then UPCOMING by start time
    results.sort((a, b) => {
      if (a.status === 'LIVE' && b.status !== 'LIVE') return -1;
      if (a.status !== 'LIVE' && b.status === 'LIVE') return  1;
      return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    });

    logger.info(`[Cricbuzz] ✅ ${results.length} matches (${results.filter(m => m.status === 'LIVE').length} live, ${results.filter(m => m.status === 'UPCOMING').length} upcoming)`);
    return results;
  }

  // ── 2. Squad ────────────────────────────────────────────────────────────────
  async getMatchSquad(matchExternalId: string): Promise<NormalizedPlayer[]> {
    const players: NormalizedPlayer[] = [];

    if (this.isRateLimited()) {
      logger.info('[Cricbuzz] skipping squad request due to rate limit');
      return players;
    }

    try {
      const { data } = await client.get(`/mcenter/v1/${matchExternalId}/team`);

      for (const teamKey of ['team1', 'team2']) {
        const teamData = data[teamKey];
        if (!teamData) continue;

        const teamId    = String(teamData.teamId || '');
        const teamShort = teamData.teamSName || teamData.teamName || teamKey;
        const teamName  = teamData.teamName  || teamShort;

        const allPlayers = [
          ...(teamData.playing11 || []),
          ...(teamData.bench     || []),
        ];

        for (const p of allPlayers) {
          players.push({
            externalId:    String(p.id || p.playerId),
            name:          p.fullName || p.name,
            photo: p.faceImageId
              ? `https://cricbuzz-cricket.p.rapidapi.com/img/v1/i1/c${p.faceImageId}/i.jpg`
              : undefined,
            teamExternalId: teamId,
            teamName,
            teamShortName:  teamShort,
            role:           normalizeRole(p.role || ''),
          });
        }
      }
    } catch (err: any) {
      if (err?.response?.status === 429) {
        this.handleRateLimit();
      }
      logger.error(`[Cricbuzz] getMatchSquad error for ${matchExternalId}`, err);
      throw err;
    }

    logger.info(`[Cricbuzz] Fetched ${players.length} players for match ${matchExternalId}`);
    return players;
  }

  // ── 3. Ball-by-Ball ─────────────────────────────────────────────────────────
  async getBallByBall(matchExternalId: string): Promise<BallEvent[]> {
    const events: BallEvent[] = [];

    try {
      const { data } = await client.get(
        `/mcenter/v1/${matchExternalId}/commentary`
      );

      const commentary = data.commentaryList || data.recentCommentary || [];

      for (const ball of commentary) {
        if (!ball || ball.event === 'OVER_BREAK') continue;

        const isWicket = ball.event === 'WICKET' || (ball.commText || '').toLowerCase().includes('out');
        const isWide   = ball.event === 'WIDE';
        const isNoBall = ball.event === 'NO_BALL';
        const runs     = ball.batRuns ?? ball.totalRuns ?? 0;
        const isFour   = runs === 4 && !isWide;
        const isSix    = runs === 6;

        const overSplit  = String(ball.overNumber || '0').split('.');
        const ballNotation = `${overSplit[0]}.${ball.ballNumber || overSplit[1] || '0'}`;

        events.push({
          matchExternalId,
          ball: ballNotation,
          batsmanExternalId: String(ball.batsman?.id   || ball.batsmanId   || ''),
          bowlerExternalId:  String(ball.bowler?.id    || ball.bowlerId    || ''),
          runs,
          isFour,
          isSix,
          isWicket,
          wicketType:        isWicket ? (ball.wicketCode || 'wicket') : undefined,
          fielderExternalId: ball.fielder?.id ? String(ball.fielder.id) : undefined,
          isLegal:           !isWide && !isNoBall,
        });
      }
    } catch (err) {
      logger.error(`[Cricbuzz] getBallByBall error for ${matchExternalId}`, err);
      throw err;
    }

    return events;
  }

  // ── 4. Scorecard ────────────────────────────────────────────────────────────
  async getScorecard(matchExternalId: string): Promise<Record<string, unknown> | null> {
    try {
      const { data } = await client.get(
        `/mcenter/v1/${matchExternalId}/scorecard`
      );

      // Normalize to our internal scorecard format
      const innings = (data.scorecard || []).map((inn: Record<string, unknown>) => {
        const teamInfo = inn.batTeamDetails as Record<string, unknown> || {};
        const batsmen  = Object.values(
          (teamInfo.batsmenData as Record<string, unknown>)|| {}
        ) as Array<Record<string, unknown>>;
        const bowlers  = Object.values(
          (inn.bowlTeamDetails as Record<string, unknown> & { bowlersData?: Record<string, unknown> })
            ?.bowlersData || {}
        ) as Array<Record<string, unknown>>;

        return {
          team: {
            name:         (teamInfo.batTeamName as string)  || '',
            abbreviation: (teamInfo.batTeamSName as string) || '',
          },
          runs:     (inn.scoreDetails as Record<string, unknown>)?.runs     || 0,
          wickets:  (inn.scoreDetails as Record<string, unknown>)?.wickets  || 0,
          overs:    (inn.scoreDetails as Record<string, unknown>)?.overs    || '0',
          extras:   (inn.extrasData   as Record<string, unknown>)?.total    || 0,
          batting: batsmen.map(b => ({
            player:      { id: b.batId, name: b.batName },
            runs:         b.runs        || 0,
            balls:        b.balls       || 0,
            fours:        b.fours       || 0,
            sixes:        b.sixes       || 0,
            strikeRate:   b.strikeRate  || 0,
            isOut:        b.outDesc !== 'not out' && !!b.outDesc,
            dismissal:    b.outDesc     || '',
          })),
          bowling: bowlers.map(b => ({
            player:   { id: b.bowlId, name: b.bowlName },
            overs:     b.overs    || '0',
            maidens:   b.maidens  || 0,
            runs:      b.runs     || 0,
            wickets:   b.wickets  || 0,
            economy:   b.economy  || 0,
          })),
        };
      });

      return { innings, raw: data };
    } catch (err: any) {
      if (err?.response?.status === 429) {
        this.handleRateLimit();
      }
      logger.error(`[Cricbuzz] getScorecard error for ${matchExternalId}`, err);
      throw err;
    }
  }
}

export const cricbuzzProvider = new CricbuzzProvider();
