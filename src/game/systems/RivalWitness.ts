import * as THREE from 'three';
import type { Encounter } from '../../data/rivalry';
import type { Car } from '../../entities/Car';
import type { RaceSession } from '../RaceSession';

const SHOVE = 1.5;            // m/s yang didapat lawan dalam satu frame; mesinnya sendiri tidak sanggup
const BUMP_RANGE_M = 5.5;
const SAME_BUMP_S = 1.5;       // gesekan beruntun dihitung satu tabrakan
const IN_FRONT = 0.35;         // kosinus: lawan jelas di depan hidung pemain, jadi pemain yang menabrak

/** Mencatat perlakuan pemain ke tiap lawan selama satu balapan. */
export class RivalWitness {
  private readonly bumps: number[];
  private readonly deafFor: number[];
  private readonly velocities: THREE.Vector3[];
  private aheadLate: boolean[] = [];

  constructor(private readonly session: RaceSession) {
    this.bumps = session.bots.map(() => 0);
    this.deafFor = session.bots.map(() => 0);
    this.velocities = session.bots.map(({ car }) => velocityOf(car));
  }

  update(dt: number): void {
    const { car, bots } = this.session;
    const forward = car.forwardDir();
    bots.forEach((bot, i) => {
      this.deafFor[i] = Math.max(0, this.deafFor[i] - dt);
      const velocity = velocityOf(bot.car);
      const gained = velocity.clone().sub(this.velocities[i]);
      this.velocities[i] = velocity;
      if (this.deafFor[i] > 0) return;
      const to = bot.car.group.position.clone().sub(car.group.position);
      if (to.length() > BUMP_RANGE_M || to.normalize().dot(forward) < IN_FRONT || gained.dot(to) < SHOVE) return;
      this.bumps[i]++;
      this.deafFor[i] = SAME_BUMP_S;
    });
  }

  /** Pemain memasuki lap terakhir: siapa yang masih di depannya? */
  lastLap(): void {
    const mine = this.session.playerProgress();
    this.aheadLate = this.session.bots.map((b) => b.totalProgress() > mine);
  }

  /** @param order id pembalap menurut urutan finis */
  encounters(order: readonly string[]): Encounter[] {
    const mine = order.indexOf('you');
    return this.session.bots.map((_, i) => {
      const playerAhead = mine < order.indexOf(`bot${i}`);
      return { playerAhead, stolen: playerAhead && this.aheadLate[i] === true, bumps: this.bumps[i] };
    });
  }
}

function velocityOf(car: Car): THREE.Vector3 {
  const { x, y, z } = car.body.linvel();
  return new THREE.Vector3(x, y, z);
}
