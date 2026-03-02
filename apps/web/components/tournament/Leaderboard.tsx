'use client';
import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTournamentSocket } from '@/hooks/useSocket';

interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  avatar?: string;
  score: number;
  captainName?: string;
}

export function Leaderboard({
  tournamentId,
  initialEntries,
}: {
  tournamentId: string;
  initialEntries: LeaderboardEntry[];
}) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>(initialEntries);

  const handleLeaderboard = useCallback((data: unknown) => {
    const update = data as { userId: string; totalPoints: number };
    setEntries(prev => {
      const updated = prev.map(e =>
        e.userId === update.userId ? { ...e, score: update.totalPoints } : e
      );
      return updated.sort((a, b) => b.score - a.score).map((e, i) => ({ ...e, rank: i + 1 }));
    });
  }, []);

  useTournamentSocket(tournamentId, handleLeaderboard, () => {});

  const getRankColor = (rank: number) => {
    if (rank === 1) return 'text-yellow-400';
    if (rank === 2) return 'text-slate-300';
    if (rank === 3) return 'text-amber-600';
    return 'text-white/50';
  };

  const getRankBg = (rank: number) => {
    if (rank === 1) return 'bg-yellow-500/10 border-yellow-500/30';
    if (rank === 2) return 'bg-slate-400/10 border-slate-400/30';
    if (rank === 3) return 'bg-amber-600/10 border-amber-600/30';
    return 'bg-white/5 border-white/10';
  };

  return (
    <div className="space-y-2">
      <AnimatePresence mode="popLayout">
        {entries.map((entry) => (
          <motion.div
            key={entry.userId}
            layout
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
            className={`flex items-center gap-3 p-3 rounded-xl border ${getRankBg(entry.rank)}`}
          >
            <span className={`text-lg font-black w-8 text-center ${getRankColor(entry.rank)}`}>
              {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`}
            </span>

            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center font-bold text-white text-sm border border-white/20">
              {entry.username?.[0]?.toUpperCase()}
            </div>

            <div className="flex-1">
              <p className="font-semibold text-white text-sm">{entry.username}</p>
              {entry.captainName && (
                <p className="text-white/40 text-xs">C: {entry.captainName}</p>
              )}
            </div>

            <div className="text-right">
              <motion.p
                key={entry.score}
                initial={{ scale: 1.3, color: '#00ff88' }}
                animate={{ scale: 1, color: '#ffffff' }}
                className="font-bold text-sm"
              >
                {entry.score.toFixed(1)} pts
              </motion.p>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}