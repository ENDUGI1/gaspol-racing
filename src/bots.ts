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

  computeInput(): InputState {
    const p = this.car.group.position;
    const i = this.track.nearestIndex(p);
    const ahead = this.track.samples[(i + this.skill.lookahead) % this.N];
    const des = new THREE.Vector3(ahead.x - p.x, 0, ahead.z - p.z);
    const f = this.car.forwardDir();
    const cross = f.z * des.x - f.x * des.z;
    const dot = f.x * des.x + f.z * des.z;
    const err = Math.atan2(cross, dot);

    // Rem menjelang tikungan tajam
    const curvAhead = Math.abs(this.track.curvatureAt((i + this.skill.lookahead * 2) % this.N));
    const targetSpeed = this.skill.topSpeed * (1 - Math.min(0.6, curvAhead * this.skill.cornerCaution));
    const speed = this.car.forwardSpeed();

    return {
      steer: THREE.MathUtils.clamp(err * 2.2, -1, 1),
      throttle: speed < targetSpeed ? 1 : 0,
      brake: speed > targetSpeed + 4 ? 0.7 : 0,
      handbrake: false,
      nitro: false,
      lookBack: false,
    };
  }

  /** Dipanggil tiap tick fisika */
  update(dt: number, surface: Surface, racing: boolean) {
    const input = racing ? this.computeInput() : { steer: 0, throttle: 0, brake: 1, handbrake: false, nitro: false, lookBack: false };
    this.car.update(dt, input, surface);

    // Hitung lap
    const prog = this.track.progressOf(this.car.group.position);
    if (this.lastProgress > 0.9 && prog < 0.1) this.laps++;
    else if (this.lastProgress < 0.1 && prog > 0.9) this.laps = Math.max(0, this.laps - 1);
    this.lastProgress = prog;

    // Anti-nyangkut: kalau diam kelamaan, reset ke lintasan
    if (racing && Math.abs(this.car.forwardSpeed()) < 1) {
      this.stuckTime += dt;
      if (this.stuckTime > 3) {
        this.car.reset();
        this.stuckTime = 0;
      }
    } else {
      this.stuckTime = 0;
    }
  }
}

export const BOT_SKILLS: BotSkill[] = [
  { topSpeed: 15, cornerCaution: 2.4, lookahead: 10 }, // santai
  { topSpeed: 17.5, cornerCaution: 2.0, lookahead: 12 }, // sedang
  { topSpeed: 20, cornerCaution: 1.6, lookahead: 14 }, // agresif
];
