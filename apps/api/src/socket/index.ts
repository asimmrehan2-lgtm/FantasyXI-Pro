import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { logger } from '../config/logger';

let io: Server;

export function initSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_URL || 'http://localhost:3000',
      credentials: true,
    },
  });

  // Auth middleware
  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('Unauthorized'));

    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET!) as {
        userId: string;
      };
      (socket as Socket & { userId?: string }).userId = payload.userId;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = (socket as Socket & { userId?: string }).userId;
    logger.info(`Socket connected: ${userId}`);

    // Join match room
    socket.on('join_match', (matchId: string) => {
      socket.join(`match:${matchId}`);
      logger.info(`User ${userId} joined match:${matchId}`);
    });

    // Join tournament room
    socket.on('join_tournament', (tournamentId: string) => {
      socket.join(`tournament:${tournamentId}`);
      logger.info(`User ${userId} joined tournament:${tournamentId}`);
    });

    // Match chat
    socket.on('chat_message', async (data: {
      tournamentId: string;
      message: string;
      emoji?: string;
    }) => {
      const { prisma } = await import('../config/db');
      const chatMsg = await prisma.chatMessage.create({
        data: {
          tournamentId: data.tournamentId,
          userId: userId!,
          message: data.message.slice(0, 200),
          emoji: data.emoji,
        },
        include: { user: { select: { username: true, avatar: true } } },
      });
      io.to(`tournament:${data.tournamentId}`).emit('new_chat', chatMsg);
    });

    // Emoji reaction
    socket.on('emoji_reaction', (data: { tournamentId: string; emoji: string }) => {
      io.to(`tournament:${data.tournamentId}`).emit('emoji_reaction', {
        userId,
        emoji: data.emoji,
      });
    });

    socket.on('disconnect', () => {
      logger.info(`Socket disconnected: ${userId}`);
    });
  });

  return io;
}

export function getIO(): Server {
  if (!io) throw new Error('Socket not initialized');
  return io;
}