"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cricbuzzProvider = exports.CricbuzzProvider = void 0;
const axios_1 = __importDefault(require("axios"));
const logger_1 = require("../../config/logger");
const BASE_URL = 'https://cricbuzz-cricket.p.rapidapi.com';
function buildClient() {
    const key = process.env.RAPIDAPI_KEY || 'c53e4bd796msh054ac5fe410a5eep14bb70jsn542a5f514339';
    console.log('[Cricbuzz] API Key loaded:', key ? key.slice(0, 8) + '...' : 'MISSING');
    return axios_1.default.create({
        baseURL: BASE_URL,
        timeout: 10000,
        headers: {
            'X-RapidAPI-Key': key,
            'X-RapidAPI-Host': 'cricbuzz-cricket.p.rapidapi.com',
        },
    });
}
const client = buildClient();
// ─── Normalizers ──────────────────────────────────────────────────────────────
function normalizeFormat(raw) {
    const f = (raw || '').toUpperCase();
    if (f.includes('T20') || f.includes('TWENTY'))
        return 'T20';
    if (f.includes('ODI') || f.includes('ONE DAY'))
        return 'ODI';
    return 'TEST';
}
function normalizeStatus(state, status) {
    const s = (state || status || '').toLowerCase().trim();
    // COMPLETED — all the ways Cricbuzz says it's done
    if (s === 'complete' ||
        s === 'completed' ||
        s === 'stumps' ||
        s === 'abandon' ||
        s === 'abandoned' ||
        s === 'no result' ||
        s.includes('won') ||
        s.includes('win') ||
        s.includes('drawn') ||
        s.includes('draw') ||
        s.includes('tied') ||
        s.includes('cancelled') ||
        s.includes('canceled') ||
        s.includes('match tied') ||
        s.includes('no result'))
        return 'COMPLETED';
    // LIVE — all the ways Cricbuzz says it's in progress
    if (s === 'in progress' ||
        s === 'toss' ||
        s === 'rain break' ||
        s === 'tea break' ||
        s === 'lunch break' ||
        s === 'innings break' ||
        s === 'strategic timeout' ||
        s === 'drink break' ||
        s === 'drinks break' ||
        s === 'dinner break' ||
        s === 'stumps' ||
        s === 'day\'s play' ||
        s.includes('in progress') ||
        s.includes('live') ||
        s.includes('break') ||
        s.includes('timeout') ||
        s.includes('toss') ||
        s.includes('opt to') ||
        s.includes('need') ||
        s.includes('require') ||
        s.includes('batting') ||
        s.includes('bowling') ||
        s.includes('day'))
        return 'LIVE';
    if (s.includes('abandon') || s.includes('cancel'))
        return 'ABANDONED';
    return 'UPCOMING';
}
function normalizeRole(raw) {
    const r = (raw || '').toLowerCase();
    if (r.includes('wk') || r.includes('keeper'))
        return 'WICKETKEEPER';
    if (r.includes('allrounder') || r.includes('all-rounder') || r.includes('all rounder'))
        return 'ALL_ROUNDER';
    if (r.includes('bowl'))
        return 'BOWLER';
    return 'BATSMAN';
}
// ─── Provider ─────────────────────────────────────────────────────────────────
class CricbuzzProvider {
    constructor() {
        // Store match seriesId for squad fetching
        this.matchSeries = new Map();
        // simple client‑side throttle when we hit rate limit
        this.rateLimitedUntil = 0; // timestamp in ms
    }
    isRateLimited() {
        return Date.now() < this.rateLimitedUntil;
    }
    handleRateLimit() {
        // pause for 60 seconds when a 429 occurs
        this.rateLimitedUntil = Date.now() + 60000;
        logger_1.logger.warn('[Cricbuzz] rate limit triggered, pausing requests for 60s');
    }
    // ── 1. Live + Upcoming Matches ──────────────────────────────────────────────
    async getLiveMatches() {
        const results = [];
        const seen = new Set();
        try {
            // Hit all 3 endpoints in parallel — recent catches things live/upcoming miss
            const [liveRes, upcomingRes, recentRes] = await Promise.allSettled([
                client.get('/matches/v1/live'),
                client.get('/matches/v1/upcoming'),
                client.get('/matches/v1/recent'),
            ]);
            const allResponses = [liveRes, upcomingRes, recentRes]
                .filter(r => r.status === 'fulfilled')
                .map(r => r.value.data);
            for (const responseData of allResponses) {
                const typeMatches = responseData.typeMatches || [];
                for (const typeMatch of typeMatches) {
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    for (const seriesItem of typeMatch.seriesMatches || []) {
                        // skip promotional/ad objects which have `ad` or lack the wrapper
                        const item = seriesItem;
                        if (item.ad || !item.seriesAdWrapper)
                            continue;
                        const wrapper = item.seriesAdWrapper;
                        if (!wrapper)
                            continue;
                        const seriesId = String(wrapper.seriesId || '');
                        for (const match of wrapper.matches || []) {
                            const info = match.matchInfo;
                            if (!info)
                                continue;
                            const matchId = String(info.matchId || '');
                            if (!matchId || seen.has(matchId))
                                continue;
                            seen.add(matchId);
                            this.matchSeries.set(matchId, seriesId);
                            const team1 = info.team1;
                            const team2 = info.team2;
                            if (!team1 || !team2)
                                continue;
                            // Build score data — include both innings if they exist
                            const scoreData = [];
                            const addInning = (teamShort, inning) => {
                                if (inning && inning.runs !== undefined) {
                                    scoreData.push({
                                        team: teamShort,
                                        r: inning.runs ?? 0,
                                        w: inning.wickets ?? 0,
                                        o: inning.overs ?? 0,
                                    });
                                }
                            };
                            addInning(team1.teamSName || '', match.matchScore?.team1Score?.inngs1);
                            addInning(team1.teamSName || '', match.matchScore?.team1Score?.inngs2);
                            addInning(team2.teamSName || '', match.matchScore?.team2Score?.inngs1);
                            addInning(team2.teamSName || '', match.matchScore?.team2Score?.inngs2);
                            // Use stateTitle as primary, state as fallback
                            const startTime = Number(info.startDate) || 0;
                            // endDate is not part of the standard matchInfo type, so cast to any
                            const endTime = Number(info.endDate) || 0;
                            const now = Date.now();
                            // Determine status first from Cricbuzz state strings
                            const status = normalizeStatus(info.stateTitle || info.state || '', info.status || '');
                            // Skip if explicitly completed by Cricbuzz
                            if (status === 'COMPLETED' || status === 'ABANDONED')
                                continue;
                            // Skip if endDate has passed (match definitely over)
                            if (endTime > 0 && now > endTime + (30 * 60 * 1000))
                                continue; // 30 min grace
                            // Skip upcoming matches that started more than 8 hours ago
                            // (means they completed but Cricbuzz didn't update state properly)
                            if (status === 'UPCOMING' &&
                                startTime > 0 &&
                                now > startTime + (8 * 60 * 60 * 1000))
                                continue;
                            // log raw values for debugging
                            console.log(JSON.stringify({
                                match: `${team1.teamSName} vs ${team2.teamSName}`,
                                state: info.state,
                                stateTitle: info.stateTitle,
                                status: info.status,
                                startDate: new Date(Number(info.startDate)).toISOString(),
                                endDate: info.endDate ? new Date(Number(info.endDate)).toISOString() : 'none',
                                now: new Date().toISOString(),
                                endPassed: endTime > 0 ? now > endTime : 'no endDate',
                            }));
                            results.push({
                                externalId: matchId,
                                title: `${team1.teamSName} vs ${team2.teamSName}`,
                                seriesName: info.seriesName || wrapper.seriesName || '',
                                homeTeam: {
                                    externalId: String(team1.teamId),
                                    name: team1.teamName || team1.teamSName || 'Team 1',
                                    shortName: team1.teamSName || 'T1',
                                    logo: team1.imageId
                                        ? `https://cricbuzz-cricket.p.rapidapi.com/img/v1/i1/c${team1.imageId}/i.jpg`
                                        : undefined,
                                },
                                awayTeam: {
                                    externalId: String(team2.teamId),
                                    name: team2.teamName || team2.teamSName || 'Team 2',
                                    shortName: team2.teamSName || 'T2',
                                    logo: team2.imageId
                                        ? `https://cricbuzz-cricket.p.rapidapi.com/img/v1/i1/c${team2.imageId}/i.jpg`
                                        : undefined,
                                },
                                format: normalizeFormat(info.matchFormat || ''),
                                status,
                                venue: [info.venue?.groundName, info.venue?.city, info.venue?.country]
                                    .filter(Boolean).join(', '),
                                scheduledAt: new Date(Number(info.startDate) || Date.now()),
                                scoreData,
                            });
                        }
                    }
                }
            }
        }
        catch (err) {
            logger_1.logger.error('[Cricbuzz] getLiveMatches error', err);
        }
        // Sort: LIVE first, then UPCOMING, then COMPLETED
        results.sort((a, b) => {
            const order = { LIVE: 0, UPCOMING: 1, COMPLETED: 2, ABANDONED: 3 };
            return order[a.status] - order[b.status];
        });
        logger_1.logger.info(`[Cricbuzz] Fetched ${results.length} matches (${results.filter(m => m.status === 'LIVE').length} live)`);
        return results;
    }
    // ── 2. Squad ────────────────────────────────────────────────────────────────
    async getMatchSquad(matchExternalId) {
        const players = [];
        if (this.isRateLimited()) {
            logger_1.logger.info('[Cricbuzz] skipping squad request due to rate limit');
            return players;
        }
        try {
            const { data } = await client.get(`/mcenter/v1/${matchExternalId}/team`);
            for (const teamKey of ['team1', 'team2']) {
                const teamData = data[teamKey];
                if (!teamData)
                    continue;
                const teamId = String(teamData.teamId || '');
                const teamShort = teamData.teamSName || teamData.teamName || teamKey;
                const teamName = teamData.teamName || teamShort;
                const allPlayers = [
                    ...(teamData.playing11 || []),
                    ...(teamData.bench || []),
                ];
                for (const p of allPlayers) {
                    players.push({
                        externalId: String(p.id || p.playerId),
                        name: p.fullName || p.name,
                        photo: p.faceImageId
                            ? `https://cricbuzz-cricket.p.rapidapi.com/img/v1/i1/c${p.faceImageId}/i.jpg`
                            : undefined,
                        teamExternalId: teamId,
                        teamName,
                        teamShortName: teamShort,
                        role: normalizeRole(p.role || ''),
                    });
                }
            }
        }
        catch (err) {
            if (err?.response?.status === 429) {
                this.handleRateLimit();
            }
            logger_1.logger.error(`[Cricbuzz] getMatchSquad error for ${matchExternalId}`, err);
            throw err;
        }
        logger_1.logger.info(`[Cricbuzz] Fetched ${players.length} players for match ${matchExternalId}`);
        return players;
    }
    // ── 3. Ball-by-Ball ─────────────────────────────────────────────────────────
    async getBallByBall(matchExternalId) {
        const events = [];
        try {
            const { data } = await client.get(`/mcenter/v1/${matchExternalId}/commentary`);
            const commentary = data.commentaryList || data.recentCommentary || [];
            for (const ball of commentary) {
                if (!ball || ball.event === 'OVER_BREAK')
                    continue;
                const isWicket = ball.event === 'WICKET' || (ball.commText || '').toLowerCase().includes('out');
                const isWide = ball.event === 'WIDE';
                const isNoBall = ball.event === 'NO_BALL';
                const runs = ball.batRuns ?? ball.totalRuns ?? 0;
                const isFour = runs === 4 && !isWide;
                const isSix = runs === 6;
                const overSplit = String(ball.overNumber || '0').split('.');
                const ballNotation = `${overSplit[0]}.${ball.ballNumber || overSplit[1] || '0'}`;
                events.push({
                    matchExternalId,
                    ball: ballNotation,
                    batsmanExternalId: String(ball.batsman?.id || ball.batsmanId || ''),
                    bowlerExternalId: String(ball.bowler?.id || ball.bowlerId || ''),
                    runs,
                    isFour,
                    isSix,
                    isWicket,
                    wicketType: isWicket ? (ball.wicketCode || 'wicket') : undefined,
                    fielderExternalId: ball.fielder?.id ? String(ball.fielder.id) : undefined,
                    isLegal: !isWide && !isNoBall,
                });
            }
        }
        catch (err) {
            logger_1.logger.error(`[Cricbuzz] getBallByBall error for ${matchExternalId}`, err);
            throw err;
        }
        return events;
    }
    // ── 4. Scorecard ────────────────────────────────────────────────────────────
    async getScorecard(matchExternalId) {
        try {
            const { data } = await client.get(`/mcenter/v1/${matchExternalId}/scorecard`);
            // Normalize to our internal scorecard format
            const innings = (data.scorecard || []).map((inn) => {
                const teamInfo = inn.batTeamDetails || {};
                const batsmen = Object.values(teamInfo.batsmenData || {});
                const bowlers = Object.values(inn.bowlTeamDetails
                    ?.bowlersData || {});
                return {
                    team: {
                        name: teamInfo.batTeamName || '',
                        abbreviation: teamInfo.batTeamSName || '',
                    },
                    runs: inn.scoreDetails?.runs || 0,
                    wickets: inn.scoreDetails?.wickets || 0,
                    overs: inn.scoreDetails?.overs || '0',
                    extras: inn.extrasData?.total || 0,
                    batting: batsmen.map(b => ({
                        player: { id: b.batId, name: b.batName },
                        runs: b.runs || 0,
                        balls: b.balls || 0,
                        fours: b.fours || 0,
                        sixes: b.sixes || 0,
                        strikeRate: b.strikeRate || 0,
                        isOut: b.outDesc !== 'not out' && !!b.outDesc,
                        dismissal: b.outDesc || '',
                    })),
                    bowling: bowlers.map(b => ({
                        player: { id: b.bowlId, name: b.bowlName },
                        overs: b.overs || '0',
                        maidens: b.maidens || 0,
                        runs: b.runs || 0,
                        wickets: b.wickets || 0,
                        economy: b.economy || 0,
                    })),
                };
            });
            return { innings, raw: data };
        }
        catch (err) {
            if (err?.response?.status === 429) {
                this.handleRateLimit();
            }
            logger_1.logger.error(`[Cricbuzz] getScorecard error for ${matchExternalId}`, err);
            throw err;
        }
    }
}
exports.CricbuzzProvider = CricbuzzProvider;
exports.cricbuzzProvider = new CricbuzzProvider();
