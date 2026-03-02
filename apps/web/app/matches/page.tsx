'use client';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { api, ApiMatch } from '@/lib/api';

const FORMAT_COLOR = {
  T20:  'text-purple-400 bg-purple-400/10 border-purple-400/20',
  ODI:  'text-blue-400 bg-blue-400/10 border-blue-400/20',
  TEST: 'text-amber-400 bg-amber-400/10 border-amber-400/20',
};

// Known international team abbreviations to identify major matches
const INTERNATIONAL_ABBREVS = new Set([
  'IND','AUS','ENG','PAK','SA','NZ','WI','SL','BAN','ZIM',
  'AFG','IRE','SCO','NAM','UAE','NED','USA','CAN','OMA','PNG',
  'INDW','AUSW','ENGW','PAKW','SAW','NZW','WIW','SLW','BANW',
]);

function isInternational(match: ApiMatch): boolean {
  return (
    INTERNATIONAL_ABBREVS.has(match.homeTeam.shortName) ||
    INTERNATIONAL_ABBREVS.has(match.awayTeam.shortName)
  );
}

function ScoreDisplay({ scoreData }: { scoreData?: unknown }) {
  const scores = Array.isArray(scoreData)
    ? (scoreData as Array<{ team?: string; r?: number; w?: number; o?: number }>)
    : [];
  if (!scores.length) return null;

  return (
    <div className="flex gap-2 mt-2 flex-wrap">
      {scores.slice(0, 2).map((s, i) => (
        <span
          key={i}
          className="text-white/70 text-xs font-mono bg-white/5 px-2 py-1 rounded-lg border border-white/10"
        >
          {s.team && <span className="text-white/40 mr-1">{s.team}</span>}
          {s.r ?? 0}/{s.w ?? 0}
          {s.o !== undefined && (
            <span className="text-white/30"> ({s.o})</span>
          )}
        </span>
      ))}
    </div>
  );
}

