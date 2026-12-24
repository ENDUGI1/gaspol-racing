import { loadJson, saveJson } from '../core/storage';

// ---------- Statistik ----------
export interface Stats {
  distanceM: number;
  laps: number;
  playMs: number;
  topSpeedKmh: number;
  nitroUses: number;
  racesWon: number;
  racesFinished: number;
  winsHard: number; // menang di kesulitan Sulit (untuk karir Legend)
}

const STATS_KEY = 'gaspol-stats';
export const stats: Stats = {
  distanceM: 0, laps: 0, playMs: 0, topSpeedKmh: 0, nitroUses: 0, racesWon: 0,
  racesFinished: 0, winsHard: 0,
  ...loadJson(STATS_KEY),
};
let statsDirty = false;
export function markStatsDirty() { statsDirty = true; }
export function flushStats() { if (statsDirty) { saveJson(STATS_KEY, stats); statsDirty = false; } }
setInterval(flushStats, 5000);

// ---------- Progres (best lap, medali, ghost, mobil terpilih) ----------
export interface GhostData { interval: number; frames: number[] } // [x,y,z,qx,qy,qz,qw] per frame
export interface TrackProgress {
  bestMs?: number;
  medal?: 'gold' | 'silver' | 'bronze';
  ghost?: GhostData;
  played?: boolean;
  bestDrift?: number;
  bestRush?: number;
}
export interface Progress {
  car: string;
  /** Warna cat per id mobil. */
  paints: Record<string, number>;
  tracks: Record<string, TrackProgress>;
  achievements: string[];
  dailyDone: string; // tanggal 'YYYY-MM-DD' terakhir daily challenge selesai
  tutorialDone: boolean;
}

const PROGRESS_KEY = 'gaspol-progress';
export const progress: Progress = {
  car: 'merah', paints: {}, tracks: {}, achievements: [], dailyDone: '', tutorialDone: false,
  ...loadJson(PROGRESS_KEY),
};
export function saveProgress() { saveJson(PROGRESS_KEY, progress); }
export function trackProgress(trackId: string): TrackProgress {
  if (!progress.tracks[trackId]) progress.tracks[trackId] = {};
  return progress.tracks[trackId];
}
