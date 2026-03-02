import { useAuthStore } from '@/store/useAuthStore';

const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

async function request<T>(
  path: string,
  options: RequestInit = {},
  withAuth = false
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (withAuth) {
    const token = useAuthStore.getState().token;
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data as T;
}

// ── Matches ───────────────────────────────────────────────────────────────────

export interface ApiMatch {
  id: string;
  externalId: string;
  homeTeam: { id: string; name: string; shortName: string; logo?: string };
  awayTeam: { id: string; name: string; shortName: string; logo?: string };
  format: 'T20' | 'ODI' | 'TEST';
  status: 'UPCOMING' | 'LIVE' | 'COMPLETED' | 'ABANDONED';
  venue: string;
  scheduledAt: string;
  scoreData?: Record<string, unknown>;
}

export interface ApiMatchPlayer {
  id: string; // matchPlayerId
  playerId: string;
  fantasyPoints: number;
  batting?: Record<string, unknown>;
  bowling?: Record<string, unknown>;
  player: {
    id: string;
    name: string;
    photo?: string;
    credits: number;
    role: string;
    selectionPct: number;
    team: { id: string; shortName: string; name: string };
  };
}

export const api = {
  matches: {
    live: () => request<ApiMatch[]>('/api/matches/live'),
    byId: (id: string) => request<ApiMatch>(`/api/matches/${id}`),
    squad: (id: string) => request<ApiMatchPlayer[]>(`/api/matches/${id}/squad`, {}, true),
  },
  teams: {
    create: (body: unknown) => request('/api/teams', { method: 'POST', body: JSON.stringify(body) }, true),
    myTeams: (matchId: string) => request(`/api/teams/my/${matchId}`, {}, true),
  },
  tournaments: {
    create: (body: unknown) => request('/api/tournaments', { method: 'POST', body: JSON.stringify(body) }, true),
    join: (inviteCode: string, body: unknown) =>
      request(`/api/tournaments/join/${inviteCode}`, { method: 'POST', body: JSON.stringify(body) }, true),
    leaderboard: (id: string) => request<LeaderboardResponse>(`/api/leaderboard/tournament/${id}`, {}, true),
  },
};

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  avatar?: string;
  totalPoints: number;
  captainName?: string;
  teamName?: string;
}

export interface LeaderboardResponse {
  tournament: {
    id: string;
    name: string;
    status: string;
    inviteCode: string;
    maxPlayers: number;
    entryCount: number;
    match: ApiMatch;
  };
  leaderboard: LeaderboardEntry[];
}