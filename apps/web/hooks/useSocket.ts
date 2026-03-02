'use client';
import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/useAuthStore';

let socketInstance: Socket | null = null;

function getOrCreateSocket(token: string) {
  if (!socketInstance) {
    socketInstance = io(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000', {
      auth: { token },
      transports: ['websocket'],
    });
  } else {
    socketInstance.auth = { token };
  }

  return socketInstance;
}

export function useSocket() {
  const token = useAuthStore(s => s.token);

  if (!token) return null;
  return getOrCreateSocket(token);
}

export function useLivePoints(matchId: string, onUpdate: (data: unknown) => void) {
  const socket = useSocket();

  // Subscribe to live points stream for the selected match.
  useEffect(() => {
    if (!socket || !matchId) return;

    socket.emit('join_match', matchId);
    socket.on('points_update', onUpdate);

    return () => {
      socket.off('points_update', onUpdate);
    };
  }, [socket, matchId, onUpdate]);
}

export function useTournamentSocket(
  tournamentId: string,
  onLeaderboard: (data: unknown) => void,
  onChat: (data: unknown) => void
) {
  const socket = useSocket();

  // Join tournament channels and tear down listeners on dependency changes.
  useEffect(() => {
    if (!socket || !tournamentId) return;

    socket.emit('join_tournament', tournamentId);
    socket.on('leaderboard_update', onLeaderboard);
    socket.on('new_chat', onChat);

    return () => {
      socket.off('leaderboard_update', onLeaderboard);
      socket.off('new_chat', onChat);
    };
  }, [socket, tournamentId, onLeaderboard, onChat]);
}
