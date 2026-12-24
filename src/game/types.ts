import type { GhostData } from '../data/progress';
import type { TrackDef } from '../world/tracks';

export type RaceMode = 'trial' | 'race' | 'drift' | 'rush';
export type Difficulty = 'easy' | 'med' | 'hard';

export interface RaceOpts { laps: number; difficulty: Difficulty; quali: boolean }

export const DEFAULT_RACE_OPTS: RaceOpts = { laps: 3, difficulty: 'med', quali: false };

/** Semua yang dibutuhkan untuk memulai satu sesi balapan. */
export interface RaceRequest {
  trackId: string;
  carId: string;
  mode: RaceMode;
  opts?: RaceOpts;
  /** Ghost lawan dari leaderboard global (time trial). */
  ghost?: { data: GhostData; name: string };
  /** Sirkuit buatan dari track editor / link. */
  customDef?: TrackDef;
  /** Posisi start hasil kualifikasi (0 = pole). */
  gridSlot?: number;
}

export interface Standing {
  name: string;
  you: boolean;
  /** Pemenang: `ms` = waktu total. Lainnya: selisih ke pemenang; `laps` > 0 kalau tertinggal lap penuh. */
  gap: { ms: number; laps: number };
}

export interface ResultData {
  mode: RaceMode;
  trackId: string;
  lapTimes: number[];
  newRecord: boolean;
  medal: 'gold' | 'silver' | 'bronze' | null;
  standings?: Standing[];
  playerWon?: boolean;
  driftScore?: number;
  driftGrade?: string;
  driftBest?: number;
  rushGates?: number;
  rushBest?: number;
}
