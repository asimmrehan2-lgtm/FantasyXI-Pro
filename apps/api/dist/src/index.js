"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config"); // ← MUST be line 1, before everything else
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const db_1 = require("./config/db");
const logger_1 = require("./config/logger");
const redis_1 = require("./config/redis");
const socket_1 = require("./socket");
const errorHandler_1 = require("./middleware/errorHandler");
const rateLimiter_1 = require("./middleware/rateLimiter");
const matchPoller_1 = require("./jobs/matchPoller");
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const team_routes_1 = __importDefault(require("./routes/team.routes"));
const tournament_routes_1 = __importDefault(require("./routes/tournament.routes"));
const match_routes_1 = __importDefault(require("./routes/match.routes"));
const leaderboard_routes_1 = __importDefault(require("./routes/leaderboard.routes"));
const app = (0, express_1.default)();
const httpServer = http_1.default.createServer(app);
// ─── Middleware ───────────────────────────────────────────────────────────────
app.use((0, helmet_1.default)());
app.use((0, cors_1.default)({ origin: process.env.FRONTEND_URL, credentials: true }));
app.use(express_1.default.json());
app.use('/api', rateLimiter_1.apiLimiter);
// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/auth', auth_routes_1.default);
app.use('/api/teams', team_routes_1.default);
app.use('/api/tournaments', tournament_routes_1.default);
app.use('/api/matches', match_routes_1.default);
app.use('/api/leaderboard', leaderboard_routes_1.default);
app.get('/health', (_req, res) => res.json({ status: 'ok', ts: Date.now() }));
// ─── Error Handler ────────────────────────────────────────────────────────────
app.use(errorHandler_1.errorHandler);
// ─── Boot ─────────────────────────────────────────────────────────────────────
async function boot() {
    const providerName = process.env.DATA_PROVIDER === 'espn' ? 'ESPN' : 'Cricbuzz';
    logger_1.logger.info(`🛠 Using data provider: ${providerName}`);
    await (0, db_1.connectDB)();
    // Clear stale match cache on startup
    const keys = await redis_1.redis.keys('cricbuzz:*');
    if (keys.length > 0) {
        await redis_1.redis.del(...keys);
        logger_1.logger.info(`🧹 Cleared ${keys.length} stale cache keys`);
    }
    (0, socket_1.initSocket)(httpServer);
    (0, matchPoller_1.startMatchPoller)();
    const PORT = process.env.PORT || 4000;
    httpServer.listen(PORT, () => {
        logger_1.logger.info(`🚀 API running on http://localhost:${PORT}`);
    });
}
boot();
