"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initSocket = initSocket;
exports.getIO = getIO;
const socket_io_1 = require("socket.io");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const logger_1 = require("../config/logger");
let io;
function initSocket(httpServer) {
    io = new socket_io_1.Server(httpServer, {
        cors: {
            origin: process.env.FRONTEND_URL || 'http://localhost:3000',
            credentials: true,
        },
    });
    // Auth middleware
    io.use((socket, next) => {
        const token = socket.handshake.auth.token;
        if (!token)
            return next(new Error('Unauthorized'));
        try {
            const payload = jsonwebtoken_1.default.verify(token, process.env.JWT_SECRET);
            socket.userId = payload.userId;
            next();
        }
        catch {
            next(new Error('Invalid token'));
        }
    });
    io.on('connection', (socket) => {
        const userId = socket.userId;
        logger_1.logger.info(`Socket connected: ${userId}`);
        // Join match room
        socket.on('join_match', (matchId) => {
            socket.join(`match:${matchId}`);
            logger_1.logger.info(`User ${userId} joined match:${matchId}`);
        });
        // Join tournament room
        socket.on('join_tournament', (tournamentId) => {
            socket.join(`tournament:${tournamentId}`);
            logger_1.logger.info(`User ${userId} joined tournament:${tournamentId}`);
        });
        // Match chat
        socket.on('chat_message', async (data) => {
            const { prisma } = await Promise.resolve().then(() => __importStar(require('../config/db')));
            const chatMsg = await prisma.chatMessage.create({
                data: {
                    tournamentId: data.tournamentId,
                    userId: userId,
                    message: data.message.slice(0, 200),
                    emoji: data.emoji,
                },
                include: { user: { select: { username: true, avatar: true } } },
            });
            io.to(`tournament:${data.tournamentId}`).emit('new_chat', chatMsg);
        });
        // Emoji reaction
        socket.on('emoji_reaction', (data) => {
            io.to(`tournament:${data.tournamentId}`).emit('emoji_reaction', {
                userId,
                emoji: data.emoji,
            });
        });
        socket.on('disconnect', () => {
            logger_1.logger.info(`Socket disconnected: ${userId}`);
        });
    });
    return io;
}
function getIO() {
    if (!io)
        throw new Error('Socket not initialized');
    return io;
}
