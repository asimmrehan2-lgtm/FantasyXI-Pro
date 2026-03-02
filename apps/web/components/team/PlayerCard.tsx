'use client';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { useTeamStore, SelectedPlayer } from '@/store/useTeamStore';
import { cn } from '@/lib/utils';

const ROLE_COLORS = {
  WICKETKEEPER: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  BATSMAN: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  ALL_ROUNDER: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  BOWLER: 'bg-red-500/20 text-red-400 border-red-500/30',
};

const ROLE_SHORT = {
  WICKETKEEPER: 'WK',
  BATSMAN: 'BAT',
  ALL_ROUNDER: 'AR',
  BOWLER: 'BWL',
};

interface PlayerCardProps {
  player: SelectedPlayer;
  selectionPct: number;
  fantasyPoints?: number;
}

export function PlayerCard({ player, selectionPct, fantasyPoints }: PlayerCardProps) {
  const { selectedPlayers, addPlayer, removePlayer, setCaptain, setViceCaptain } = useTeamStore();
  const isSelected = selectedPlayers.some(p => p.matchPlayerId === player.matchPlayerId);
  const selectedPlayer = selectedPlayers.find(p => p.matchPlayerId === player.matchPlayerId);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'relative rounded-xl border p-3 cursor-pointer transition-all duration-200',
        'bg-white/5 hover:bg-white/10',
        isSelected ? 'border-[#00ff88]/60 bg-[#00ff88]/5' : 'border-white/10',
        'backdrop-blur-sm'
      )}
      onClick={() => (isSelected ? removePlayer(player.matchPlayerId) : addPlayer(player))}
    >
      {isSelected && (
        <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#00ff88] flex items-center justify-center">
          <span className="text-black text-xs font-bold">OK</span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <div className="relative">
          <div className="w-12 h-12 rounded-full bg-white/10 overflow-hidden border border-white/20">
            {player.photo ? (
              <Image src={player.photo} alt={player.name} width={48} height={48} className="w-full h-full object-cover" unoptimized />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-lg font-bold text-white/40">
                {player.name[0]}
              </div>
            )}
          </div>

          {selectedPlayer?.isCaptain && (
            <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-yellow-500 flex items-center justify-center">
              <span className="text-black text-[10px] font-black">C</span>
            </div>
          )}
          {selectedPlayer?.isViceCaptain && (
            <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-orange-400 flex items-center justify-center">
              <span className="text-black text-[10px] font-black">VC</span>
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="font-semibold text-white text-sm truncate">{player.name}</p>
          <p className="text-white/50 text-xs">{player.teamShortName}</p>
          <div className="flex items-center gap-2 mt-1">
            <Badge className={cn('text-[10px] px-1.5 py-0 border', ROLE_COLORS[player.role as keyof typeof ROLE_COLORS])}>
              {ROLE_SHORT[player.role as keyof typeof ROLE_SHORT]}
            </Badge>
            <span className="text-white/40 text-[11px]">{selectionPct.toFixed(0)}% selected</span>
          </div>
        </div>

        <div className="text-right">
          <p className="text-[#00ff88] font-bold text-sm">{player.credits}</p>
          {fantasyPoints !== undefined && <p className="text-white/50 text-xs">{fantasyPoints.toFixed(1)} pts</p>}
        </div>
      </div>

      {isSelected && (
        <div className="flex gap-1.5 mt-2 pt-2 border-t border-white/10">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setCaptain(player.matchPlayerId);
            }}
            className={cn(
              'flex-1 py-1 rounded-lg text-xs font-bold transition-colors',
              selectedPlayer?.isCaptain ? 'bg-yellow-500 text-black' : 'bg-white/10 text-white/60 hover:bg-white/20'
            )}
          >
            C
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setViceCaptain(player.matchPlayerId);
            }}
            className={cn(
              'flex-1 py-1 rounded-lg text-xs font-bold transition-colors',
              selectedPlayer?.isViceCaptain ? 'bg-orange-400 text-black' : 'bg-white/10 text-white/60 hover:bg-white/20'
            )}
          >
            VC
          </button>
        </div>
      )}
    </motion.div>
  );
}
