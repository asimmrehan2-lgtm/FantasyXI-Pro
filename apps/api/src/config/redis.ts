import Redis from 'ioredis';
import { logger } from './logger';

export const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: Number(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD,
  retryStrategy: (times) => Math.min(times * 50, 2000),
});

redis.on('connect', () => logger.info('✅ Redis connected'));
redis.on('error', (err) => logger.error('❌ Redis error', err));

// ─── Cache Helpers ─────────────────────────────────────────────────────────

export async function getCache<T>(key: string): Promise<T | null> {
  const data = await redis.get(key);
  return data ? JSON.parse(data) : null;
}

export async function setCache(key: string, value: unknown, ttlSeconds = 30): Promise<void> {
  await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
}

export async function deleteCache(key: string): Promise<void> {
  await redis.del(key);
}

// ─── Redis Sorted Set for Leaderboard ──────────────────────────────────────

export async function updateLeaderboardScore(
  tournamentId: string,
  userId: string,
  score: number
): Promise<void> {
  await redis.zadd(`leaderboard:${tournamentId}`, score, userId);
}

export async function getLeaderboard(
  tournamentId: string,
  limit = 50
): Promise<Array<{ userId: string; score: number; rank: number }>> {
  const results = await redis.zrevrange(
    `leaderboard:${tournamentId}`,
    0,
    limit - 1,
    'WITHSCORES'
  );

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