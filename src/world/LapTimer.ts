import * as THREE from 'three';
import type { TrackData } from './TrackData';

// Lap dihitung dari kemajuan (progress 0..1) sepanjang lintasan.
// Harus melewati 3 checkpoint (25%, 50%, 75%) lalu melintasi finish (wrap 0.9+ -> 0.1-).
export class LapTimer {
  private checkpoints = [0.25, 0.5, 0.75];
  private passed = [false, false, false];
  private lapStart: number | null = null;
  private lastProgress = 0;
  private wrongTime = 0;

  current = 0;
  last: number | null = null;
  best: number | null = null;
  lapCount = 0;
  wrongWay = false;
  /** Dipanggil saat lap sah selesai (ms) */
  onLapComplete: ((ms: number) => void) | null = null;
  /** Dipanggil saat lap baru dimulai */
  onLapStart: ((now: number) => void) | null = null;

  constructor(private track: TrackData) {}

  /** Posisi terakhir di lintasan, 0..1. */
  get fraction(): number { return this.lastProgress; }

  get started(): boolean {
    return this.lapStart !== null;
  }

  /**
   * Posisi balapan = lap sah + fraksi lintasan. Sebelum melintasi garis start
   * pertama kali (grid ada di belakang garis) dihitung lap −1. Rumus yang sama
   * dipakai pemain dan bot supaya urutan posisi selalu adil.
   */
  raceProgress(pos: THREE.Vector3): number {
    const fraction = this.track.progressOf(pos);
    if (!this.started) return this.lapCount + fraction - (fraction > 0.5 ? 1 : 0);
    return this.lapCount + fraction + this.pendingLap(fraction);
  }

  /** Mobil bisa sudah melewati garis sebelum `update` mencatatnya; tanpa ini ia terbaca mundur satu putaran. */
  private pendingLap(fraction: number): number {
    const step = fraction - this.lastProgress;
    if (step < -0.5) return this.passed.every(Boolean) ? 1 : 0;
    return step > 0.5 ? -1 : 0;
  }

  update(pos: THREE.Vector3, now: number, speed: number, dt: number) {
    if (this.lapStart !== null) this.current = now - this.lapStart;

    if (this.track.distToCenter(pos) > this.track.halfWidth + 6) return;

    const t = this.track.progressOf(pos);

    // Deteksi salah arah: progress terus menurun saat mobil bergerak
    let d = t - this.lastProgress;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    if (d < -0.0004 && speed > 5) this.wrongTime += dt;
    else if (d > 0.0004) this.wrongTime = 0;
    this.wrongWay = this.wrongTime > 1.2;

    this.checkpoints.forEach((cp, i) => {
      if (Math.abs(t - cp) < 0.02) this.passed[i] = true;
    });

    const crossed = this.lastProgress > 0.9 && t < 0.1;
    // Dicatat sebelum memberi kabar: pendengarnya boleh langsung bertanya posisi balapan
    this.lastProgress = t;
    if (crossed) this.crossLine(now);
  }

  private crossLine(now: number): void {
    const valid = this.lapStart !== null && this.passed.every(Boolean);
    const ms = now - (this.lapStart ?? now);
    this.lapStart = now;
    this.passed = [false, false, false];
    if (valid) {
      this.last = ms;
      this.best = this.best === null ? ms : Math.min(this.best, ms);
      this.lapCount++;
      this.onLapComplete?.(ms);
    }
    this.onLapStart?.(now);
  }
}
