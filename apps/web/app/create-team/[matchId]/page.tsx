'use client';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useTeamStore, SelectedPlayer } from '@/store/useTeamStore';
import { useAuthStore } from '@/store/useAuthStore';
import { api, ApiMatchPlayer, ApiMatch } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

type Role = 'WICKETKEEPER' | 'BATSMAN' | 'ALL_ROUNDER' | 'BOWLER';
type FilterTab = 'ALL' | Role;

interface MatchPlayer {
  matchPlayerId: string;
  playerId: string;
  name: string;
  photo?: string;
  role: Role;
  credits: number;
  teamId: string;
  teamShortName: string;
  selectionPct: number;
  recentPoints: number;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

const ROLE_COLORS: Record<Role, string> = {
  WICKETKEEPER: 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20',
  BATSMAN:      'text-blue-400 bg-blue-400/10 border-blue-400/20',
  ALL_ROUNDER:  'text-purple-400 bg-purple-400/10 border-purple-400/20',
  BOWLER:       'text-red-400 bg-red-400/10 border-red-400/20',
};

const ROLE_SHORT: Record<Role, string> = {
  WICKETKEEPER: 'WK', BATSMAN: 'BAT', ALL_ROUNDER: 'AR', BOWLER: 'BWL',
};

function Avatar({ name, photo, size = 'md' }: { name: string; photo?: string; size?: 'sm' | 'md' | 'lg' }) {
  const s = size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-14 h-14 text-base' : 'w-11 h-11 text-sm';
  return (
    <div className={`${s} rounded-full bg-white/10 border border-white/20 flex items-center justify-center font-bold text-white/60 overflow-hidden flex-shrink-0`}>
      {photo
        ? <Image src={photo} alt={name} width={size === 'sm' ? 32 : size === 'lg' ? 56 : 44} height={size === 'sm' ? 32 : size === 'lg' ? 56 : 44} className="w-full h-full object-cover" />
        : <span>{name.split(' ').map(w => w[0]).join('').slice(0, 2)}</span>
      }
    </div>
  );
}

function PlayerRow({ player, isSelected, isCaptain, isViceCaptain, onToggle, onSetCaptain, onSetVC, disabled }: {
  player: MatchPlayer;
  isSelected: boolean;
  isCaptain: boolean;
  isViceCaptain: boolean;
  onToggle: () => void;
  onSetCaptain: () => void;
  onSetVC: () => void;
  disabled: boolean;
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      className={`flex items-center gap-3 p-3 rounded-xl border transition-all
        ${isSelected
          ? 'bg-[#00ff88]/5 border-[#00ff88]/30'
          : disabled
            ? 'bg-white/2 border-white/5 opacity-40 cursor-not-allowed'
            : 'bg-white/5 border-white/10 hover:border-white/20 cursor-pointer'
        }`}
      onClick={() => !disabled && onToggle()}
    >
      <Avatar name={player.name} photo={player.photo} />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-white font-semibold text-sm truncate">{player.name}</p>
          {isCaptain   && <span className="text-[10px] font-black bg-yellow-500 text-black px-1.5 rounded-full">C</span>}
          {isViceCaptain && <span className="text-[10px] font-black bg-orange-400 text-black px-1.5 rounded-full">VC</span>}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className={`text-[10px] px-1.5 py-0 rounded border font-semibold ${ROLE_COLORS[player.role]}`}>
            {ROLE_SHORT[player.role]}
          </span>
          <span className="text-white/30 text-xs">{player.teamShortName}</span>
          <span className="text-white/30 text-xs">{player.selectionPct}% sel</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isSelected && (
          <div className="flex gap-1" onClick={e => e.stopPropagation()}>
            <button
              onClick={onSetCaptain}
              className={`w-7 h-7 rounded-lg text-xs font-black transition-all
                ${isCaptain ? 'bg-yellow-500 text-black' : 'bg-white/10 text-white/50 hover:bg-white/20'}`}
            >C</button>
            <button
              onClick={onSetVC}
              className={`w-7 h-7 rounded-lg text-xs font-black transition-all
                ${isViceCaptain ? 'bg-orange-400 text-black' : 'bg-white/10 text-white/50 hover:bg-white/20'}`}
            >V</button>
          </div>
        )}
        <div className="text-right">
          <p className="text-[#00ff88] font-bold text-sm">{player.credits}</p>
          <p className="text-white/30 text-[10px]">{player.recentPoints}pts</p>
        </div>
        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0
          ${isSelected ? 'bg-[#00ff88] border-[#00ff88]' : 'border-white/20'}`}>
          {isSelected && <span className="text-black text-[10px] font-black">✓</span>}
        </div>
      </div>
    </motion.div>
  );
}

// ─── Pitch View (selected team visual) ───────────────────────────────────────

function PitchView({ players }: { players: SelectedPlayer[] }) {
  const byRole = {
    WICKETKEEPER: players.filter(p => p.role === 'WICKETKEEPER'),
    BATSMAN:      players.filter(p => p.role === 'BATSMAN'),
    ALL_ROUNDER:  players.filter(p => p.role === 'ALL_ROUNDER'),
    BOWLER:       players.filter(p => p.role === 'BOWLER'),
  };

  return (
    <div
      className="relative w-full rounded-2xl overflow-hidden py-6 px-4"
      style={{
        background: 'radial-gradient(ellipse at center, #1a4a1a 0%, #0d2e0d 60%, #081a08 100%)',
        border: '1px solid #00ff8820',
        minHeight: 340,
      }}
    >
      {/* Pitch strip */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-32 bg-amber-800/30 rounded-lg border border-amber-600/20" />

      {/* Field circles */}
      <div className="absolute inset-4 border border-white/5 rounded-full" />
      <div className="absolute inset-10 border border-white/5 rounded-full" />

      <div className="relative z-10 flex flex-col gap-4">
        {([
          { role: 'WICKETKEEPER', label: 'WK' },
          { role: 'BATSMAN',      label: 'BAT' },
          { role: 'ALL_ROUNDER',  label: 'AR' },
          { role: 'BOWLER',       label: 'BWL' },
        ] as const).map(({ role, label }) => (
          <div key={role}>
            <p className="text-white/30 text-[10px] text-center mb-2">{label}</p>
            <div className="flex justify-center gap-4 flex-wrap">
              {byRole[role].length > 0
                ? byRole[role].map(p => (
                    <div key={p.matchPlayerId} className="flex flex-col items-center gap-1">
                      <div className="relative">
                        <Avatar name={p.name} photo={p.photo} size="sm" />
                        {p.isCaptain && (
                          <span className="absolute -top-1 -right-1 text-[8px] font-black bg-yellow-500 text-black w-3.5 h-3.5 rounded-full flex items-center justify-center">C</span>
                        )}
                        {p.isViceCaptain && (
                          <span className="absolute -top-1 -right-1 text-[8px] font-black bg-orange-400 text-black w-3.5 h-3.5 rounded-full flex items-center justify-center">V</span>
                        )}
                      </div>
                      <p className="text-white text-[9px] font-medium text-center max-w-[52px] leading-tight truncate">
                        {p.name.split(' ').slice(-1)[0]}
                      </p>
                    </div>
                  ))
                : (
                  <div className="w-8 h-8 rounded-full border border-dashed border-white/20 flex items-center justify-center">
                    <span className="text-white/20 text-lg">+</span>
                  </div>
                )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Credit Bar ───────────────────────────────────────────────────────────────

function CreditBar({ used, total = 100 }: { used: number; total?: number }) {
  const pct = Math.min((used / total) * 100, 100);
  const isOver = used > total;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-white/40">Credits Used</span>
        <span className={`font-bold ${isOver ? 'text-red-400' : 'text-[#00ff88]'}`}>
          {used.toFixed(1)} / {total}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
        <motion.div
          animate={{ width: `${pct}%` }}
          transition={{ type: 'spring', stiffness: 120 }}
          className={`h-full rounded-full ${isOver ? 'bg-red-500' : 'bg-[#00ff88]'}`}
        />
      </div>
    </div>
  );
}

// ─── Role Counter ─────────────────────────────────────────────────────────────

function RoleCounter({ players }: { players: SelectedPlayer[] }) {
  const counts = {
    WK:  players.filter(p => p.role === 'WICKETKEEPER').length,
    BAT: players.filter(p => p.role === 'BATSMAN').length,
    AR:  players.filter(p => p.role === 'ALL_ROUNDER').length,
    BWL: players.filter(p => p.role === 'BOWLER').length,
  };

  const rules = [
    { label: 'WK', count: counts.WK, min: 1, max: 4, color: 'text-yellow-400' },
    { label: 'BAT', count: counts.BAT, min: 3, max: 6, color: 'text-blue-400' },
    { label: 'AR', count: counts.AR, min: 1, max: 4, color: 'text-purple-400' },
    { label: 'BWL', count: counts.BWL, min: 3, max: 6, color: 'text-red-400' },
  ];

  return (
    <div className="flex justify-between">
      {rules.map(r => {
        const ok = r.count >= r.min && r.count <= r.max;
        return (
          <div key={r.label} className="flex flex-col items-center gap-0.5">
            <span className={`text-lg font-black ${r.count > 0 ? (ok ? r.color : 'text-red-400') : 'text-white/20'}`}>
              {r.count}
            </span>
            <span className="text-white/30 text-[10px]">{r.label}</span>
            <span className="text-white/20 text-[9px]">{r.min}–{r.max}</span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Save Team Modal ──────────────────────────────────────────────────────────

function SaveModal({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('My Dream XI');
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        className="bg-[#0f1520] border border-white/10 rounded-2xl p-6 w-full max-w-sm"
        onClick={e => e.stopPropagation()}
      >
        <h3 className="text-white font-bold text-lg mb-1">Name your team</h3>
        <p className="text-white/40 text-sm mb-5">Give your Dream XI a name</p>

        <input
          value={name}
          onChange={e => setName(e.target.value)}
          maxLength={30}
          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#00ff88]/50 mb-4"
        />

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border border-white/10 text-white/60 font-semibold hover:border-white/20 transition-all"
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(name)}
            disabled={!name.trim()}
            className="flex-1 py-3 rounded-xl bg-[#00ff88] text-black font-bold hover:bg-[#00ff88]/90 transition-all shadow-[0_0_20px_#00ff8830] disabled:opacity-40"
          >
            Save Team 🏏
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const FILTER_TABS: { key: FilterTab; label: string }[] = [
  { key: 'ALL',          label: 'All' },
  { key: 'WICKETKEEPER', label: 'WK' },
  { key: 'BATSMAN',      label: 'BAT' },
  { key: 'ALL_ROUNDER',  label: 'AR' },
  { key: 'BOWLER',       label: 'BWL' },
];

type SortKey = 'credits' | 'selectionPct' | 'recentPoints';

export default function CreateTeamPage() {
  const router = useRouter();
  const { matchId } = useParams<{ matchId: string }>();
  const searchParams = useSearchParams();
  const joinCode = searchParams.get('joinCode');
  const { token } = useAuthStore();

  const {
    selectedPlayers, addPlayer, removePlayer,
    setCaptain, setViceCaptain, totalCredits, reset, isValid,
  } = useTeamStore();

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('recentPoints');
  const [viewMode, setViewMode] = useState<'list' | 'pitch'>('list');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // ── Real data fetching ──
  const { data: match } = useQuery<ApiMatch>({
    queryKey: ['match', matchId],
    queryFn: () => api.matches.byId(matchId),
  });

  const { data: squad, isLoading: squadLoading } = useQuery<ApiMatchPlayer[]>({
    queryKey: ['squad', matchId],
    queryFn: () => api.matches.squad(matchId),
    enabled: !!matchId,
  });

  // Normalize API players to MatchPlayer shape
  const players = useMemo(() => {
    if (!squad) return [];
    return squad.map(mp => ({
      matchPlayerId: mp.id,
      playerId: mp.playerId,
      name: mp.player.name,
      photo: mp.player.photo,
      role: mp.player.role as Role,
      credits: mp.player.credits,
      teamId: mp.player.team.id,
      teamShortName: mp.player.team.shortName,
      selectionPct: mp.player.selectionPct,
      recentPoints: mp.fantasyPoints,
    }));
  }, [squad]);

  // Unique teams for filter tabs
  const teams = useMemo(() => {
    const unique = [...new Set(players.map(p => p.teamShortName))];
    return unique;
  }, [players]);

  const creditsUsed  = totalCredits();
  const playerCount  = selectedPlayers.length;
  const { valid, errors } = isValid();

  const displayPlayers = useMemo(() => {
    return players
      .filter(p => activeTab === 'ALL' || p.role === activeTab)
      .filter(p => teamFilter === 'ALL' || p.teamShortName === teamFilter)
      .sort((a, b) => {
        if (sortBy === 'recentPoints') return b.recentPoints - a.recentPoints;
        if (sortBy === 'credits') return b.credits - a.credits;
        return b.selectionPct - a.selectionPct;
      });
  }, [players, activeTab, teamFilter, sortBy]);

  function isPlayerAddable(player: typeof players[0]): boolean {
    if (selectedPlayers.find(p => p.matchPlayerId === player.matchPlayerId)) return true; // already in — togglable
    if (selectedPlayers.length >= 11) return false;
    if (creditsUsed + player.credits > 100) return false;
    const teamCount = selectedPlayers.filter(p => p.teamId === player.teamId).length;
    if (teamCount >= 7) return false;
    return true;
  }

  async function handleSave(teamName: string) {
    if (!token) { router.push('/login'); return; }
    setSaving(true);
    setSaveError('');
    try {
      const data = await api.teams.create({
        matchId,
        name: teamName,
        players: selectedPlayers.map(p => ({
          matchPlayerId: p.matchPlayerId,
          isCaptain: p.isCaptain,
          isViceCaptain: p.isViceCaptain,
        })),
      }) as { id: string };
      reset();

      if (joinCode) {
        // Join the tournament with the new team
        const joinData = await api.tournaments.join(joinCode, { fantasyTeamId: data.id }) as {tournamentId:string};
        router.push(`/tournaments/${joinData.tournamentId}`);
      } else {
        router.push(`/tournaments?matchId=${matchId}&teamId=${data.id}`);
      }
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Something went wrong');
      setSaving(false);
    }
  }

  if (squadLoading) {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center">
        <div className="text-center">
          <div className="w-12 h-12 border-2 border-[#00ff88]/30 border-t-[#00ff88] rounded-full animate-spin mx-auto mb-4" />
          <p className="text-white/40 text-sm">Loading squad from CricAPI...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0d14] flex flex-col">
      {/* ── Top Bar ── */}
      <header className="sticky top-0 z-40 bg-[#0a0d14]/90 backdrop-blur-sm border-b border-white/10 px-4 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <Link href="/matches" className="text-white/50 hover:text-white transition-colors text-sm flex items-center gap-1">
            ← Matches
          </Link>

          <div className="flex-1 max-w-xs">
            <CreditBar used={creditsUsed} />
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-sm font-bold ${playerCount === 11 ? 'text-[#00ff88]' : 'text-white/50'}`}>
              {playerCount}/11
            </span>
            <button
              onClick={() => setShowSaveModal(true)}
              disabled={!valid}
              className="px-4 py-2 rounded-xl bg-[#00ff88] text-black font-bold text-sm disabled:opacity-30 disabled:cursor-not-allowed hover:bg-[#00ff88]/90 transition-all shadow-[0_0_15px_#00ff8825]"
            >
              Save Team
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-5xl mx-auto w-full px-4 py-4 flex flex-col lg:flex-row gap-4">

