"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = void 0;
exports.getCache = getCache;
exports.setCache = setCache;
exports.deleteCache = deleteCache;
exports.updateLeaderboardScore = updateLeaderboardScore;
exports.getLeaderboard = getLeaderboard;
const ioredis_1 = __importDefault(require("ioredis"));
const logger_1 = require("./logger");
exports.redis = new ioredis_1.default({
    host: process.env.REDIS_HOST || 'localhost',
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD,
    retryStrategy: (times) => Math.min(times * 50, 2000),
});
exports.redis.on('connect', () => logger_1.logger.info('✅ Redis connected'));
exports.redis.on('error', (err) => logger_1.logger.error('❌ Redis error', err));
// ─── Cache Helpers ─────────────────────────────────────────────────────────
async function getCache(key) {
    const data = await exports.redis.get(key);
    return data ? JSON.parse(data) : null;
}
async function setCache(key, value, ttlSeconds = 30) {
    await exports.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
}
async function deleteCache(key) {
    await exports.redis.del(key);
}
// ─── Redis Sorted Set for Leaderboard ──────────────────────────────────────
async function updateLeaderboardScore(tournamentId, userId, score) {
    await exports.redis.zadd(`leaderboard:${tournamentId}`, score, userId);
}
async function getLeaderboard(tournamentId, limit = 50) {
    const results = await exports.redis.zrevrange(`leaderboard:${tournamentId}`, 0, limit - 1, 'WITHSCORES');
    const leaderboard = [];
    for (let i = 0; i < results.length; i += 2) {
        leaderboard.push({
            userId: results[i],
            score: parseFloat(results[i + 1]),
            rank: Math.floor(i / 2) + 1,
        });
    }
    return leaderboard;
}
