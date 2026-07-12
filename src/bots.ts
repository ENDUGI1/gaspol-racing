import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Car, CarPreset, Surface } from './car';
import type { TrackData } from './track';
import type { InputState } from './input';

export interface BotSkill { topSpeed: number; cornerCaution: number; lookahead: number }

/** Bot AI: pakai fisika Car yang sama, dikendalikan P-controller mengikuti racing line tengah */
export class Bot {
  car: Car;
  laps = 0;
  finished = false;
  private track: TrackData;
  private skill: BotSkill;
  private lastProgress = 0;
  private stuckTime = 0;
  private N: number;

  constructor(
    world: RAPIER.World,
    scene: THREE.Scene,
    track: TrackData,
    preset: CarPreset,
    skill: BotSkill,
    gridSlot: number
  ) {
    this.track = track;
    this.skill = skill;
    this.N = track.samples.length;
    const slot = track.gridSlot(gridSlot);
    this.car = new Car(world, scene, track, preset, slot);
    this.lastProgress = track.progressOf(this.car.group.position);
  }

  /** Progress total (lap + fraksi) untuk hitung posisi balapan */
  totalProgress(): number {
    return this.laps + this.lastProgress;
  }

  /**
   * @param rubberBand pengali kecepatan target dari rubber-banding
   *   (>1 kalau ketinggalan dari pemain, <1 kalau terlalu jauh di depan)
   */
  computeInput(rubberBand: number): InputState {
    const p = this.car.group.position;
    const i = this.track.nearestIndex(p);
    // Lookahead dinamis: makin kencang, makin jauh melihat ke depan (lebih halus)
    const look = this.skill.lookahead + Math.floor(Math.max(0, this.car.forwardSpeed()) * 0.4);
    const ahead = this.track.samples[(i + look) % this.N];
    const des = new THREE.Vector3(ahead.x - p.x, 0, ahead.z - p.z);
    const f = this.car.forwardDir();
    const cross = f.z * des.x - f.x * des.z;
    const dot = f.x * des.x + f.z * des.z;
    const err = Math.atan2(cross, dot);

    // Rem menjelang tikungan tajam; lihat 2 titik ke depan biar antisipatif
    const curvNear = Math.abs(this.track.curvatureAt((i + look) % this.N));
    const curvFar = Math.abs(this.track.curvatureAt((i + look * 2) % this.N));
    const curvAhead = Math.max(curvNear, curvFar * 0.7);
    const targetSpeed = this.skill.topSpeed * rubberBand * (1 - Math.min(0.62, curvAhead * this.skill.cornerCaution));
    const speed = this.car.forwardSpeed();

    return {
      steer: THREE.MathUtils.clamp(err * 2.4, -1, 1),
      throttle: speed < targetSpeed ? 1 : 0,
      brake: speed > targetSpeed + 3.5 ? 0.8 : 0,
      handbrake: false,
      nitro: false,
      lookBack: false,
    };
  }

  /** Dipanggil tiap tick fisika. playerProgress = progress total pemain (untuk rubber-banding) */
  update(dt: number, surface: Surface, racing: boolean, playerProgress: number) {
    // Rubber-banding: jaga balapan tetap seru — bot ketinggalan ngebut,
    // bot kejauhan di depan sedikit ngendur
    const gap = playerProgress - this.totalProgress(); // >0 = bot di belakang pemain
    const rubberBand = THREE.MathUtils.clamp(1 + gap * 2.0, 0.9, 1.5);

    // Saat countdown: rem tangan (BUKAN rem biasa — rem saat diam = mundur!)
    const input = racing
      ? this.computeInput(rubberBand)
      : { steer: 0, throttle: 0, brake: 0, handbrake: true, nitro: false, lookBack: false };
    this.car.update(dt, input, surface);

    // Hitung lap
    const prog = this.track.progressOf(this.car.group.position);
    if (this.lastProgress > 0.9 && prog < 0.1) this.laps++;
    else if (this.lastProgress < 0.1 && prog > 0.9) this.laps = Math.max(0, this.laps - 1);
    this.lastProgress = prog;

    // Anti-nyangkut: kalau diam kelamaan (atau kebalik), reset ke lintasan
    if (racing && Math.abs(this.car.forwardSpeed()) < 1) {
      this.stuckTime += dt;
      if (this.stuckTime > 2.5) {
        this.car.reset();
        this.stuckTime = 0;
      }
    } else {
      this.stuckTime = 0;
    }
  }
}

// Kecepatan puncak bot 24-29 m/s (~86-105 km/h) — menantang untuk pemain manusia
export const BOT_SKILLS: BotSkill[] = [
  { topSpeed: 24, cornerCaution: 1.7, lookahead: 12 },   // Rio: hati-hati
  { topSpeed: 26.5, cornerCaution: 1.45, lookahead: 13 }, // Sena: seimbang
  { topSpeed: 29.5, cornerCaution: 1.2, lookahead: 14 },  // Dika: agresif
];
