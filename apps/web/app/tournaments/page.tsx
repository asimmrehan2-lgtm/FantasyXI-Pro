'use client';
import { useEffect, useState, Suspense } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';

function TournamentsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, token } = useAuthStore();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', maxPlayers: 10, entryCoins: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const matchId = searchParams.get('matchId');
  const teamId = searchParams.get('teamId');

  useEffect(() => {
    if (!user) router.push('/login');
    if (matchId && teamId) setShowCreate(true);
  }, [user, matchId, teamId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!matchId) return;
    setLoading(true);
    setError('');

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/tournaments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, matchId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      // Join the tournament with our team
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/tournaments/join/${data.inviteCode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fantasyTeamId: teamId }),
      });

      router.push(`/tournaments/${data.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0d14]">
      <nav className="border-b border-white/10 px-6 py-4 flex items-center justify-between sticky top-0 z-40 bg-[#0a0d14]/80 backdrop-blur-sm">
        <Link href="/dashboard">
          <h1 className="text-xl font-black text-white">Fantasy<span className="text-[#00ff88]">XI</span> Pro</h1>
        </Link>
        <span className="text-white/50 text-sm">{user?.username}</span>
      </nav>

      <main className="max-w-2xl mx-auto px-4 py-8">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h2 className="text-3xl font-black text-white">Tournaments</h2>
            <p className="text-white/40 mt-1">Compete with friends</p>
          </div>
          {matchId && teamId && (
            <button
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 rounded-xl bg-[#00ff88] text-black font-bold text-sm"
            >
              + Create
            </button>
          )}
        </div>

        {showCreate && matchId && teamId && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white/5 border border-[#00ff88]/20 rounded-2xl p-6 mb-6"
          >
            <h3 className="text-white font-bold mb-4">ðŸ† Create a Private Tournament</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="text-white/50 text-sm block mb-1">Tournament Name</label>
                <input
                  value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  required
                  placeholder="Friends League 2024"
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 focus:outline-none focus:border-[#00ff88]/50"
                />
              </div>
              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="text-white/50 text-sm block mb-1">Max Players</label>
                  <input
                    type="number"
                    min={2} max={100}
                    value={form.maxPlayers}
                    onChange={e => setForm(f => ({ ...f, maxPlayers: +e.target.value }))}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#00ff88]/50"
                  />
                </div>
                <div className="flex-1">
                  <label className="text-white/50 text-sm block mb-1">Entry Coins</label>
                  <input
                    type="number"
                    min={0} max={500}
                    value={form.entryCoins}
                    onChange={e => setForm(f => ({ ...f, entryCoins: +e.target.value }))}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#00ff88]/50"
                  />
                </div>
              </div>
              {error && <p className="text-red-400 text-sm">{error}</p>}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#00ff88] text-black font-bold disabled:opacity-40 hover:bg-[#00ff88]/90 transition-all"
              >
                {loading ? 'Creating...' : 'Create & Join Tournament'}
              </button>
            </form>
          </motion.div>
        )}

        <div className="text-center py-20 text-white/30">
          <p className="text-4xl mb-3">ðŸ†</p>
          <p className="text-sm">No tournaments yet.</p>
          <p className="text-xs mt-1">Build a team and create one!</p>
          <Link href="/matches">
            <button className="mt-4 px-5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/60 text-sm hover:border-white/20 transition-all">
              Browse Matches â†’
            </button>
          </Link>
        </div>
      </main>
    </div>
  );
}

export default function TournamentsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <TournamentsPageContent />
    </Suspense>
  );
}
