import { progress, saveProgress } from './progress';
import { t } from '../core/i18n';
import type { IconName } from '../ui/icons';

// ---------- Achievements ----------
export const ACHIEVEMENTS: { id: string; icon: IconName }[] = [
  { id: 'first_lap', icon: 'flag' },
  { id: 'gold_medal', icon: 'medal' },
  { id: 'race_win', icon: 'trophy' },
  { id: 'drift_3s', icon: 'drift' },
  { id: 'dist_100km', icon: 'road' },
  { id: 'speed_120', icon: 'bolt' },
  { id: 'all_tracks', icon: 'map' },
  { id: 'nitro_10', icon: 'nitro' },
  { id: 'rain_win', icon: 'rain' },
  { id: 'champion', icon: 'crown' },
  { id: 'airborne', icon: 'mountain' },
  { id: 'escape', icon: 'siren' },
  { id: 'takedown', icon: 'wrench' },
];

let achievementListener: ((text: string, icon: IconName) => void) | null = null;
export function onAchievement(fn: (text: string, icon: IconName) => void) { achievementListener = fn; }
export function unlockAchievement(id: string) {
  if (progress.achievements.includes(id)) return;
  progress.achievements.push(id);
  saveProgress();
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  achievementListener?.(t('ach_' + id), a?.icon ?? 'medal');
}
