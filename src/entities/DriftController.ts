import * as THREE from 'three';
import { CAR_TUNING } from './carTuning';

const D = CAR_TUNING.drift;
const BLEND_IN = 7;     // per detik
const BLEND_OUT = 3.5;
const YAW_GAIN = 8;     // seberapa kuat bodi dikejar ke sudut drift
const MAX_SLIP = 1.25;  // rad; lebih dari ini mobil dianggap melintir

export interface DriftInput {
  /** -1 kanan .. 1 kiri. */
  steer: number;
  throttle: number;
  handbrake: boolean;
  /** Kecepatan horizontal (m/s). */
  speed: number;
  /** Sudut moncong terhadap arah gerak (rad, + = moncong ke kiri). */
  slipAngle: number;
  /** Roda menapak dan mobil bergerak maju. */
  planted: boolean;
  grip: number;
}

export interface DriftForces {
  /** Laju belok arah gerak (rad/s). */
  turnRate: number;
  /** Laju putar bodi yang dituju (rad/s). */
  yawRate: number;
  /** Perlambatan (m/s²). */
  drag: number;
}

/**
 * Drift arcade: rem tangan + setir memulainya, setir mengatur sudut & belokan,
 * lepas setir meluruskan, tahan setir berlawanan berpindah arah.
 * Setelah dimulai, rem tangan boleh dilepas; gas + setir yang mempertahankannya.
 */
export class DriftController {
  /** 1 = kiri, -1 = kanan, 0 = tidak drift. */
  direction = 0;
  /** Lama drift berjalan (detik). */
  time = 0;
  /** 0 = cengkeraman ban penuh, 1 = sepenuhnya dikendalikan drift. */
  blend = 0;
  private angle = 0;
  private counterTime = 0;
  private lastDuration = 0;

  constructor(private readonly looseness: number) {}

  get active(): boolean { return this.direction !== 0; }

  /** Lama drift yang baru saja selesai dengan mulus (sekali baca), 0 = tidak ada. */
  consumeFinished(): number {
    const duration = this.lastDuration;
    this.lastDuration = 0;
    return duration;
  }

  cancel(): void {
    this.direction = 0;
    this.time = 0;
    this.angle = 0;
    this.counterTime = 0;
  }

  update(dt: number, i: DriftInput): DriftForces {
    if (!this.active) this.tryStart(i);
    else if (!i.planted || i.speed < D.exitSpeed || Math.abs(i.slipAngle) > MAX_SLIP) this.cancel();
    else this.hold(dt, i);

    const goal = this.active ? 1 : 0;
    const rate = goal ? BLEND_IN : BLEND_OUT;
    this.blend = THREE.MathUtils.clamp(this.blend + (goal ? 1 : -1) * rate * dt, 0, 1);
    return this.forces(i);
  }

  private tryStart(i: DriftInput): void {
    if (!i.handbrake || !i.planted || i.speed < D.minSpeed || Math.abs(i.steer) < 0.25) return;
    this.direction = Math.sign(i.steer);
    this.angle = Math.max(0, i.slipAngle * this.direction);
    this.time = 0;
    this.counterTime = 0;
  }

  private hold(dt: number, i: DriftInput): void {
    this.time += dt;
    const into = i.steer * this.direction;
    this.counterTime = into < -0.4 ? this.counterTime + dt : 0;

    let target = 0;
    if (into > 0.12 || (i.handbrake && into > -0.12)) target = D.baseAngle + D.steerAngle * Math.max(0, into);
    if (i.throttle < 0.1) target *= 0.7;
    target *= this.looseness;
    const step = (target > this.angle ? D.turnIn : D.straighten) * dt;
    this.angle = THREE.MathUtils.clamp(target, this.angle - step, this.angle + step);

    if (this.angle > 0.06 || this.time < 0.2) return;
    if (into < -0.4) {
      if (!i.handbrake && this.counterTime < D.flickTime) return;
      this.direction *= -1; // ayunan ke arah sebaliknya tanpa kehilangan drift
      this.counterTime = 0;
    } else if (target === 0) {
      this.lastDuration = this.time;
      this.cancel();
    }
  }

  private forces(i: DriftInput): DriftForces {
    const speed = Math.max(i.speed, 4);
    const into = i.steer * this.direction;
    const lateral = (D.baseTurn * Math.min(1, this.angle / D.baseAngle) + D.steerTurn * into) * i.grip * this.direction;
    const turnRate = THREE.MathUtils.clamp(lateral / speed, -D.maxYawRate, D.maxYawRate);
    return {
      turnRate,
      yawRate: turnRate + (this.angle * this.direction - i.slipAngle) * YAW_GAIN,
      drag: this.active ? D.drag + D.angleDrag * this.angle + (i.handbrake ? D.handbrakeDrag : 0) : 0,
    };
  }
}
