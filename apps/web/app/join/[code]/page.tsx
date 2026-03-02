'use client';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/store/useAuthStore';
import { api } from '@/lib/api';

export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  const { user, token } = useAuthStore();
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'loading' | 'needTeam' | 'error' | 'success'>('idle');
  const [error, setError] = useState('');
  const [teams, setTeams] = useState<Array<{id:string;name:string;matchId:string}>>([]);

  useEffect(() => {
    if (!user) return; // handled below
    setStatus('loading');
    // Check if user has teams for this tournament's match
    // For simplicity, direct to tournament page if already member
    checkAndJoin();
  }, [user, code]);

  async function checkAndJoin() {
    setStatus('loading');
    try {
      // Try to get tournament info
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/tournaments/invite/${code}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      // Check if user has a team for this match
      const myTeams = await api.teams.myTeams(data.matchId) as Array<{id:string;name:string;matchId:string}>;
      if (myTeams.length === 0) {
        // Redirect to create team first
        router.push(`/create-team/${data.matchId}?joinCode=${code}`);
      } else {
        setTeams(myTeams);
        setStatus('needTeam');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid invite link');
      setStatus('error');
    }
  }

  async function joinWithTeam(teamId: string) {
    setStatus('loading');
    try {
      const data = await api.tournaments.join(code, { fantasyTeamId: teamId }) as {tournamentId:string};
      router.push(`/tournaments/${data.tournamentId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to join');
      setStatus('error');
    }
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center px-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center max-w-sm w-full">
          <p className="text-4xl mb-4">🏆</p>
          <h2 className="text-white font-black text-2xl mb-2">You're invited!</h2>
          <p className="text-white/40 text-sm mb-6">Sign in or create a free account to join this tournament</p>
          <div className="flex gap-3">
            <Link href={`/login?redirect=/join/${code}`} className="flex-1">
              <button className="w-full py-3 rounded-xl border border-white/10 text-white font-semibold text-sm hover:border-white/20 transition-all">Sign In</button>
            </Link>
            <Link href={`/register?redirect=/join/${code}`} className="flex-1">
              <button className="w-full py-3 rounded-xl bg-[#00ff88] text-black font-bold text-sm">Join Free</button>
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0d14] flex items-center justify-center px-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center max-w-sm w-full">
        {status === 'loading' && (
          <div>
            <div className="w-12 h-12 border-2 border-[#00ff88]/30 border-t-[#00ff88] rounded-full animate-spin mx-auto mb-4" />
            <p className="text-white/40">Joining tournament...</p>
          </div>
        )}

        {status === 'needTeam' && (
          <div>
            <p className="text-4xl mb-4">🏏</p>
            <h2 className="text-white font-black text-xl mb-2">Pick your team</h2>
            <p className="text-white/40 text-sm mb-5">Which team do you want to use?</p>
            <div className="space-y-2">
              {teams.map(t => (
                <button
                  key={t.id}
                  onClick={() => joinWithTeam(t.id)}
                  className="w-full py-3 px-4 rounded-xl bg-white/5 border border-white/10 text-white text-sm font-semibold hover:border-[#00ff88]/30 hover:bg-[#00ff88]/5 transition-all text-left"
                >
                  🏏 {t.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {status === 'error' && (
          <div>
            <p className="text-4xl mb-4">❌</p>
            <p className="text-red-400 font-semibold mb-2">{error}</p>
            <Link href="/matches">
              <button className="px-5 py-2.5 rounded-xl bg-white/10 text-white text-sm hover:bg-white/15 transition-all">
                Browse Matches
              </button>
            </Link>
          </div>
        )}
      </motion.div>
    </div>
  );
}