function MatchCard({ match }: { match: ApiMatch }) {
  const isLive = match.status === 'LIVE';
  const isIntl = isInternational(match);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`border rounded-2xl p-5 backdrop-blur-sm transition-all
        ${isLive
          ? 'bg-red-500/5 border-red-500/30 shadow-[0_0_20px_#ff000010]'
          : 'bg-white/5 border-white/10 hover:border-white/20'
        }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-xs px-2 py-0.5 rounded-full border font-semibold
            ${FORMAT_COLOR[match.format]}`}>
            {match.format}
          </span>
          {isLive ? (
            <span className="text-xs px-2 py-0.5 rounded-full border font-semibold
              text-red-400 bg-red-400/10 border-red-400/20 flex items-center gap-1">
              <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
              LIVE
            </span>
          ) : (
            <span className="text-white/30 text-xs">Starting soon</span>
          )}
          {isIntl && (
            <span className="text-xs px-2 py-0.5 rounded-full border font-semibold
              text-[#00ff88] bg-[#00ff88]/10 border-[#00ff88]/20">
              International
            </span>
          )}
        </div>
        <span className="text-white/20 text-xs truncate max-w-32.5 hidden sm:block">
          📍 {match.venue?.split(',')[0]}
        </span>
      </div>

      {/* Teams */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-11 h-11 rounded-full bg-white/10 border border-white/20
            flex items-center justify-center shrink-0 overflow-hidden">
            {match.homeTeam.logo
              ? <img src={match.homeTeam.logo} alt="" className="w-8 h-8 object-contain" />
              : <span className="text-white font-black text-xs">{match.homeTeam.shortName}</span>
            }
          </div>
          <div className="min-w-0">
            <p className="text-white font-bold text-sm truncate">{match.homeTeam.name}</p>
            {isLive && <ScoreDisplay scoreData={(match.scoreData as unknown[]|undefined)?.filter((s: unknown) => (s as {team?:string}).team === match.homeTeam.shortName)} />}
          </div>
        </div>

        <span className="text-white/20 text-sm font-bold shrink-0">VS</span>

        <div className="flex items-center gap-3 flex-1 min-w-0 justify-end">
          <div className="min-w-0 text-right">
            <p className="text-white font-bold text-sm truncate">{match.awayTeam.name}</p>
            {isLive && <ScoreDisplay scoreData={(match.scoreData as unknown[]|undefined)?.filter((s: unknown) => (s as {team?:string}).team === match.awayTeam.shortName)} />}
          </div>
          <div className="w-11 h-11 rounded-full bg-white/10 border border-white/20
            flex items-center justify-center shrink-0 overflow-hidden">
            {match.awayTeam.logo
              ? <img src={match.awayTeam.logo} alt="" className="w-8 h-8 object-contain" />
              : <span className="text-white font-black text-xs">{match.awayTeam.shortName}</span>
            }
          </div>
        </div>
      </div>

      {/* Full score for live (both innings) */}
      {isLive && Array.isArray(match.scoreData) && (match.scoreData as unknown[]).length > 0 && (
        <div className="mt-3 pt-3 border-t border-white/5 flex gap-2 flex-wrap">
          {(match.scoreData as Array<{team?:string;r?:number;w?:number;o?:number}>).map((s, i) => (
            <span key={i} className="text-white/60 text-xs font-mono bg-white/5
              px-3 py-1.5 rounded-lg border border-white/10">
              <span className="text-white/40 mr-1.5">{s.team}</span>
              <span className="text-white font-bold">{s.r}/{s.w}</span>
              <span className="text-white/30 ml-1">({s.o} ov)</span>
            </span>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-2 mt-4 pt-4 border-t border-white/5">
        <Link href={`/create-team/${match.id}`} className="flex-1">
          <button
            disabled={match.status === 'COMPLETED'}
            className="w-full py-2.5 rounded-xl bg-[#00ff88] text-black font-bold
              text-sm hover:bg-[#00ff88]/90 transition-all disabled:opacity-30
              disabled:cursor-not-allowed shadow-[0_0_15px_#00ff8820]"
          >
            {match.status === 'COMPLETED' ? 'Completed' : '🏏 Create Team'}
          </button>
        </Link>
        <Link href={`/matches/${match.id}`}>
          <button className="px-4 py-2.5 rounded-xl border border-white/10
            text-white/50 text-sm hover:border-white/20 hover:text-white transition-all">
            Scorecard
          </button>
        </Link>
      </div>
    </motion.div>
  );
}

function SkeletonCard() {
  return (
    <div className="bg-white/5 border border-white/10 rounded-2xl p-5 animate-pulse">
      <div className="flex gap-2 mb-4">
        <div className="h-5 w-12 bg-white/10 rounded-full" />
        <div className="h-5 w-20 bg-white/10 rounded-full" />
      </div>
      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 bg-white/10 rounded-full" />
          <div className="h-4 w-28 bg-white/10 rounded" />
        </div>
        <div className="h-4 w-6 bg-white/10 rounded" />
        <div className="flex items-center gap-3 flex-row-reverse">
          <div className="w-11 h-11 bg-white/10 rounded-full" />
          <div className="h-4 w-28 bg-white/10 rounded" />
        </div>
      </div>
      <div className="h-10 bg-white/10 rounded-xl mt-4" />
    </div>
  );
}

type StatusFilter = 'ALL' | 'LIVE' | 'UPCOMING';
type TypeFilter   = 'ALL' | 'INTERNATIONAL' | 'DOMESTIC';
type FormatFilter = 'ALL' | 'T20' | 'ODI' | 'TEST';

export default function MatchesPage() {
  const [statusFilter, setStatusFilter]   = useState<StatusFilter>('ALL');
  const [typeFilter, setTypeFilter]       = useState<TypeFilter>('INTERNATIONAL');
  const [formatFilter, setFormatFilter]   = useState<FormatFilter>('ALL');
  const [search, setSearch]               = useState('');

  // suppress hydration warnings caused by browser extensions that add
  // `fdprocessedid` attributes to buttons after SSR. the real fix is to
  // disable the extension, but this prevents the console noise in dev.

  const { data: matches, isLoading, isError, refetch } = useQuery({
    queryKey: ['matches', 'live'],
    queryFn: api.matches.live,
    refetchInterval: 30_000,
    retry: 2,
  });

  const filtered = useMemo(() => {
    return (matches || []).filter(m => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (typeFilter === 'INTERNATIONAL' && !isInternational(m)) return false;
      if (typeFilter === 'DOMESTIC' && isInternational(m)) return false;
      if (formatFilter !== 'ALL' && m.format !== formatFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        return (
          m.homeTeam.name.toLowerCase().includes(q) ||
          m.awayTeam.name.toLowerCase().includes(q) ||
          m.homeTeam.shortName.toLowerCase().includes(q) ||
          m.awayTeam.shortName.toLowerCase().includes(q) ||
          m.venue?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [matches, statusFilter, typeFilter, formatFilter, search]);

  const liveCount = (matches || []).filter(m => m.status === 'LIVE').length;
  const intlCount = (matches || []).filter(m => isInternational(m)).length;

  return (
    <div suppressHydrationWarning className="min-h-screen bg-[#0a0d14]">
      {/* Nav */}
      <nav className="border-b border-white/10 px-6 py-4 flex items-center
        justify-between sticky top-0 z-40 bg-[#0a0d14]/90 backdrop-blur-sm">
        <Link href="/">
          <h1 className="text-xl font-black text-white">
            Fantasy<span className="text-[#00ff88]">XI</span> Pro
          </h1>
        </Link>
        <div className="flex items-center gap-3">
          {liveCount > 0 && (
            <span className="text-red-400 text-xs flex items-center gap-1 font-semibold">
              <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
              {liveCount} Live
            </span>
          )}
          <Link href="/login">
            <button className="px-4 py-2 rounded-lg border border-white/10
              text-white/70 text-sm hover:border-white/20 transition-all">
              Sign in
            </button>
          </Link>
          <Link href="/register">
            <button className="px-4 py-2 rounded-lg bg-[#00ff88] text-black
              font-bold text-sm hover:bg-[#00ff88]/90 transition-all">
              Join Free
            </button>
          </Link>
        </div>
      </nav>

      <main className="max-w-2xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h2 className="text-3xl font-black text-white mb-1">Matches</h2>
            <p className="text-white/40 text-sm">
              {matches ? `${matches.length} total · ${intlCount} international` : 'Loading...'}
            </p>
          </div>
          <button
            onClick={() => refetch()}
            className="text-white/30 hover:text-[#00ff88] text-xs border
              border-white/10 hover:border-[#00ff88]/30 px-3 py-1.5 rounded-lg
              transition-all mt-1"
          >
            ↻ Refresh
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-4">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/20 text-sm">
            🔍
          </span>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search team or venue..."
            className="w-full bg-white/5 border border-white/10 rounded-xl
              pl-9 pr-4 py-2.5 text-white/70 text-sm placeholder-white/20
              focus:outline-none focus:border-white/20 transition-all"
          />
        </div>

        {/* Filters */}
        <div className="space-y-2 mb-6">
          {/* Status */}
          <div className="flex gap-2">
            {(['ALL', 'LIVE', 'UPCOMING'] as StatusFilter[]).map(f => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold
                  transition-all border flex items-center gap-1
                  ${statusFilter === f
                    ? 'bg-[#00ff88] text-black border-[#00ff88]'
                    : 'bg-white/5 text-white/50 border-white/10 hover:border-white/20'
                  }`}
              >
                {f === 'LIVE' && (
                  <span className="w-1.5 h-1.5 bg-current rounded-full animate-pulse" />
                )}
                {f}
              </button>
            ))}
          </div>

          <div className="flex gap-2 flex-wrap">
            {/* Type */}
            {(['ALL', 'INTERNATIONAL', 'DOMESTIC'] as TypeFilter[]).map(f => (
              <button
                key={f}
                onClick={() => setTypeFilter(f)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold
                  transition-all border
                  ${typeFilter === f
                    ? 'bg-white/15 text-white border-white/30'
                    : 'bg-white/5 text-white/40 border-white/10 hover:border-white/20'
                  }`}
              >
                {f === 'INTERNATIONAL' ? '🌍 ' : f === 'DOMESTIC' ? '🏠 ' : ''}{f}
              </button>
            ))}

            {/* Format */}
            {(['ALL', 'T20', 'ODI', 'TEST'] as FormatFilter[]).map(f => (
              <button
                key={f}
                onClick={() => setFormatFilter(f)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold
                  transition-all border
                  ${formatFilter === f
                    ? f === 'T20' ? 'bg-purple-500/20 text-purple-300 border-purple-400/40'
                      : f === 'ODI' ? 'bg-blue-500/20 text-blue-300 border-blue-400/40'
                      : f === 'TEST' ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
                      : 'bg-white/15 text-white border-white/30'
                    : 'bg-white/5 text-white/40 border-white/10 hover:border-white/20'
                  }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Error */}
        {isError && (
          <div className="text-center py-12 bg-red-500/5 border border-red-500/20 rounded-2xl mb-4">
            <p className="text-red-400 font-semibold mb-2">⚠️ Failed to load matches</p>
            <p className="text-white/30 text-sm mb-4">
              Unable to fetch live match data. The data provider may be down.
            </p>
            <button
              onClick={() => refetch()}
              className="px-4 py-2 rounded-lg bg-white/10 text-white text-sm
                hover:bg-white/15 transition-all"
            >
              Try again
            </button>
          </div>
        )}

        {/* Match list */}
        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map(i => <SkeletonCard key={i} />)}
          </div>
        ) : (
          <AnimatePresence mode="popLayout">
            <div className="space-y-4">
              {filtered.map((match, i) => (
                <motion.div
                  key={match.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ delay: i * 0.04 }}
                >
                  <MatchCard match={match} />
                </motion.div>
              ))}

              {filtered.length === 0 && !isLoading && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-center py-20 text-white/30"
                >
                  <p className="text-4xl mb-3">🏏</p>
                  <p className="font-semibold mb-1">No matches found</p>
                  <p className="text-xs text-white/20">
                    {typeFilter === 'INTERNATIONAL'
                      ? 'No international matches right now — try showing Domestic too'
                      : 'Try adjusting your filters'
                    }
                  </p>
                  <button
                    onClick={() => {
                      setTypeFilter('ALL');
                      setStatusFilter('ALL');
                      setFormatFilter('ALL');
                      setSearch('');
                    }}
                    className="mt-4 px-4 py-2 rounded-lg bg-white/5 border
                      border-white/10 text-white/50 text-xs hover:border-white/20
                      transition-all"
                  >
                    Clear all filters
                  </button>
                </motion.div>
              )}
            </div>
          </AnimatePresence>
        )}
      </main>
    </div>
  );
}