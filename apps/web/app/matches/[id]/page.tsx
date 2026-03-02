'use client';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api, ApiMatch } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface InningScore {
  team: string;
  r: number;
  w: number;
  o: number;
  target?: number;
}

interface ScorecardBatter {
  player: { id: number; name: string };
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal?: string;
}

interface ScorecardBowler {
  player: { id: number; name: string };
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
}

interface Inning {
  team: { name: string; abbreviation: string };
  runs: number;
  wickets: number;
  overs: string;
  batting: ScorecardBatter[];
  bowling: ScorecardBowler[];
  extras?: number;
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function PlayerInitials({ name }: { name: string }) {
  const parts = name.trim().split(' ');
  const initials =
    parts.length > 1
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`
      : name.slice(0, 2);

  return (
    <div className="w-8 h-8 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-[10px] font-bold text-white/50 flex-shrink-0">
      {initials.toUpperCase()}
    </div>
  );
}

function BattingTable({ batters }: { batters: ScorecardBatter[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-white/30 border-b border-white/5">
            <th className="text-left py-2 pr-3 font-medium min-w-[140px]">Batter</th>
            <th className="text-right py-2 px-2 font-medium w-10">R</th>
            <th className="text-right py-2 px-2 font-medium w-10">B</th>
            <th className="text-right py-2 px-2 font-medium w-8">4s</th>
            <th className="text-right py-2 px-2 font-medium w-8">6s</th>
            <th className="text-right py-2 pl-2 font-medium w-14">SR</th>
          </tr>
        </thead>
        <tbody>
          {batters.map((b, i) => (
            <motion.tr
              key={i}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.03 }}
              className={`border-b border-white/5 ${
                !b.isOut ? 'text-[#00ff88]' : 'text-white/70'
              }`}
            >
              <td className="py-2.5 pr-3">
                <div className="flex items-center gap-2">
                  <PlayerInitials name={b.player.name} />
                  <div>
                    <p className="font-semibold">{b.player.name}</p>
                    {b.dismissal && (
                      <p className="text-white/30 text-[10px]">{b.dismissal}</p>
                    )}
                    {!b.isOut && (
                      <p className="text-[#00ff88] text-[10px] font-bold">
                        batting*
                      </p>
                    )}
                  </div>
                </div>
              </td>
              <td className="text-right px-2 font-bold">{b.runs}</td>
              <td className="text-right px-2 text-white/50">{b.balls}</td>
              <td className="text-right px-2 text-white/50">{b.fours}</td>
              <td className="text-right px-2 text-white/50">{b.sixes}</td>
              <td className="text-right pl-2 text-white/50">
                {b.strikeRate?.toFixed(1)}
              </td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BowlingTable({ bowlers }: { bowlers: ScorecardBowler[] }) {
  return (
    <div className="overflow-x-auto mt-4 pt-4 border-t border-white/5">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-white/30 border-b border-white/5">
            <th className="text-left py-2 pr-3 font-medium min-w-[130px]">
              Bowler
            </th>
            <th className="text-right py-2 px-2 font-medium w-10">O</th>
            <th className="text-right py-2 px-2 font-medium w-8">M</th>
            <th className="text-right py-2 px-2 font-medium w-10">R</th>
            <th className="text-right py-2 px-2 font-medium w-8">W</th>
            <th className="text-right py-2 pl-2 font-medium w-14">ECON</th>
          </tr>
        </thead>
        <tbody>
          {bowlers.map((b, i) => (
            <tr key={i} className="border-b border-white/5 text-white/70">
              <td className="py-2.5 pr-3">
                <div className="flex items-center gap-2">
                  <PlayerInitials name={b.player.name} />
                  <p className="font-semibold">{b.player.name}</p>
                </div>
              </td>
              <td className="text-right px-2 text-white/50">{b.overs}</td>
              <td className="text-right px-2 text-white/50">{b.maidens}</td>
              <td className="text-right px-2">{b.runs}</td>
              <td className="text-right px-2 font-bold text-[#00ff88]">
                {b.wickets}
              </td>
              <td
                className={`text-right pl-2 font-medium ${
                  b.economy < 7
                    ? 'text-[#00ff88]'
                    : b.economy > 10
                    ? 'text-red-400'
                    : 'text-white/50'
                }`}
              >
                {b.economy?.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InningCard({ inning, index }: { inning: Inning; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1 }}
      className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-white/3">
        <div>
          <p className="text-white font-bold">{inning.team?.name}</p>
          <p className="text-white/40 text-xs mt-0.5">Innings {index + 1}</p>
        </div>
        <div className="text-right">
          <p className="text-[#00ff88] font-black text-2xl">
            {inning.runs}/{inning.wickets}
          </p>
          <p className="text-white/40 text-xs">({inning.overs} ov)</p>
        </div>
      </div>

      {/* Tables */}
      <div className="p-4">
        <BattingTable batters={inning.batting || []} />
        {inning.extras !== undefined && (
          <p className="text-white/30 text-xs mt-2 pl-10">
            Extras: {inning.extras}
          </p>
        )}
        <BowlingTable bowlers={inning.bowling || []} />
      </div>
    </motion.div>
  );
}

function LiveCurrentOver({ balls }: { balls: string[] }) {
  if (!balls?.length) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white/5 border border-white/10 rounded-2xl px-5 py-4"
    >
      <p className="text-white/40 text-xs font-semibold uppercase tracking-wider mb-3">
        Current Over
      </p>
      <div className="flex items-center gap-2 flex-wrap">
        {balls.map((ball, i) => {
          const isWicket = ball === 'W' || ball.toUpperCase().includes('W');
          const isWide   = ball.toLowerCase().includes('wd');
          const isNoBall = ball.toLowerCase().includes('nb');
          const isSix    = ball === '6';
          const isFour   = ball === '4';

          return (
            <motion.div
              key={i}
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: i * 0.06, type: 'spring', stiffness: 200 }}
              className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-black border-2 shadow-sm
                ${isWicket
                  ? 'bg-red-500/20 border-red-500 text-red-400 shadow-red-500/20'
                  : isSix
                  ? 'bg-[#00ff88]/20 border-[#00ff88] text-[#00ff88] shadow-[#00ff88]/20'
                  : isFour
                  ? 'bg-blue-500/20 border-blue-500 text-blue-400 shadow-blue-500/20'
                  : isWide
                  ? 'bg-yellow-500/20 border-yellow-500/50 text-yellow-400'
                  : isNoBall
                  ? 'bg-orange-500/20 border-orange-500/50 text-orange-400'
                  : 'bg-white/10 border-white/20 text-white/60'
                }`}
            >
              {ball}
            </motion.div>
          );
        })}
        {/* Empty upcoming ball slot */}
        <div className="w-10 h-10 rounded-full border-2 border-dashed border-white/10" />
      </div>
    </motion.div>
  );
}

