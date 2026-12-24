import * as THREE from 'three';
import type { Car } from '../entities/Car';
import { TRACK_SAMPLES as N, type TrackData } from '../world/TrackData';
import { leftAt, pointBeside } from '../world/edge';

type ShotKind = 'trackside' | 'dolly' | 'heli' | 'front' | 'orbit';

/** Urutan sengaja diselang-seling: gambar statis di antara gambar yang ikut bergerak. */
const RUNDOWN: ShotKind[] = ['trackside', 'dolly', 'trackside', 'heli', 'trackside', 'front'];
const SHOT_SECONDS: Record<ShotKind, number> = { trackside: 7, dolly: 4.5, heli: 5.5, front: 3.8, orbit: Infinity };
const PASSED_SAMPLES = 16;

/** Sutradara siaran TV: berganti kamera pinggir trek, dolly, helikopter, dan moncong mobil. */
export class TvDirector {
  private index = 0;
  private kind: ShotKind = 'trackside';
  private left = 0;
  private side: 1 | -1 = 1;
  private anchor = 0;
  private readonly anchorPos = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private cut = true;
  /** Mobil berhenti di tengah kejadian: kamera mengitarinya, tidak berganti gambar. */
  private circling = false;
  private angle = 0;

  constructor(private camera: THREE.PerspectiveCamera) {}

  /** Mulai siaran baru: potong langsung ke gambar pertama. */
  reset(circling = false): void {
    this.circling = circling;
    this.angle = Math.random() * Math.PI * 2;
    this.left = 0;
    this.index = Math.floor(Math.random() * RUNDOWN.length);
  }

  update(dt: number, car: Car, track: TrackData): void {
    const at = track.nearestIndex(car.group.position);
    this.left -= dt;
    this.angle += dt * 0.22;
    const passed = this.kind === 'trackside' && ((at - this.anchor + N * 1.5) % N) - N / 2 > PASSED_SAMPLES;
    if (this.left <= 0 || passed) this.nextShot(at, car, track);

    const pos = car.group.position;
    const fwd = car.forwardDir().setY(0).normalize();
    const target = pos.clone().addScaledVector(fwd, 0.8);
    target.y += 0.15;
    this.aim.lerp(target, this.cut ? 1 : 1 - Math.exp(-9 * dt));

    const desired = this.framing(car, track, at, fwd);
    this.camera.position.lerp(desired.pos, this.cut ? 1 : 1 - Math.exp(-desired.follow * dt));
    this.camera.lookAt(this.aim);
    this.setFov(desired.fov, dt);
    this.cut = false;
  }

  private nextShot(at: number, car: Car, track: TrackData): void {
    this.kind = this.circling ? 'orbit' : RUNDOWN[this.index++ % RUNDOWN.length];
    this.left = SHOT_SECONDS[this.kind];
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.cut = true;
    if (this.kind !== 'trackside') return;
    // Pasang kamera ~2 detik di depan mobil, di celah antara jalan dan dinding (selalu bebas halangan)
    const spacing = track.lapLength / N;
    this.anchor = (at + Math.round(Math.max(18, (car.speedKmh() / 3.6) * 2 / spacing))) % N;
    this.anchorPos.copy(pointBeside(track, this.anchor, this.side * (track.halfWidth + 1.5)));
    this.anchorPos.y += 0.7 + Math.random() * 2.6;
  }

  private framing(car: Car, track: TrackData, at: number, fwd: THREE.Vector3): { pos: THREE.Vector3; fov: number; follow: number } {
    const pos = car.group.position;
    switch (this.kind) {
      case 'trackside': {
        // Lensa tele: makin jauh makin sempit, ukuran mobil di layar kurang lebih tetap
        const dist = this.anchorPos.distanceTo(pos);
        const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(3.6 / dist)), 13, 58);
        return { pos: this.anchorPos, fov, follow: 100 };
      }
      case 'dolly': {
        const center = track.samples[at];
        const left = leftAt(track, at);
        const offset = (pos.x - center.x) * left.x + (pos.z - center.z) * left.z;
        const limit = track.halfWidth + 1.6;
        const lateral = THREE.MathUtils.clamp(offset + this.side * 5, -limit, limit) - offset;
        return { pos: pos.clone().addScaledVector(left, lateral).addScaledVector(fwd, 3).setY(pos.y + 0.17), fov: 48, follow: 12 };
      }
      case 'heli':
        return { pos: pos.clone().addScaledVector(fwd, -13).add(new THREE.Vector3(this.side * 7, 11, 0)), fov: 40, follow: 2.6 };
      case 'orbit':
        return { pos: pos.clone().add(new THREE.Vector3(Math.sin(this.angle) * 9.5, 5.2, Math.cos(this.angle) * 9.5)), fov: 50, follow: 20 };
      case 'front':
        return { pos: pos.clone().addScaledVector(fwd, 6.4).setY(pos.y + 0.27), fov: 44, follow: 14 };
    }
  }

  private setFov(fov: number, dt: number): void {
    const next = this.cut ? fov : this.camera.fov + (fov - this.camera.fov) * (1 - Math.exp(-7 * dt));
    if (Math.abs(next - this.camera.fov) < 0.01) return;
    this.camera.fov = next;
    this.camera.updateProjectionMatrix();
  }
}
