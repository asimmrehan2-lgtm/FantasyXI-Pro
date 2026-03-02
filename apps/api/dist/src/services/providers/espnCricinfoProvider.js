"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.espnProvider = exports.EspnCricinfoProvider = void 0;
const axios_1 = __importDefault(require("axios"));
const logger_1 = require("../../config/logger");
// ─── ESPN Cricinfo Internal API ───────────────────────────────────────────────
// These are the exact endpoints their own website uses.
// No API key needed. We spoof a browser User-Agent.
const ESPN_BASE = 'https://hs-consumer-api.espncricinfo.com';
const ESPN_CDN = 'https://www.espncricinfo.com';
function buildClient() {
    return axios_1.default.create({
        baseURL: ESPN_BASE,
        timeout: 12000,
        headers: {
            'User-Agent': process.env.ESPN_USER_AGENT ||
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'en-US,en;q=0.9',
            'Origin': 'https://www.espncricinfo.com',
            'Referer': 'https://www.espncricinfo.com/',
        },
    });
}
const client = buildClient();
// ─── Normalisers ──────────────────────────────────────────────────────────────
function normalizeFormat(raw) {
    const f = raw?.toUpperCase() || '';
    if (f.includes('T20'))
        return 'T20';
    if (f.includes('ODI') || f.includes('LIST A'))
        return 'ODI';
    return 'TEST';
}
function normalizeStatus(raw) {
    const s = raw?.toLowerCase() || '';
    if (s.includes('live') || s.includes('progress'))
        return 'LIVE';
    if (s.includes('won') || s.includes('drawn') || s.includes('tied') || s === 'complete')
        return 'COMPLETED';
    if (s.includes('abandon') || s.includes('cancel') || s.includes('no result'))
        return 'ABANDONED';
    return 'UPCOMING';
}
function normalizeRole(raw) {
    const r = raw?.toLowerCase() || '';
    if (r.includes('wicket'))
        return 'WICKETKEEPER';
    if (r.includes('all'))
        return 'ALL_ROUNDER';
    if (r.includes('bowl'))
        return 'BOWLER';
    return 'BATSMAN';
}
function buildScoreData(teams) {
    const scores = [];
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
class EspnCricinfoProvider {
    constructor() {
        // Cache match IDs we've seen: externalId → { seriesId, matchId }
        this.matchMeta = new Map();
    }
    // ── 1. Live & Upcoming Matches ──────────────────────────────────────────────
    async getLiveMatches() {
        const results = [];
        try {
            // Fetch from multiple ESPN filter categories in parallel
            const requests = await Promise.allSettled([
                client.get('/v1/pages/matches/current', { params: { lang: 'en', filterKey: 'international' } }),
                client.get('/v1/pages/matches/current', { params: { lang: 'en', filterKey: 'live' } }),
                client.get('/v1/pages/matches/current', { params: { lang: 'en', filterKey: 'upcoming' } }),
            ]);
            const seen = new Set();
            for (const result of requests) {
                if (result.status !== 'fulfilled')
                    continue;
                for (const m of result.value.data.matches || []) {
                    if (seen.has(m.objectId))
                        continue;
                    seen.add(m.objectId);
                    const home = m.teams.find(t => t.isHome) || m.teams[0];
                    const away = m.teams.find(t => !t.isHome) || m.teams[1];
                    if (!home || !away)
                        continue;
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
        }
        catch (err) {
            logger_1.logger.error('[ESPN] getLiveMatches error', err);
        }
        logger_1.logger.info(`[ESPN] Fetched ${results.length} total matches`);
        return results;
    }
    // ── 2. Squad ────────────────────────────────────────────────────────────────
    async getMatchSquad(matchExternalId) {
        const meta = this.matchMeta.get(matchExternalId);
        if (!meta) {
            logger_1.logger.warn(`[ESPN] No meta for match ${matchExternalId} — run getLiveMatches first`);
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
            const players = [];
            for (const squadTeam of data?.squads || []) {
                const teamId = String(squadTeam.team?.id || squadTeam.teamId);
                const teamAbbr = squadTeam.team?.abbreviation || teamId;
                for (const p of squadTeam.players || []) {
                    players.push({
                        externalId: String(p.id || p.player?.id),
                        name: p.longName || p.name || p.player?.name,
                        photo: p.imageUrl || p.player?.imageUrl,
                        teamExternalId: teamId,
                        teamName: squadTeam.team?.name || teamAbbr,
                        teamShortName: teamAbbr,
                        role: normalizeRole(p.role || p.player?.role || ''),
                    });
                }
            }
            logger_1.logger.info(`[ESPN] Fetched ${players.length} players for match ${matchExternalId}`);
            return players;
        }
        catch (err) {
            logger_1.logger.error(`[ESPN] getMatchSquad error for ${matchExternalId}`, err);
            return [];
        }
    }
    // ── 3. Ball-by-Ball ─────────────────────────────────────────────────────────
    async getBallByBall(matchExternalId) {
        const meta = this.matchMeta.get(matchExternalId);
        if (!meta)
            return [];
        try {
            const { data } = await client.get('/v1/pages/match/live', {
                params: {
                    lang: 'en',
                    seriesId: meta.seriesId,
                    matchId: meta.matchId,
                },
            });
            const events = [];
            const liveInning = data.match?.liveInning;
            if (!liveInning?.currentOver)
                return [];
            const overNum = liveInning.currentOver.overNumber;
            liveInning.currentOver.balls.forEach((ball, idx) => {
                const isWicket = ball === 'W' || ball.includes('W');
                const isWide = ball.includes('wd');
                const isNoBall = ball.includes('nb');
                const runs = isWicket ? 0 : parseInt(ball) || 0;
                const isFour = runs === 4 && !isWide;
                const isSix = runs === 6;
                // Get batsman & bowler from live inning arrays
                const batsman = liveInning.batting?.[0];
                const bowler = liveInning.bowling?.[liveInning.bowling.length - 1];
                if (!batsman || !bowler)
                    return;
                events.push({
                    matchExternalId,
                    ball: `${overNum}.${idx + 1}`,
                    batsmanExternalId: String(batsman.player.id),
                    bowlerExternalId: String(bowler.player.id),
                    runs,
                    isFour,
                    isSix,
                    isWicket,
                    wicketType: isWicket ? 'wicket' : undefined,
                    isLegal: !isWide && !isNoBall,
                });
            });
            return events;
        }
        catch (err) {
            logger_1.logger.error(`[ESPN] getBallByBall error for ${matchExternalId}`, err);
            return [];
        }
    }
    // ── 4. Full Scorecard ───────────────────────────────────────────────────────
    async getScorecard(matchExternalId) {
        const meta = this.matchMeta.get(matchExternalId);
        if (!meta)
            return null;
        try {
            const { data } = await client.get('/v1/pages/match/scorecard', {
                params: {
                    lang: 'en',
                    seriesId: meta.seriesId,
                    matchId: meta.matchId,
                },
            });
            return data;
        }
        catch (err) {
            logger_1.logger.error(`[ESPN] getScorecard error`, err);
            return null;
        }
    }
    // ── 5. Player Stats ─────────────────────────────────────────────────────────
    async getPlayerStats(playerExternalId) {
        try {
            const { data } = await client.get(`/v1/pages/player/stats`, {
                params: { lang: 'en', playerId: playerExternalId },
            });
            return data || {};
        }
        catch (err) {
            logger_1.logger.error(`[ESPN] getPlayerStats error for ${playerExternalId}`, err);
            return {};
        }
    }
}
exports.EspnCricinfoProvider = EspnCricinfoProvider;
exports.espnProvider = new EspnCricinfoProvider();
