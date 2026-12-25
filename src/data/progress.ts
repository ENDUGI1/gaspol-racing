import { loadJson, saveJson } from '../core/storage';
import type { Season } from './championship';
import type { RivalState } from './rivalry';

// ---------- Statistik ----------
export interface Stats {
  distanceM: number;
  laps: number;
  playMs: number;
  topSpeedKmh: number;
  nitroUses: number;
  racesWon: number;
  racesFinished: number;
  /** Gelar juara umum kejuaraan. */
  titles: number;
  /** Rekor pertemuan per lawan ('bot0'..): berapa kali pemain finis di depan / di belakangnya. */
  duels: Record<string, { won: number; lost: number }>;
  winsHard: number; // menang di kesulitan Sulit (untuk karir Legend)
}

const STATS_KEY = 'gaspol-stats';
export const stats: Stats = {
  distanceM: 0, laps: 0, playMs: 0, topSpeedKmh: 0, nitroUses: 0, racesWon: 0,
  racesFinished: 0, winsHard: 0, titles: 0, duels: {},
  ...loadJson(STATS_KEY),
};
/** @param order id pembalap menurut urutan finis */
export function recordDuels(order: string[]): void {
  const mine = order.indexOf('you');
  order.forEach((id, place) => {
    if (id === 'you') return;
    const duel = (stats.duels[id] ??= { won: 0, lost: 0 });
    if (mine < place) duel.won++;
    else duel.lost++;
  });
  markStatsDirty();
}

let statsDirty = false;
export function markStatsDirty() { statsDirty = true; }
export function flushStats() { if (statsDirty) { saveJson(STATS_KEY, stats); statsDirty = false; } }
setInterval(flushStats, 5000);

// ---------- Progres (best lap, medali, ghost, mobil terpilih) ----------
export interface GhostData { interval: number; frames: number[] } // [x,y,z,qx,qy,qz,qw] per frame
export interface TrackProgress {
  bestMs?: number;
  /** Rekor dari era fisika mobil sebelumnya; disimpan sebagai kenangan, tidak dilombakan lagi. */
  oldBestMs?: number;
  /** Waktu tercepat tiap sektor (ms). */
  bestSectors?: number[];
  medal?: 'gold' | 'silver' | 'bronze';
  ghost?: GhostData;
  played?: boolean;
  bestDrift?: number;
  bestRush?: number;
  /** Denda terbesar (Rp) di mode kabur dari patroli. */
  bestFine?: number;
}
export interface Progress {
  car: string;
  /** Warna cat per id mobil. */
  paints: Record<string, number>;
  tracks: Record<string, TrackProgress>;
  /** Musim kejuaraan yang sedang / terakhir dijalani. */
  season: Season | null;
  /** Ingatan tiap lawan tentang pemain ('bot0'..). */
  rivals: Record<string, RivalState>;
  achievements: string[];
  dailyDone: string; // tanggal 'YYYY-MM-DD' terakhir daily challenge selesai
  tutorialDone: boolean;
  /** Era fisika mobil tempat rekor waktu dibuat. */
  era?: number;
}

/** Naikkan setiap kali fisika mobil berubah sampai waktu lap lama tidak sebanding lagi. */
const HANDLING_ERA = 3;

const PROGRESS_KEY = 'gaspol-progress';
export const progress: Progress = {
  car: 'merah', paints: {}, tracks: {}, season: null, rivals: {}, achievements: [], dailyDone: '', tutorialDone: false,
  ...loadJson(PROGRESS_KEY),
};
if (progress.era !== HANDLING_ERA) {
  for (const track of Object.values(progress.tracks)) retireTimes(track);
  progress.era = HANDLING_ERA;
}

/** Medali & skor tetap; waktu, sektor, dan ghost dari fisika atau bentuk lintasan lama dipensiunkan. */
function retireTimes(track: TrackProgress): void {
  if (track.bestMs) track.oldBestMs = track.bestMs;
  delete track.bestMs;
  delete track.bestSectors;
  delete track.ghost;
}

export function saveProgress() { saveJson(PROGRESS_KEY, progress); }
export function trackProgress(trackId: string): TrackProgress {
  if (!progress.tracks[trackId]) progress.tracks[trackId] = {};
  return progress.tracks[trackId];
}
