"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
exports.connectDB = connectDB;
const client_1 = require("@prisma/client");
const logger_1 = require("./logger");
const globalForPrisma = globalThis;
exports.prisma = globalForPrisma.prisma ||
    new client_1.PrismaClient({
        log: ['error', 'warn'],
    });
if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = exports.prisma;
}
async function connectDB() {
    try {
        await exports.prisma.$connect();
        logger_1.logger.info('✅ PostgreSQL connected');
    }
    catch (err) {
        logger_1.logger.error('❌ DB connection failed', err);
        process.exit(1);
    }
}
