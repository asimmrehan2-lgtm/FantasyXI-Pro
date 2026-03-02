'use client';
import { useState, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { api, LeaderboardEntry, LeaderboardResponse } from '@/lib/api';
import { useTournamentSocket, useSocket } from '@/hooks/useSocket';

// ── Invite Modal ──────────────────────────────────────────────────────────────

function InviteModal({ code, onClose }: { code: string; onClose: () => void }) {
  const url = `${window.location.origin}/join/${code}`;
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-[#0f1520] border border-white/10 rounded-2xl p-6 w-full max-w-sm"
        onClick={e => e.stopPropagation()}
      >
        <h3 className="text-white font-bold text-lg mb-1">Invite Friends 🎉</h3>
        <p className="text-white/40 text-sm mb-5">Share this link to invite friends</p>

        <div className="bg-white/5 border border-white/10 rounded-xl px-4 py-3 mb-4">
          <p className="text-[#00ff88] text-xs font-mono break-all">{url}</p>
        </div>

        <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-3 py-2 mb-4">
          <span className="text-white/40 text-xs">Invite Code:</span>
          <span className="text-white font-mono font-bold text-sm">{code}</span>
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl border border-white/10 text-white/60 font-semibold text-sm hover:border-white/20 transition-all">
            Close
          </button>
          <button
            onClick={copy}
            className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all
              ${copied ? 'bg-[#00ff88]/20 text-[#00ff88] border border-[#00ff88]/30' : 'bg-[#00ff88] text-black hover:bg-[#00ff88]/90'}`}
          >
            {copied ? '✓ Copied!' : 'Copy Link'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Chat Box ──────────────────────────────────────────────────────────────────

interface ChatMsg {
  id: string;
  userId: string;
  message: string;
  emoji?: string;
  user: { username: string; avatar?: string };
  createdAt: string;
}

function ChatBox({ tournamentId }: { tournamentId: string }) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const { token, user } = useAuthStore();
  const socket = useSocket();

  const handleChat = useCallback((data: unknown) => {
    setMessages(prev => [...prev.slice(-49), data as ChatMsg]);
  }, []);

  useTournamentSocket(tournamentId, () => {}, handleChat);

  const EMOJIS = ['🔥', '💥', '🏏', '👑', '🎯', '💪'];

  function sendMessage(msg: string, emoji?: string) {
    if (!socket || (!msg.trim() && !emoji)) return;
    socket.emit('chat_message', { tournamentId, message: msg, emoji });
    setInput('');
  }

  return (
    <div className="bg-white/5 border border-white/10 rounded-2xl flex flex-col h-72">
      <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2">
        <span className="w-2 h-2 bg-[#00ff88] rounded-full animate-pulse" />
        <span className="text-white/60 text-sm font-semibold">Live Chat</span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5">
        {messages.length === 0 && (
          <p className="text-white/20 text-xs text-center pt-4">No messages yet. Start the chat!</p>
        )}
        {messages.map((msg, i) => (
          <div key={i} className={`flex items-start gap-2 ${msg.userId === user?.id ? 'flex-row-reverse' : ''}`}>
            <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-bold text-white/50 flex-shrink-0">
              {msg.user?.username?.[0]?.toUpperCase()}
            </div>
            <div className={`rounded-xl px-3 py-1.5 max-w-[75%] ${msg.userId === user?.id ? 'bg-[#00ff88]/15 border border-[#00ff88]/20' : 'bg-white/5 border border-white/10'}`}>
              {msg.emoji && <span className="text-base">{msg.emoji}</span>}
              {msg.message && <p className="text-white/80 text-xs">{msg.message}</p>}
              <p className="text-white/20 text-[9px] mt-0.5">{msg.user?.username}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Emoji row */}
      <div className="px-3 py-1.5 flex gap-2 border-t border-white/5">
        {EMOJIS.map(e => (
          <button key={e} onClick={() => sendMessage('', e)} className="text-lg hover:scale-125 transition-transform">
            {e}
          </button>
        ))}
      </div>

      {/* Input */}
      <div className="px-3 pb-3 flex gap-2">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && sendMessage(input)}
          placeholder="Type a message..."
          maxLength={200}
          className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white/80 text-xs placeholder-white/20 focus:outline-none focus:border-white/20"
        />
        <button
          onClick={() => sendMessage(input)}
          className="px-3 py-2 rounded-xl bg-[#00ff88]/20 text-[#00ff88] text-xs font-bold hover:bg-[#00ff88]/30 transition-all"
        >→</button>
      </div>
    </div>
  );
}

// ── Leaderboard Row ───────────────────────────────────────────────────────────

function LeaderboardRow({ entry, prevRank, isMe }: {
  entry: LeaderboardEntry;
  prevRank?: number;
  isMe: boolean;
}) {
  const moved = prevRank !== undefined && prevRank !== entry.rank;
  const movedUp = prevRank !== undefined && prevRank > entry.rank;

  const rankDisplay =
    entry.rank === 1 ? '🥇' :
    entry.rank === 2 ? '🥈' :
    entry.rank === 3 ? '🥉' :
    `#${entry.rank}`;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-all
        ${isMe
          ? 'bg-[#00ff88]/5 border-[#00ff88]/20'
          : 'bg-white/3 border-white/8 hover:bg-white/5'}`}
    >
      {/* Rank */}
      <div className="w-10 text-center flex-shrink-0">
        <span className="text-sm font-black">{rankDisplay}</span>
        {moved && (
          <motion.span
            initial={{ opacity: 0, y: movedUp ? 4 : -4 }}
            animate={{ opacity: 1, y: 0 }}
            className={`block text-[9px] font-bold ${movedUp ? 'text-[#00ff88]' : 'text-red-400'}`}
          >
            {movedUp ? '▲' : '▼'}
          </motion.span>
        )}
      </div>

      {/* Avatar */}
      <div className={`w-9 h-9 rounded-full border flex items-center justify-center font-bold text-sm flex-shrink-0
        ${isMe ? 'bg-[#00ff88]/20 border-[#00ff88]/30 text-[#00ff88]' : 'bg-white/10 border-white/20 text-white/50'}`}>
        {entry.username?.[0]?.toUpperCase()}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className={`font-semibold text-sm truncate ${isMe ? 'text-[#00ff88]' : 'text-white'}`}>
          {entry.username} {isMe && '(you)'}
        </p>
        {entry.captainName && (
          <p className="text-white/30 text-xs">C: {entry.captainName}</p>
        )}
      </div>

      {/* Points */}
      <motion.div
        key={entry.totalPoints}
        initial={{ scale: 1.2, color: '#00ff88' }}
        animate={{ scale: 1, color: '#ffffff' }}
        transition={{ duration: 0.4 }}
        className="text-right flex-shrink-0"
      >
        <p className="font-bold text-sm">{entry.totalPoints.toFixed(1)}</p>
        <p className="text-white/30 text-[10px]">pts</p>
      </motion.div>
    </motion.div>
  );
}

// ── Live Score Banner ─────────────────────────────────────────────────────────

function LiveScoreBanner({ match }: { match?: { homeTeam: {shortName:string}; awayTeam: {shortName:string}; scoreData?: unknown; status: string } }) {
  if (!match) return null;

  const scores = Array.isArray(match.scoreData) ? match.scoreData as Array<{r?:number;w?:number;o?:number}> : [];

  return (
    <div className={`rounded-2xl border px-4 py-3 flex items-center justify-between
      ${match.status === 'LIVE' ? 'bg-red-500/5 border-red-500/20' : 'bg-white/5 border-white/10'}`}>
      <div className="flex items-center gap-3">
        {match.status === 'LIVE' && (
          <span className="flex items-center gap-1.5 text-red-400 text-xs font-bold">
            <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
            LIVE
          </span>
        )}
        <span className="text-white font-bold text-sm">
          {match.homeTeam.shortName} <span className="text-white/30">vs</span> {match.awayTeam.shortName}
        </span>
      </div>
      <div className="flex gap-3">
        {scores.slice(0, 2).map((s, i) => (
          <span key={i} className="text-white/60 text-xs font-mono bg-white/5 px-2 py-1 rounded-lg border border-white/10">
            {s.r ?? 0}/{s.w ?? 0}
            {s.o !== undefined && <span className="text-white/30"> ({s.o})</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function TournamentPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthStore();
  const router = useRouter();

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [prevRanks, setPrevRanks] = useState<Record<string, number>>({});
  const [showInvite, setShowInvite] = useState(false);
  const [activeTab, setActiveTab] = useState<'leaderboard' | 'chat'>('leaderboard');

  useEffect(() => {
    if (!user) router.push('/login');
  }, [user, router]);

  const { data, isLoading, refetch } = useQuery<LeaderboardResponse>({
    queryKey: ['tournament', id],
    queryFn: () => api.tournaments.leaderboard(id),
    enabled: !!id && !!user,
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (data) {
      setLeaderboard(data.leaderboard);
    }
  }, [data]);

  // WebSocket: real-time leaderboard updates
  const handleLeaderboardUpdate = useCallback((update: unknown) => {
    const upd = update as { userId: string; totalPoints: number };
    setLeaderboard(prev => {
      // Store old ranks
      const oldRanks: Record<string, number> = {};
      prev.forEach(e => { oldRanks[e.userId] = e.rank; });
      setPrevRanks(oldRanks);

      const next = prev.map(e =>
        e.userId === upd.userId ? { ...e, totalPoints: upd.totalPoints } : e
      );
      return next.sort((a, b) => b.totalPoints - a.totalPoints).map((e, i) => ({ ...e, rank: i + 1 }));
    });
  }, []);

  useTournamentSocket(id, handleLeaderboardUpdate, () => {});

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-2 border-[#00ff88]/30 border-t-[#00ff88] rounded-full animate-spin mx-auto mb-4" />
          <p className="text-white/40 text-sm">Loading tournament...</p>
        </div>
      </div>
    );
  }

  const tournament = (data as LeaderboardResponse)?.tournament;
  const myRank = leaderboard.find(e => e.userId === user?.id);

  return (
    <div className="min-h-screen bg-[#0a0d14]">
      {/* Nav */}
      <nav className="border-b border-white/10 px-6 py-4 flex items-center justify-between sticky top-0 z-40 bg-[#0a0d14]/90 backdrop-blur-sm">
        <Link href="/tournaments" className="text-white/50 hover:text-white text-sm transition-colors">
          ← Tournaments
        </Link>
        <h1 className="text-base font-black text-white truncate max-w-[180px]">{tournament?.name}</h1>
        <button
          onClick={() => setShowInvite(true)}
          className="px-3 py-1.5 rounded-lg bg-[#00ff88]/10 border border-[#00ff88]/20 text-[#00ff88] text-xs font-semibold hover:bg-[#00ff88]/20 transition-all"
        >
          + Invite
        </button>
      </nav>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">

        {/* Live score banner */}
        <LiveScoreBanner match={tournament?.match as never} />

        {/* My rank card */}
        {myRank && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-gradient-to-r from-[#00ff88]/10 to-[#00d4ff]/10 border border-[#00ff88]/20 rounded-2xl px-4 py-3 flex items-center justify-between"
          >
            <div>
              <p className="text-white/50 text-xs">Your Rank</p>
              <p className="text-[#00ff88] font-black text-2xl">#{myRank.rank}</p>
            </div>
            <div className="text-right">
              <p className="text-white/50 text-xs">Points</p>
              <motion.p
                key={myRank.totalPoints}
                initial={{ scale: 1.2, color: '#00ff88' }}
                animate={{ scale: 1, color: '#ffffff' }}
                className="text-white font-black text-2xl"
              >
                {myRank.totalPoints.toFixed(1)}
              </motion.p>
            </div>
            <div className="text-right">
              <p className="text-white/50 text-xs">Players</p>
              <p className="text-white font-bold">{tournament?.entryCount}/{tournament?.maxPlayers}</p>
            </div>
          </motion.div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-white/5 border border-white/10 rounded-xl p-1">
          {(['leaderboard', 'chat'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all capitalize
                ${activeTab === tab ? 'bg-white/15 text-white' : 'text-white/40 hover:text-white/60'}`}
            >
              {tab === 'leaderboard' ? '🏆 Leaderboard' : '💬 Chat'}
            </button>
          ))}
        </div>

        {/* Leaderboard */}
        {activeTab === 'leaderboard' && (
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-white/30 px-4 pb-1">
              <span>Player</span>
              <span>Points</span>
            </div>
            <AnimatePresence mode="popLayout">
              {leaderboard.map(entry => (
                <LeaderboardRow
                  key={entry.userId}
                  entry={entry}
                  prevRank={prevRanks[entry.userId]}
                  isMe={entry.userId === user?.id}
                />
              ))}
            </AnimatePresence>
            {leaderboard.length === 0 && (
              <div className="text-center py-12 text-white/30">
                <p className="text-3xl mb-2">👥</p>
                <p className="text-sm">No players yet. Invite friends!</p>
              </div>
            )}
          </div>
        )}

        {/* Chat */}
        {activeTab === 'chat' && <ChatBox tournamentId={id} />}

        {/* Refresh note */}
        <p className="text-center text-white/20 text-xs pb-4">
          🔴 Updates live via WebSocket · Polls every 30s as fallback
        </p>
      </main>

      {/* Invite modal */}
      <AnimatePresence>
        {showInvite && tournament && (
          <InviteModal code={tournament.inviteCode} onClose={() => setShowInvite(false)} />
        )}
      </AnimatePresence>
    </div>
  );
}