        {/* ── LEFT: Player Selection ── */}
        <div className="flex-1 flex flex-col gap-3 min-w-0">

          {/* Match info */}
          <div className="bg-white/5 border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-white font-black text-sm">{match?.homeTeam.shortName}</span>
              <span className="text-white/30 text-xs">vs</span>
              <span className="text-white font-black text-sm">{match?.awayTeam.shortName}</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/20 font-semibold animate-pulse">
              ● LIVE • T20
            </span>
            <span className="text-white/30 text-xs">100 credits</span>
          </div>

          {/* Role counter */}
          <div className="bg-white/5 border border-white/10 rounded-2xl px-4 py-3">
            <RoleCounter players={selectedPlayers} />
          </div>

          {/* Validation errors */}
          <AnimatePresence>
            {errors.length > 0 && playerCount > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="bg-red-500/5 border border-red-500/20 rounded-xl px-4 py-2"
              >
                {errors.map(e => (
                  <p key={e} className="text-red-400 text-xs">• {e}</p>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Filters row */}
          <div className="flex flex-wrap gap-2 items-center">
            {/* Role tabs */}
            <div className="flex gap-1 flex-1">
              {FILTER_TABS.map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all border
                    ${activeTab === tab.key
                      ? 'bg-[#00ff88] text-black border-[#00ff88]'
                      : 'bg-white/5 text-white/50 border-white/10 hover:border-white/20'}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Team filter + Sort */}
          <div className="flex gap-2">
            <div className="flex gap-1">
              {(['ALL', ...teams] as const).map(t => (
                <button
                  key={t}
                  onClick={() => setTeamFilter(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border
                    ${teamFilter === t
                      ? 'bg-white/15 text-white border-white/20'
                      : 'bg-white/5 text-white/30 border-white/10'}`}
                >
                  {t}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as SortKey)}
              className="ml-auto bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white/50 text-xs focus:outline-none"
            >
              <option value="recentPoints">Sort: Points</option>
              <option value="credits">Sort: Credits</option>
              <option value="selectionPct">Sort: Popular</option>
            </select>
          </div>

          {/* Player list */}
          <div className="space-y-2 pb-4">
            <AnimatePresence>
              {displayPlayers.map(player => {
                const sel = selectedPlayers.find(p => p.matchPlayerId === player.matchPlayerId);
                const addable = isPlayerAddable(player);

                return (
                  <PlayerRow
                    key={player.matchPlayerId}
                    player={player}
                    isSelected={!!sel}
                    isCaptain={sel?.isCaptain || false}
                    isViceCaptain={sel?.isViceCaptain || false}
                    disabled={!sel && !addable}
                    onToggle={() => {
                      if (sel) removePlayer(player.matchPlayerId);
                      else addPlayer({ ...player, isCaptain: false, isViceCaptain: false });
                    }}
                    onSetCaptain={() => setCaptain(player.matchPlayerId)}
                    onSetVC={() => setViceCaptain(player.matchPlayerId)}
                  />
                );
              })}
            </AnimatePresence>
          </div>
        </div>

        {/* ── RIGHT: Pitch / Team Summary ── */}
        <div className="lg:w-72 flex flex-col gap-3">
          <div className="sticky top-20 flex flex-col gap-3">
            {/* Toggle */}
            <div className="flex gap-1 bg-white/5 border border-white/10 rounded-xl p-1">
              {(['pitch', 'list'] as const).map(mode => (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all capitalize
                    ${viewMode === mode ? 'bg-white/15 text-white' : 'text-white/40'}`}
                >
                  {mode === 'pitch' ? '🏟️ Pitch' : '📋 List'}
                </button>
              ))}
            </div>

            {viewMode === 'pitch' ? (
              <PitchView players={selectedPlayers} />
            ) : (
              <div className="bg-white/5 border border-white/10 rounded-2xl p-3 space-y-2 max-h-[500px] overflow-y-auto">
                {selectedPlayers.length === 0 ? (
                  <p className="text-white/20 text-sm text-center py-8">Select players →</p>
                ) : (
                  selectedPlayers.map(p => (
                    <div key={p.matchPlayerId} className="flex items-center gap-2 py-1">
                      <Avatar name={p.name} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-xs font-semibold truncate">{p.name}</p>
                        <p className="text-white/30 text-[10px]">{p.teamShortName} · {p.credits}cr</p>
                      </div>
                      <div className="flex gap-1">
                        {p.isCaptain && <span className="text-[9px] bg-yellow-500 text-black px-1 rounded font-black">C</span>}
                        {p.isViceCaptain && <span className="text-[9px] bg-orange-400 text-black px-1 rounded font-black">VC</span>}
                      </div>
                      <button
                        onClick={() => removePlayer(p.matchPlayerId)}
                        className="text-white/20 hover:text-red-400 transition-colors text-xs ml-1"
                      >✕</button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Stats summary */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
              <CreditBar used={creditsUsed} />
              <div className="flex justify-between text-xs text-white/40">
                <span>Players</span>
                <span className={`font-bold ${playerCount === 11 ? 'text-[#00ff88]' : 'text-white'}`}>
                  {playerCount}/11
                </span>
              </div>
              <div className="flex justify-between text-xs text-white/40">
                <span>Captain</span>
                <span className="text-yellow-400 font-semibold">
                  {selectedPlayers.find(p => p.isCaptain)?.name?.split(' ').slice(-1)[0] || '—'}
                </span>
              </div>
              <div className="flex justify-between text-xs text-white/40">
                <span>Vice Captain</span>
                <span className="text-orange-400 font-semibold">
                  {selectedPlayers.find(p => p.isViceCaptain)?.name?.split(' ').slice(-1)[0] || '—'}
                </span>
              </div>
            </div>

            {/* Save error */}
            {saveError && (
              <p className="text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                {saveError}
              </p>
            )}

            {/* Mobile save button */}
            <button
              onClick={() => setShowSaveModal(true)}
              disabled={!valid}
              className="lg:flex py-3 rounded-xl bg-[#00ff88] text-black font-bold text-sm disabled:opacity-30 disabled:cursor-not-allowed hover:bg-[#00ff88]/90 transition-all shadow-[0_0_20px_#00ff8830] w-full"
            >
              {valid ? '✅ Save Team' : `Complete your team (${playerCount}/11)`}
            </button>

            <button
              onClick={reset}
              className="text-white/20 text-xs hover:text-white/40 transition-colors text-center"
            >
              Reset selection
            </button>
          </div>
        </div>
      </div>

      {/* Save Modal */}
      <AnimatePresence>
        {showSaveModal && (
          <SaveModal
            onClose={() => { setShowSaveModal(false); setSaveError(''); }}
            onSave={handleSave}
          />
        )}
      </AnimatePresence>
    </div>
  );
}