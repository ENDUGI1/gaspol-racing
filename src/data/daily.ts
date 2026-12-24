import { TRACKS } from '../world/tracks';
import { trackDataOf } from '../world/TrackData';
import { medalTargets } from './medals';
import type { TrackDef } from '../world/tracks';

// ---------- Daily challenge ----------
export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** PRNG deterministik dari tanggal — daily challenge sama untuk semua orang di hari yang sama */
export function dailySeed(): number {
  let h = 0;
  for (const c of todayStr()) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

/** Daily challenge: sirkuit + target waktu deterministik dari tanggal */
export function getDailyChallenge(seed: number): { def: TrackDef; targetMs: number } {
  const def = TRACKS[seed % TRACKS.length];
  const targets = medalTargets(trackDataOf(def));
  return { def, targetMs: Math.round(targets.silver * 1.05) };
}

