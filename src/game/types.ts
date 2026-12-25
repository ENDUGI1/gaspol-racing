import type { GhostData } from '../data/progress';
import type { RivalNews } from '../data/rivalry';
import type { TrackDef } from '../world/tracks';
import type { WeatherPlan } from '../world/weather';
import type { FineLine } from './modes/FineBook';

export type RaceMode = 'trial' | 'race' | 'drift' | 'rush' | 'chase';
export type Difficulty = 'easy' | 'med' | 'hard';

/** Start diam di grid, atau bergulir: barisan sudah melaju saat lampu padam. */
export type StartStyle = 'grid' | 'rolling';

export interface RaceOpts { laps: number; difficulty: Difficulty; quali: boolean; weather?: WeatherPlan; start?: StartStyle }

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
  /** Balapan ini satu seri dari musim kejuaraan yang sedang berjalan. */
  championship?: boolean;
}

export interface Standing {
  /** 'you' atau 'bot0'..'bot2'. */
  id: string;
  name: string;
  you: boolean;
  /** Pemenang: `ms` = waktu total. Lainnya: selisih ke pemenang; `laps` > 0 kalau tertinggal lap penuh. */
  gap: { ms: number; laps: number };
}

/** Isi surat tilang di akhir kejar-kejaran. */
export interface Ticket {
  escaped: boolean;
  level: number;
  seconds: number;
  lines: FineLine[];
  total: number;
  best: number;
}

export interface ResultData {
  mode: RaceMode;
  trackId: string;
  lapTimes: number[];
  newRecord: boolean;
  medal: 'gold' | 'silver' | 'bronze' | null;
  standings?: Standing[];
  playerWon?: boolean;
  /** Lawan yang membawa sesuatu dari balapan ini ke balapan berikutnya. */
  rivalNews?: RivalNews[];
  championship?: boolean;
  driftScore?: number;
  driftGrade?: string;
  driftBest?: number;
  rushGates?: number;
  rushBest?: number;
  ticket?: Ticket;
}
