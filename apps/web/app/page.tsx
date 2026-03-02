'use client';
import { motion } from 'framer-motion';
import Link from 'next/link';

export default function LandingPage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden">
      {/* Animated background */}
      <div className="absolute inset-0 bg-linear-to-br from-[#0a0d14] via-[#0d1117] to-[#0a0d14]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#00ff8815_0%,transparent_70%)]" />

      {/* Grid pattern */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: `linear-gradient(#00ff88 1px, transparent 1px), linear-gradient(90deg, #00ff88 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative z-10 text-center px-4 max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 text-[#00ff88] text-sm font-medium mb-8"
        >
          <span className="w-2 h-2 rounded-full bg-[#00ff88] animate-pulse" />
          Free to play — No real money
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-6xl md:text-7xl font-black mb-6 leading-tight"
        >
          <span className="text-white">Fantasy Cricket</span>
          <br />
          <span className="bg-linear-to-r from-[#00ff88] to-[#00d4ff] bg-clip-text text-transparent">
            Reimagined
          </span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
          className="text-white/50 text-xl mb-12 max-w-2xl mx-auto"
        >
          Build your dream XI, compete with friends in private tournaments,
          and watch your leaderboard rank change ball-by-ball. Real-time. Free. Forever.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="flex flex-col sm:flex-row gap-4 justify-center"
        >
          <Link href="/register">
            <button className="px-8 py-4 rounded-xl bg-[#00ff88] text-black font-bold text-lg hover:bg-[#00ff88]/90 transition-all hover:scale-105 active:scale-95 shadow-[0_0_30px_#00ff8840]">
              Start Playing Free
            </button>
          </Link>
          <Link href="/matches">
            <button className="px-8 py-4 rounded-xl border border-white/20 text-white font-bold text-lg hover:border-white/40 hover:bg-white/5 transition-all">
              Live Matches →
            </button>
          </Link>
        </motion.div>

        {/* Stats */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="flex justify-center gap-12 mt-20"
        >
          {[
            { value: '100%', label: 'Free to play' },
            { value: 'Live', label: 'Ball-by-ball updates' },
            { value: '∞', label: 'Private tournaments' },
          ].map(stat => (
            <div key={stat.label} className="text-center">
              <p className="text-3xl font-black text-[#00ff88]">{stat.value}</p>
              <p className="text-white/40 text-sm mt-1">{stat.label}</p>
            </div>
          ))}
        </motion.div>
      </div>
    </main>
  );
}