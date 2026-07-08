import * as THREE from 'three';
import { TrackData, ROAD_HALF_WIDTH } from './track';

// Lap dihitung dari kemajuan (progress 0..1) sepanjang lintasan.
// Harus melewati 3 checkpoint (25%, 50%, 75%) lalu melintasi finish (progress membungkus 0.9+ -> 0.1-).
export class LapTimer {
  private checkpoints = [0.25, 0.5, 0.75];
  private passed = [false, false, false];
  private lapStart: number | null = null;
  private lastProgress = 0;

  current = 0;
  last: number | null = null;
  best: number | null = null;
  lapCount = 0;

  constructor(private track: TrackData) {}

  get started(): boolean {
    return this.lapStart !== null;
  }

  update(pos: THREE.Vector3, now: number) {
    if (this.lapStart !== null) this.current = now - this.lapStart;

    // Terlalu jauh dari lintasan (mis. di luar dinding) -> abaikan
    if (this.track.distToCenter(pos) > ROAD_HALF_WIDTH + 6) return;

    const t = this.track.progressOf(pos);

    this.checkpoints.forEach((cp, i) => {
      if (Math.abs(t - cp) < 0.02) this.passed[i] = true;
    });

    // Melintasi garis finish searah lintasan
    if (this.lastProgress > 0.9 && t < 0.1) {
      if (this.lapStart !== null && this.passed.every(Boolean)) {
        this.last = now - this.lapStart;
        this.best = this.best === null ? this.last : Math.min(this.best, this.last);
        this.lapCount++;
      }
      this.lapStart = now; // mulai lap baru (atau lap pertama)
      this.passed = [false, false, false];
    }
    this.lastProgress = t;
  }
}

export function formatTime(ms: number | null): string {
  if (ms === null) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor(ms % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(t).padStart(3, '0')}`;
}
