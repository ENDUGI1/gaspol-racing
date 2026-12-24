import * as THREE from 'three';
import type { GhostData } from '../data/progress';
import type { TrackData } from '../world/TrackData';
import { carBody } from './body';
import type { Car } from './Car';
import { CAR_FLOOR_Y } from './carTuning';

const SAMPLE_MS = 100;
/** Posisi terendah wajar badan mobil di atas jalan (suspensi tertekan). */
const RIDE_HEIGHT = 0.68;

/** Merekam jejak lap untuk ghost */
export class GhostRecorder {
  private frames: number[] = [];
  private lastSample = 0;
  recording = false;

  start(now: number) {
    this.frames = [];
    this.lastSample = now - SAMPLE_MS;
    this.recording = true;
  }

  sample(car: Car, now: number) {
    if (!this.recording || now - this.lastSample < SAMPLE_MS) return;
    this.lastSample = now;
    const p = car.group.position;
    const q = car.group.quaternion;
    this.frames.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w);
  }

  stop(): GhostData {
    this.recording = false;
    return { interval: SAMPLE_MS, frames: this.frames };
  }
}

/** Memutar ulang ghost lap terbaik sebagai mobil transparan */
export class GhostPlayer {
  group = new THREE.Group();
  private data: GhostData;
  private frameCount: number;

  constructor(scene: THREE.Scene, data: GhostData, private readonly track: TrackData) {
    this.data = data;
    this.frameCount = Math.floor(data.frames.length / 7);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x58c4ff, emissive: 0x1a6fb0, transparent: true, opacity: 0.35, depthWrite: false,
    });
    for (const [role, geometry] of carBody('garuda').parts) {
      if (role !== 'paint' && role !== 'glass') continue;
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.position.y = CAR_FLOOR_Y;
      this.group.add(mesh);
    }
    this.group.visible = false;
    scene.add(this.group);
  }

  /** lapElapsedMs = waktu berjalan lap saat ini */
  update(lapElapsedMs: number) {
    if (this.frameCount < 2) return;
    const total = (this.frameCount - 1) * this.data.interval;
    const t = Math.min(lapElapsedMs, total);
    const fi = t / this.data.interval;
    const i0 = Math.min(Math.floor(fi), this.frameCount - 2);
    const alpha = fi - i0;
    const f = this.data.frames;
    const a = i0 * 7;
    const b = (i0 + 1) * 7;
    this.group.visible = true;
    const x = THREE.MathUtils.lerp(f[a], f[b], alpha);
    const z = THREE.MathUtils.lerp(f[a + 2], f[b + 2], alpha);
    // Ghost yang direkam saat sirkuit masih datar akan tenggelam di bukit: angkat ke permukaan jalan
    const surface = this.track.roadHeightAt(x, z) + RIDE_HEIGHT;
    this.group.position.set(x, Math.max(THREE.MathUtils.lerp(f[a + 1], f[b + 1], alpha), surface), z);
    const qa = new THREE.Quaternion(f[a + 3], f[a + 4], f[a + 5], f[a + 6]);
    const qb = new THREE.Quaternion(f[b + 3], f[b + 4], f[b + 5], f[b + 6]);
    this.group.quaternion.slerpQuaternions(qa, qb, alpha);
  }

  hide() { this.group.visible = false; }
  dispose(scene: THREE.Scene) { scene.remove(this.group); }
}
