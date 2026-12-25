import { BOT_NAMES } from '../core/constants';
import { t } from '../core/i18n';
import type { Difficulty, StartStyle } from '../game/types';
import type { WeatherPlan } from '../world/weather';
import { progress, saveProgress, stats, markStatsDirty } from './progress';
import { unlockAchievement } from './achievements';
import { settings } from './settings';

export interface Round { trackId: string; weather: WeatherPlan; start?: StartStyle }

export const CALENDAR: readonly Round[] = [
  { trackId: 'gp', weather: 'dry' },
  { trackId: 'pantai', weather: 'dynamic', start: 'rolling' },
  { trackId: 'gunung', weather: 'rain' },
  { trackId: 'gp-r', weather: 'dynamic', start: 'rolling' },
  { trackId: 'malam', weather: 'rain' },
];
export const ROUND_LAPS = 2;
const POINTS = [10, 6, 4, 2];
const DRIVERS = ['you', ...BOT_NAMES.map((_, i) => `bot${i}`)];

/** Musim yang sedang berjalan; tersimpan supaya bisa dilanjutkan kapan saja. */
export interface Season {
  difficulty: Difficulty;
  /** Urutan finis tiap seri yang sudah selesai (id pembalap, juara dulu). */
  results: string[][];
}

export interface SeasonRow { id: string; name: string; you: boolean; points: number; gained: number }

export function driverName(id: string): string {
  return id === 'you' ? settings.playerName || t('you') : BOT_NAMES[Number(id.slice(3))];
}

export function startSeason(difficulty: Difficulty): void {
  progress.season = { difficulty, results: [] };
  saveProgress();
}

/** Seri berikutnya; undefined = musim sudah selesai. */
export function nextRound(season: Season): Round | undefined {
  return CALENDAR[season.results.length];
}

/** Klasemen poin. Nilai sama? Yang finis lebih depan di seri terakhir unggul. */
export function seasonTable(season: Season): SeasonRow[] {
  const last = season.results[season.results.length - 1] ?? DRIVERS;
  const pointsIn = (order: string[], id: string) => POINTS[order.indexOf(id)] ?? 0;
  return DRIVERS.map((id) => ({
    id,
    name: driverName(id),
    you: id === 'you',
    points: season.results.reduce((sum, order) => sum + pointsIn(order, id), 0),
    gained: season.results.length ? pointsIn(last, id) : 0,
  })).sort((a, b) => b.points - a.points || last.indexOf(a.id) - last.indexOf(b.id));
}

/** Grid terbalik: pemimpin klasemen start paling belakang, seri pertama pemain juga dari belakang. */
export function playerGridSlot(season: Season): number {
  if (season.results.length === 0) return DRIVERS.length - 1;
  return DRIVERS.length - 1 - seasonTable(season).findIndex((r) => r.you);
}

export function recordRound(order: string[]): void {
  const season = progress.season;
  if (!season || !nextRound(season)) return;
  season.results.push(order);
  saveProgress();
  if (nextRound(season) || !seasonTable(season)[0].you) return;
  stats.titles++;
  markStatsDirty();
  unlockAchievement('champion');
}