function SkeletonScorecard() {
  return (
    <div className="space-y-4">
      {[1, 2].map(i => (
        <div
          key={i}
          className="bg-white/5 border border-white/10 rounded-2xl p-5 animate-pulse"
        >
          <div className="flex justify-between mb-4">
            <div className="h-4 w-28 bg-white/10 rounded" />
            <div className="h-6 w-16 bg-white/10 rounded" />
          </div>
          {[1, 2, 3, 4, 5].map(j => (
            <div
              key={j}
              className="flex justify-between py-2.5 border-b border-white/5"
            >
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-white/10 rounded-full" />
                <div className="h-3 w-28 bg-white/10 rounded" />
              </div>
              <div className="flex gap-3">
                <div className="h-3 w-6 bg-white/10 rounded" />
                <div className="h-3 w-6 bg-white/10 rounded" />
                <div className="h-3 w-10 bg-white/10 rounded" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MatchDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data: match } = useQuery<ApiMatch>({
    queryKey: ['match', id],
    queryFn: () => api.matches.byId(id),
    refetchInterval: 30_000,
    enabled: !!id,
  });

  const { data: scorecard, isLoading: scLoading } = useQuery({
    queryKey: ['scorecard', id],
    queryFn: () =>
      fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/api/matches/${id}/scorecard`
      ).then(r => r.json()),
    refetchInterval: match?.status === 'LIVE' ? 12_000 : false,
    enabled: !!id,
  });

  const innings: Inning[] =
    scorecard?.innings || scorecard?.scorecard || [];

  const currentOver: string[] =
    scorecard?.match?.liveInning?.currentOver?.balls || [];

  const isLive = match?.status === 'LIVE';

  const scores = Array.isArray(match?.scoreData)
    ? (match.scoreData as InningScore[])
    : [];

  const homeScores = scores.filter(
    s => s.team === match?.homeTeam.shortName
  );
  const awayScores = scores.filter(
    s => s.team === match?.awayTeam.shortName
  );

  return (
    <div className="min-h-screen bg-[#0a0d14]">
      {/* ── Nav ── */}
      <nav className="border-b border-white/10 px-6 py-4 flex items-center justify-between sticky top-0 z-40 bg-[#0a0d14]/90 backdrop-blur-sm">
        <Link
          href="/matches"
          className="text-white/50 hover:text-white text-sm transition-colors flex items-center gap-1"
        >
          ← Matches
        </Link>

        <span className="text-white font-bold text-sm truncate max-w-[200px]">
          {match
            ? `${match.homeTeam.shortName} vs ${match.awayTeam.shortName}`
            : '...'}
        </span>

        {isLive && (
          <span className="flex items-center gap-1.5 text-red-400 text-xs font-bold">
            <span className="w-1.5 h-1.5 bg-red-400 rounded-full animate-pulse" />
            LIVE
          </span>
        )}
      </nav>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">

        {/* ── Match header card ── */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white/5 border border-white/10 rounded-2xl p-5"
        >
          {/* Format + venue */}
          <div className="flex items-center justify-between mb-5">
            <span
              className={`text-xs px-2.5 py-0.5 rounded-full border font-semibold
              ${match?.format === 'T20'
                ? 'text-purple-400 bg-purple-400/10 border-purple-400/20'
                : match?.format === 'ODI'
                ? 'text-blue-400 bg-blue-400/10 border-blue-400/20'
                : 'text-amber-400 bg-amber-400/10 border-amber-400/20'
              }`}
            >
              {match?.format || '—'}
            </span>
            <span className="text-white/30 text-xs truncate max-w-[180px]">
              📍 {match?.venue}
            </span>
          </div>

          {/* Teams + scores */}
          <div className="flex items-center justify-between gap-4">
            {/* Home */}
            <div className="flex-1 text-center">
              <div className="w-16 h-16 rounded-full bg-white/10 border-2 border-white/20 flex items-center justify-center mx-auto mb-2">
                {match?.homeTeam.logo ? (
                  <img
                    src={match.homeTeam.logo}
                    alt=""
                    className="w-10 h-10 object-contain"
                  />
                ) : (
                  <span className="text-white font-black text-sm">
                    {match?.homeTeam.shortName}
                  </span>
                )}
              </div>
              <p className="text-white font-semibold text-sm">
                {match?.homeTeam.name}
              </p>
              {homeScores.map((s, i) => (
                <p key={i} className="text-[#00ff88] font-black text-xl mt-1">
                  {s.r}/{s.w}
                  <span className="text-white/30 text-xs font-normal ml-1">
                    ({s.o})
                  </span>
                </p>
              ))}
            </div>

            <div className="text-white/20 text-xl font-bold flex-shrink-0">
              VS
            </div>

            {/* Away */}
            <div className="flex-1 text-center">
              <div className="w-16 h-16 rounded-full bg-white/10 border-2 border-white/20 flex items-center justify-center mx-auto mb-2">
                {match?.awayTeam.logo ? (
                  <img
                    src={match.awayTeam.logo}
                    alt=""
                    className="w-10 h-10 object-contain"
                  />
                ) : (
                  <span className="text-white font-black text-sm">
                    {match?.awayTeam.shortName}
                  </span>
                )}
              </div>
              <p className="text-white font-semibold text-sm">
                {match?.awayTeam.name}
              </p>
              {awayScores.map((s, i) => (
                <p key={i} className="text-[#00ff88] font-black text-xl mt-1">
                  {s.r}/{s.w}
                  <span className="text-white/30 text-xs font-normal ml-1">
                    ({s.o})
                  </span>
                </p>
              ))}
            </div>
          </div>

          {/* Status text */}
          {match?.status === 'UPCOMING' && (
            <p className="text-center text-white/30 text-xs mt-4">
              🕒{' '}
              {new Date(match.scheduledAt).toLocaleString([], {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          )}
        </motion.div>

        {/* ── Live current over ── */}
        {isLive && <LiveCurrentOver balls={currentOver} />}

        {/* ── Create team CTA ── */}
        {match?.status !== 'COMPLETED' && (
          <Link href={`/create-team/${id}`}>
            <motion.button
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2 }}
              className="w-full py-3.5 rounded-xl bg-[#00ff88] text-black font-bold text-sm hover:bg-[#00ff88]/90 transition-all shadow-[0_0_25px_#00ff8825] hover:scale-[1.01] active:scale-[0.99]"
            >
              🏏 Create Your Dream XI
            </motion.button>
          </Link>
        )}

        {/* ── Scorecard ── */}
        <div>
          <h3 className="text-white/40 text-xs font-semibold uppercase tracking-wider mb-3 px-1">
            Scorecard
          </h3>

          {scLoading ? (
            <SkeletonScorecard />
          ) : innings.length > 0 ? (
            <div className="space-y-4">
              {innings.map((inning, i) => (
                <InningCard key={i} inning={inning} index={i} />
              ))}
            </div>
          ) : (
            <div className="text-center py-16 text-white/30 bg-white/5 border border-white/10 rounded-2xl">
              <p className="text-4xl mb-3">🏏</p>
              <p className="text-sm">
                {match?.status === 'UPCOMING'
                  ? "Match hasn't started yet"
                  : 'Scorecard loading...'}
              </p>
              {match?.status === 'UPCOMING' && (
                <p className="text-xs mt-1 text-white/20">
                  Check back at match time
                </p>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}