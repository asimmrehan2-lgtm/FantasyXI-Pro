'use client';
import { useEffect } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/useAuthStore';

export default function DashboardPage() {
  const router = useRouter();
  const { user, logout } = useAuthStore();

  useEffect(() => {
    if (!user) router.push('/login');
  }, [user, router]);

  if (!user) return null;

  const stats = [
    { label: 'Virtual Coins', value: user.virtualCoins.toLocaleString(), icon: '🪙' },
    { label: 'Level', value: user.level, icon: '⚡' },
    { label: 'XP', value: user.xp, icon: '🏆' },
  ];

  const quickActions = [
    { label: 'Browse Matches', href: '/matches', icon: '🏏', desc: 'Pick a live or upcoming match' },
    { label: 'My Tournaments', href: '/tournaments', icon: '🏆', desc: 'Your active contests' },
    { label: 'Achievements', href: '/achievements', icon: '🎖️', desc: 'Badges and rewards' },
    { label: 'Profile', href: '/profile', icon: '👤', desc: 'Edit your profile' },
  ];

  return (
    <div className="min-h-screen bg-[#0a0d14]">
      {/* Navbar */}
      <nav className="border-b border-white/10 px-6 py-4 flex items-center justify-between sticky top-0 z-40 bg-[#0a0d14]/80 backdrop-blur-sm">
        <Link href="/dashboard">
          <h1 className="text-xl font-black text-white">
            Fantasy<span className="text-[#00ff88]">XI</span> Pro
          </h1>
        </Link>
        <div className="flex items-center gap-4">
          <span className="text-white/50 text-sm hidden sm:block">👋 {user.username}</span>
          <button
            onClick={() => { logout(); router.push('/'); }}
            className="px-3 py-1.5 rounded-lg border border-white/10 text-white/50 text-xs hover:border-white/20 transition-all"
          >
            Sign out
          </button>
        </div>
      </nav>

      <main className="max-w-3xl mx-auto px-4 py-8">
        {/* Welcome */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8"
        >
          <h2 className="text-3xl font-black text-white">
            Welcome back, <span className="text-[#00ff88]">{user.username}</span> 🏏
          </h2>
          <p className="text-white/40 mt-1">Ready to build your Dream XI?</p>
        </motion.div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          {stats.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08 }}
              className="bg-white/5 border border-white/10 rounded-2xl p-4 text-center"
            >
              <p className="text-2xl mb-1">{stat.icon}</p>
              <p className="text-[#00ff88] font-black text-xl">{stat.value}</p>
              <p className="text-white/40 text-xs mt-0.5">{stat.label}</p>
            </motion.div>
          ))}
        </div>

        {/* Quick actions */}
        <h3 className="text-white/60 text-sm font-semibold uppercase tracking-wider mb-4">Quick Actions</h3>
        <div className="grid grid-cols-2 gap-4">
          {quickActions.map((action, i) => (
            <motion.div
              key={action.label}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 + i * 0.08 }}
            >
              <Link href={action.href}>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-5 hover:border-[#00ff88]/30 hover:bg-white/8 transition-all cursor-pointer group">
                  <p className="text-3xl mb-3">{action.icon}</p>
                  <p className="text-white font-semibold text-sm group-hover:text-[#00ff88] transition-colors">
                    {action.label}
                  </p>
                  <p className="text-white/40 text-xs mt-1">{action.desc}</p>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>

        {/* CTA Banner */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="mt-8 bg-gradient-to-r from-[#00ff88]/10 to-[#00d4ff]/10 border border-[#00ff88]/20 rounded-2xl p-6 flex items-center justify-between"
        >
          <div>
            <p className="text-white font-bold">Matches are live now! 🔴</p>
            <p className="text-white/40 text-sm mt-0.5">Create your team before toss</p>
          </div>
          <Link href="/matches">
            <button className="px-5 py-2.5 rounded-xl bg-[#00ff88] text-black font-bold text-sm hover:bg-[#00ff88]/90 transition-all shadow-[0_0_20px_#00ff8830]">
              Play Now →
            </button>
          </Link>
        </motion.div>
      </main>
    </div>
  );
}