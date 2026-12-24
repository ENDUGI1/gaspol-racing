import { progress, saveProgress } from './progress';
import { t } from '../core/i18n';

// ---------- Achievements ----------
export const ACHIEVEMENTS: { id: string; icon: string }[] = [
  { id: 'first_lap', icon: '🏁' },
  { id: 'gold_medal', icon: '🥇' },
  { id: 'race_win', icon: '🏆' },
  { id: 'drift_3s', icon: '💨' },
  { id: 'dist_100km', icon: '🛣️' },
  { id: 'speed_120', icon: '⚡' },
  { id: 'all_tracks', icon: '🗺️' },
  { id: 'nitro_10', icon: '🔥' },
  { id: 'rain_win', icon: '🌧️' },
  { id: 'champion', icon: '👑' },
];

let achievementListener: ((text: string) => void) | null = null;
export function onAchievement(fn: (text: string) => void) { achievementListener = fn; }
export function unlockAchievement(id: string) {
  if (progress.achievements.includes(id)) return;
  progress.achievements.push(id);
  saveProgress();
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  achievementListener?.(`${a?.icon ?? '🏅'} ${t('ach_' + id)}`);
}
