import type { GhostData } from '../data/progress';

// Leaderboard global via Supabase REST (anon key memang publik, aman dengan RLS).
// Kalau URL kosong, fitur global otomatis nonaktif (fallback lokal saja).
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://nkswhcadhfkmsvwgjkuv.supabase.co';
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5rc3doY2FkaGZrbXN2d2dqa3V2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzEzOTYxMTAsImV4cCI6MjA4Njk3MjExMH0.6jWJI2epNUYWpT79uoCMnPwa3g1qyL0z1tBgVsZc5Wo';
const TABLE = 'gaspol_laptimes';
/** Papan dimulai lagi saat fisika atau bentuk lintasan berubah (terakhir v1.1, lintasan berbukit); waktu sebelumnya tetap di database, hanya tidak ditampilkan. */
const SEASON_START = '2026-12-24T18:45:00Z';

export interface LapEntry { name: string; ms: number }
export interface GhostEntry extends LapEntry { ghost: GhostData | null }

export function leaderboardAvailable(): boolean {
  return SUPABASE_URL.length > 0 && SUPABASE_ANON.length > 0;
}

function headers(): Record<string, string> {
  return {
    apikey: SUPABASE_ANON,
    Authorization: `Bearer ${SUPABASE_ANON}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchTop(trackId: string, limit = 50): Promise<LapEntry[]> {
  if (!leaderboardAvailable()) return [];
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?track_id=eq.${encodeURIComponent(trackId)}&created_at=gte.${SEASON_START}` +
    `&select=name,ms&order=ms.asc&limit=${limit}`;
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`leaderboard: ${res.status}`);
  return (await res.json()) as LapEntry[];
}

/** Ambil pemegang rekor #1 beserta rekaman ghost-nya (kalau ada) */
export async function fetchTopGhost(trackId: string): Promise<GhostEntry | null> {
  if (!leaderboardAvailable()) return null;
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?track_id=eq.${encodeURIComponent(trackId)}&created_at=gte.${SEASON_START}` +
    `&select=name,ms,ghost&ghost=not.is.null&order=ms.asc&limit=1`;
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`ghost: ${res.status}`);
  const rows = (await res.json()) as GhostEntry[];
  return rows[0] ?? null;
}

export async function submitTime(trackId: string, name: string, ms: number, ghost?: GhostData): Promise<void> {
  if (!leaderboardAvailable()) return;
  // Bulatkan frame ghost 2 desimal biar payload kecil
  const slimGhost = ghost
    ? { interval: ghost.interval, frames: ghost.frames.map((v) => Math.round(v * 100) / 100) }
    : undefined;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({
      track_id: trackId,
      name: name.slice(0, 20),
      ms: Math.round(ms),
      ghost: slimGhost ?? null,
    }),
  });
  if (!res.ok) throw new Error(`submit: ${res.status}`);
}
