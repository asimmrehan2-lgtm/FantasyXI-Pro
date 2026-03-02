import { create } from 'zustand';

export interface SelectedPlayer {
  matchPlayerId: string;
  playerId: string;
  name: string;
  photo?: string;
  role: string;
  credits: number;
  teamId: string;
  teamShortName: string;
  isCaptain: boolean;
  isViceCaptain: boolean;
}

interface TeamStore {
  selectedPlayers: SelectedPlayer[];
  addPlayer: (player: SelectedPlayer) => void;
  removePlayer: (matchPlayerId: string) => void;
  setCaptain: (matchPlayerId: string) => void;
  setViceCaptain: (matchPlayerId: string) => void;
  totalCredits: () => number;
  reset: () => void;
  isValid: () => { valid: boolean; errors: string[] };
}

export const useTeamStore = create<TeamStore>((set, get) => ({
  selectedPlayers: [],

  addPlayer: (player) => {
    const { selectedPlayers } = get();
    if (selectedPlayers.length >= 11) return;
    if (selectedPlayers.find(p => p.matchPlayerId === player.matchPlayerId)) return;
    set({ selectedPlayers: [...selectedPlayers, player] });
  },

  removePlayer: (matchPlayerId) => {
    set(s => ({
      selectedPlayers: s.selectedPlayers.filter(p => p.matchPlayerId !== matchPlayerId),
    }));
  },

  setCaptain: (matchPlayerId) => {
    set(s => ({
      selectedPlayers: s.selectedPlayers.map(p => ({
        ...p,
        isCaptain: p.matchPlayerId === matchPlayerId,
        isViceCaptain: p.matchPlayerId === matchPlayerId ? false : p.isViceCaptain,
      })),
    }));
  },

  setViceCaptain: (matchPlayerId) => {
    set(s => ({
      selectedPlayers: s.selectedPlayers.map(p => ({
        ...p,
        isViceCaptain: p.matchPlayerId === matchPlayerId,
        isCaptain: p.matchPlayerId === matchPlayerId ? false : p.isCaptain,
      })),
    }));
  },

  totalCredits: () => get().selectedPlayers.reduce((sum, p) => sum + p.credits, 0),

  reset: () => set({ selectedPlayers: [] }),

  isValid: () => {
    const { selectedPlayers, totalCredits } = get();
    const errors: string[] = [];

    if (selectedPlayers.length !== 11) errors.push('Select exactly 11 players');
    if (totalCredits() > 100) errors.push('Total credits exceed 100');

    const roles = selectedPlayers.map(p => p.role);
    const wks = roles.filter(r => r === 'WICKETKEEPER').length;
    const bats = roles.filter(r => r === 'BATSMAN').length;
    const ars = roles.filter(r => r === 'ALL_ROUNDER').length;
    const bwls = roles.filter(r => r === 'BOWLER').length;

    if (wks < 1) errors.push('Need at least 1 wicketkeeper');
    if (bats < 3) errors.push('Need at least 3 batsmen');
    if (ars < 1) errors.push('Need at least 1 all-rounder');
    if (bwls < 3) errors.push('Need at least 3 bowlers');

    const teamCounts = selectedPlayers.reduce<Record<string, number>>((acc, p) => {
      acc[p.teamId] = (acc[p.teamId] || 0) + 1;
      return acc;
    }, {});
    if (Object.values(teamCounts).some(c => c > 7)) {
      errors.push('Max 7 players from one team');
    }

    const hasCaptain = selectedPlayers.some(p => p.isCaptain);
    const hasVC = selectedPlayers.some(p => p.isViceCaptain);
    if (!hasCaptain) errors.push('Select a captain');
    if (!hasVC) errors.push('Select a vice captain');

    return { valid: errors.length === 0, errors };
  },
}));