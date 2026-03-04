import 'dotenv/config'; // ← MUST be line 1, before everything else

import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';

import { connectDB } from './config/db';
import { logger } from './config/logger';
import { redis } from './config/redis';
import { initSocket } from './socket';
import { errorHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimiter';
import { startMatchPoller } from './jobs/matchPoller';

import authRoutes from './routes/auth.routes';
import teamRoutes from './routes/team.routes';
import tournamentRoutes from './routes/tournament.routes';
import matchRoutes from './routes/match.routes';
import leaderboardRoutes from './routes/leaderboard.routes';

const app = express();
const httpServer = http.createServer(app);

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL, credentials: true }));
app.use(express.json());
app.use('/api', apiLimiter);

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/tournaments', tournamentRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/leaderboard', leaderboardRoutes);

app.get('/health', (_req, res) => res.json({ status: 'ok', ts: Date.now() }));

// ─── Error Handler ────────────────────────────────────────────────────────────
app.use(errorHandler);

// ─── Boot ─────────────────────────────────────────────────────────────────────
async function boot() {
  await connectDB();
  
  // Clear stale match cache on every restart
  const { redis } = await import('./config/redis');
  const keys = await redis.keys('cricbuzz:*');
  if (keys.length > 0) {
    await redis.del(...keys);
    logger.info(`🧹 Cleared ${keys.length} stale cache keys`);
  }

  const providerName = process.env.DATA_PROVIDER === 'espn' ? 'ESPN' : 'Cricbuzz';
  logger.info(`🛠 Using data provider: ${providerName}`);

  initSocket(httpServer);
  startMatchPoller();

  const PORT = process.env.PORT || 4000;
  httpServer.listen(PORT, () => {
    logger.info(`🚀 API running on http://localhost:${PORT}`);
  });
}

boot();