"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DataProviderService = void 0;
const redis_1 = require("../config/redis");
const db_1 = require("../config/db");
const logger_1 = require("../config/logger");
const cricbuzzProvider_1 = require("./providers/cricbuzzProvider");
const espnCricinfoProvider_1 = require("./providers/espnCricinfoProvider");
// choose which source to use; default to cricbuzz for now
const provider = process.env.DATA_PROVIDER === 'espn' ? espnCricinfoProvider_1.espnProvider : cricbuzzProvider_1.cricbuzzProvider;
// ─── Cached Public API ────────────────────────────────────────────────────────
exports.DataProviderService = {
    async getLiveMatches() {
        // cache key is provider‑agnostic now since we may fall back
        const key = 'matches:live';
        // tests run without a real redis instance, so bypass cache when testing
        if (process.env.NODE_ENV !== 'test') {
            const cached = await (0, redis_1.getCache)(key);
            if (cached)
                return cached;
        }
        try {
            const matches = await provider.getLiveMatches();
            // if our primary provider returned nothing, try ESPN as a backup
            if (matches.length === 0 && provider !== espnCricinfoProvider_1.espnProvider) {
                logger_1.logger.warn('[DataProvider] primary provider returned 0 matches, trying ESPN fallback');
                const fallback = await espnCricinfoProvider_1.espnProvider.getLiveMatches();
                if (process.env.NODE_ENV !== 'test') {
                    await (0, redis_1.setCache)(key, fallback, 20);
                }
                return fallback;
            }
            if (process.env.NODE_ENV !== 'test') {
                await (0, redis_1.setCache)(key, matches, 20);
            }
            return matches;
        }
        catch (err) {
            logger_1.logger.warn('[DataProvider] primary provider failed, falling back to ESPN', err);
            if (provider !== espnCricinfoProvider_1.espnProvider) {
                const matches = await espnCricinfoProvider_1.espnProvider.getLiveMatches();
                await (0, redis_1.setCache)(key, matches, 20);
                return matches;
            }
            throw err; // already ESPN, let caller handle
        }
    },
    async getMatchSquad(matchExternalId) {
        const key = `squad:${matchExternalId}`;
        if (process.env.NODE_ENV !== 'test') {
            const cached = await (0, redis_1.getCache)(key);
            if (cached)
                return cached;
        }
        try {
            const squad = await provider.getMatchSquad(matchExternalId);
            if (squad.length > 0)
                await (0, redis_1.setCache)(key, squad, 300);
            return squad;
        }
        catch (err) {
            logger_1.logger.warn('[DataProvider] getMatchSquad failed, falling back to ESPN', err);
            if (provider !== espnCricinfoProvider_1.espnProvider) {
                const squad = await espnCricinfoProvider_1.espnProvider.getMatchSquad(matchExternalId);
                if (squad.length > 0)
                    await (0, redis_1.setCache)(key, squad, 300);
                return squad;
            }
            throw err;
        }
    },
    async getBallByBall(matchExternalId) {
        return provider.getBallByBall(matchExternalId);
    },
    async getScorecard(matchExternalId) {
        const key = `scorecard:${matchExternalId}`;
        if (process.env.NODE_ENV !== 'test') {
            const cached = await (0, redis_1.getCache)(key);
            if (cached)
                return cached;
        }
        const data = await provider.getScorecard(matchExternalId);
        if (data && process.env.NODE_ENV !== 'test')
            await (0, redis_1.setCache)(key, data, 30);
        return data;
    },
    // ── Sync squad from external provider → PostgreSQL ────────────────────────────
    async syncMatchToDB(matchExternalId) {
        const squad = await this.getMatchSquad(matchExternalId);
        if (squad.length === 0) {
            logger_1.logger.warn(`[Sync] Empty squad for ${matchExternalId}`);
            return;
        }
        logger_1.logger.info(`[Sync] Syncing ${squad.length} players for ${matchExternalId}`);
        for (const player of squad) {
            // Upsert team
            const team = await db_1.prisma.cricketTeam.upsert({
                where: { externalId: player.teamExternalId },
                update: {
                    name: player.teamName || player.teamExternalId,
                    shortName: player.teamShortName || player.teamExternalId,
                },
                create: {
                    externalId: player.teamExternalId,
                    name: player.teamName || player.teamExternalId,
                    shortName: player.teamShortName || player.teamExternalId,
                },
            });
            // Upsert player with external credit algorithm (originally from ESPN sink)
            const credits = calculateInitialCredits(player.role);
            await db_1.prisma.player.upsert({
                where: { externalId: player.externalId },
                update: { name: player.name, photo: player.photo },
                create: {
                    externalId: player.externalId,
                    name: player.name,
                    photo: player.photo,
                    teamId: team.id,
                    role: player.role,
                    credits,
                    selectionPct: 0,
                },
            });
        }
    },
};
// Role-based default credits when no history exists
function calculateInitialCredits(role) {
    switch (role) {
        case 'WICKETKEEPER': return 8.5;
        case 'BATSMAN': return 8.0;
        case 'ALL_ROUNDER': return 8.5;
        case 'BOWLER': return 8.0;
    }
}
