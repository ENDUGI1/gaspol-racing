import * as THREE from 'three';
import { TRACK_SAMPLES as N, type TrackData } from '../../world/TrackData';
import { leftAt, pointBeside } from '../../world/edge';
import type { MomentKind } from './Highlights';

type Shot = 'trackside' | 'low' | 'side' | 'front' | 'quarter' | 'heli';

/** Urutan gambar per jenis momen: [mulai sekian detik dari puncak, gambar]. */
const PLANS: Record<MomentKind, [number, Shot][]> = {
  overtake: [[-Infinity, 'quarter'], [-0.7, 'side'], [0.7, 'front']],
  lead: [[-Infinity, 'heli'], [-0.9, 'side'], [0.7, 'front']],
  jump: [[-Infinity, 'quarter'], [-0.75, 'low']],
  drift: [[-Infinity, 'trackside'], [0, 'quarter']],
  crash: [[-Infinity, 'heli'], [-0.6, 'trackside']],
  finish: [[-Infinity, 'heli'], [-1, 'trackside']],
  escaped: [[-Infinity, 'quarter'], [-0.6, 'front']],
  caught: [[-Infinity, 'heli'], [-0.8, 'side']],
  time_up: [[-Infinity, 'quarter'], [-0.6, 'trackside']],
  photo_finish: [[-Infinity, 'side'], [-0.8, 'low']],
};
const WIDEST_FOV = 88;
const VERGE_M = 1.5; // celah antara jalan dan dinding: selalu bebas halangan

export interface Subject {
  position: THREE.Vector3;
  forward: THREE.Vector3;
}

/** Kamera sinematik untuk satu klip: berpindah gambar di sekitar puncak kejadiannya. */
export class ReplayCamera {
  private shot: Shot | null = null;
  private plan: [number, Shot][] = [];
  private side: 1 | -1 = 1;
  private readonly anchor = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private cut = true;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly track: TrackData) {}

  /** @param peak posisi pemain di puncak kejadian; kamera pinggir jalan dipasang di sana */
  begin(kind: MomentKind, peak: THREE.Vector3): void {
    this.plan = PLANS[kind];
    this.shot = null;
    const at = this.track.nearestIndex(peak);
    // Dari luar tikungan mobil terlihat menghadap kamera, dan dinding dalam tidak menghalangi
    this.side = this.track.curvatureAt(at) > 0 ? -1 : 1;
    const ahead = Math.round((7 / this.track.lapLength) * N);
    this.anchor.copy(pointBeside(this.track, (at + ahead) % N, this.side * (this.track.halfWidth + VERGE_M)));
  }

  /** @param fromPeak detik rekaman dari puncak kejadian (- = belum) */
  update(dt: number, fromPeak: number, hero: Subject, rival: Subject | null): void {
    const shot = this.plan.filter(([from]) => fromPeak >= from).pop()![1];
    if (shot !== this.shot) {
      this.shot = shot;
      this.cut = true;
    }
    const target = hero.position.clone().addScaledVector(hero.forward, 0.6);
    // Berdua di layar: bidik titik di antara keduanya, condong ke pemain
    if (rival && shot !== 'quarter' && rival.position.distanceTo(hero.position) < 12) target.lerp(rival.position, 0.35);
    target.y += 0.15;
    this.aim.lerp(target, this.cut ? 1 : 1 - Math.exp(-10 * dt));

    const { pos, fov: landscape, follow } = this.framing(shot, hero);
    const fov = this.fitWidth(landscape);
    this.camera.position.lerp(pos, this.cut ? 1 : 1 - Math.exp(-follow * dt));
    this.camera.lookAt(this.aim);
    this.camera.fov = this.cut ? fov : THREE.MathUtils.lerp(this.camera.fov, fov, 1 - Math.exp(-6 * dt));
    this.camera.updateProjectionMatrix();
    this.cut = false;
  }

  private framing(shot: Shot, { position, forward }: Subject): { pos: THREE.Vector3; fov: number; follow: number } {
    switch (shot) {
      case 'trackside':
        return { pos: this.anchor.clone().setY(this.anchor.y + 2.2), fov: this.telephoto(position, 4.2), follow: 100 };
      case 'low':
        return { pos: this.anchor.clone().setY(this.anchor.y + 0.55), fov: this.telephoto(position, 5), follow: 100 };
      case 'side':
        return { pos: this.beside(position, this.side * 5.5).addScaledVector(forward, 2.2).setY(position.y + 0.25), fov: 52, follow: 14 };
      case 'front':
        return { pos: position.clone().addScaledVector(forward, 6.6).setY(position.y + 0.35), fov: 46, follow: 14 };
      case 'quarter':
        return { pos: this.beside(position, this.side * 2.4).addScaledVector(forward, -5).setY(position.y + 0.75), fov: 55, follow: 12 };
      case 'heli':
        return { pos: this.beside(position, this.side * 6).addScaledVector(forward, -12).setY(position.y + 9), fov: 42, follow: 5 };
    }
  }

  /** Layar tegak: lebarkan lensa supaya mobil tetap utuh dari kiri ke kanan. */
  private fitWidth(fov: number): number {
    const widen = Math.max(1, 1.15 / this.camera.aspect);
    const wide = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * widen);
    return Math.min(WIDEST_FOV, THREE.MathUtils.radToDeg(wide));
  }

  /** Lensa tele: makin jauh makin sempit, supaya ukuran mobil di layar kurang lebih tetap. */
  private telephoto(subject: THREE.Vector3, height: number): number {
    const fov = 2 * Math.atan(height / this.anchor.distanceTo(subject));
    return THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(fov), 14, 62);
  }

  /** Titik di samping mobil yang tidak menembus dinding pembatas. */
  private beside(position: THREE.Vector3, lateral: number): THREE.Vector3 {
    const at = this.track.nearestIndex(position);
    const left = leftAt(this.track, at);
    const offset = position.clone().sub(this.track.samples[at]).setY(0).dot(left);
    const limit = this.track.halfWidth + VERGE_M;
    return position.clone().addScaledVector(left, THREE.MathUtils.clamp(offset + lateral, -limit, limit) - offset);
  }
}
