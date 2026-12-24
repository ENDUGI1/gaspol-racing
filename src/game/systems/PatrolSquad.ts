import * as THREE from 'three';
import type { Patrol, PursuitOrders } from '../../entities/Patrol';
import type { RaceSession } from '../RaceSession';
import { Roadblock } from '../../world/roadblock';

/** Apa yang diturunkan ke jalan di satu level siaga. */
export interface AlertPlan extends PursuitOrders {
  units: number;
  /** Jeda antar blokade (detik); null = belum ada blokade. */
  blockEvery: number | null;
  gapWidth: number;
}

export interface SquadEvents {
  onWrecked(patrol: Patrol): void;
  onRoadblockAhead(side: 'left' | 'middle' | 'right'): void;
  onRoadblockPassed(): void;
}

const SPAWN_BEHIND_M = 62;
const REDEPLOY_S = 2.5;
const WRECK_S = 5;
const LOST_M = 130;
const LOST_S = 4;
const BLOCK_AHEAD_M = [125, 215] as const;
const BLOCK_CLEAR_M = 26;     // jarak minimal dari ramp, kerucut, dan gerbang start
const BLOCK_BEHIND_M = 70;    // dibongkar setelah buronan sejauh ini darinya
const MAX_BLOCK_CURVE = 0.16; // blokade hanya di ruas yang cukup lurus supaya terlihat dari jauh

/** Mengatur siapa yang mengejar: menurunkan unit, mengganti yang mogok atau tertinggal, memasang blokade. */
export class PatrolSquad {
  readonly roadblock: Roadblock;
  /** Arah laju buronan di lintasan; -1 = melawan arah. */
  heading: 1 | -1 = 1;

  private redeployIn = 0;
  private blockIn = 6;
  private lostFor = new Map<Patrol, number>();
  private blockPassed = false;

  constructor(private readonly session: RaceSession, private readonly events: SquadEvents) {
    this.roadblock = new Roadblock(session.world, session.scene, session.track);
  }

  /** Unit pertama sudah menunggu di belakang garis start. */
  begin(): void {
    this.deploy(this.session.patrols[0], 26, 0);
  }

  update(dt: number, plan: AlertPlan): void {
    this.session.pursuit = plan;
    this.trackHeading();
    this.manageUnits(dt, plan);
    this.manageRoadblock(dt, plan);
  }

  /** Dipanggil juga setelah mode selesai, selama dunia masih bergerak. */
  sync(dt: number): void {
    this.roadblock.update(dt);
    for (const patrol of this.session.patrols) {
      if (patrol.state === 'wrecked') this.session.fx.engineSmoke(patrol.car, dt);
    }
  }

  /** Jarak (m) ke patroli terdekat yang masih mengejar. */
  nearest(): number {
    const me = this.session.car.group.position;
    return Math.min(Infinity, ...this.session.patrols.filter((p) => p.chasing).map((p) => p.car.group.position.distanceTo(me)));
  }

  standDown(): void {
    for (const patrol of this.session.patrols) patrol.standDown();
  }

  // ---------- Unit ----------

  private manageUnits(dt: number, plan: AlertPlan): void {
    this.redeployIn = Math.max(0, this.redeployIn - dt);
    const me = this.session.car.group.position;
    for (const patrol of this.session.patrols) {
      if (patrol.state === 'wrecked') {
        if (patrol.consumeWreck()) this.events.onWrecked(patrol);
        if (patrol.stateTime > WRECK_S) this.withdraw(patrol);
        continue;
      }
      if (!patrol.chasing) continue;
      const far = patrol.car.group.position.distanceTo(me) > LOST_M;
      const lost = far ? (this.lostFor.get(patrol) ?? 0) + dt : 0;
      this.lostFor.set(patrol, lost);
      if (lost > LOST_S || patrol.stuck) this.withdraw(patrol);
    }

    const onDuty = this.session.patrols.filter((p) => p.chasing).length;
    const reserve = this.session.patrols.find((p) => !p.onRoad);
    if (onDuty < plan.units && reserve && this.redeployIn === 0) {
      this.deploy(reserve, SPAWN_BEHIND_M, Math.max(16, this.session.car.speedKmh() / 3.6));
      this.redeployIn = REDEPLOY_S;
    }
  }

  private withdraw(patrol: Patrol): void {
    patrol.withdraw();
    this.lostFor.delete(patrol);
    this.redeployIn = REDEPLOY_S;
  }

  /** Muncul di belakang buronan, sudah melaju ke arahnya. */
  private deploy(patrol: Patrol, behindM: number, speed: number): void {
    const { track, car } = this.session;
    const others = this.session.patrols.filter((p) => p !== patrol && p.onRoad).map((p) => p.car.group.position);
    let index = 0;
    for (let extra = 0; extra < 60; extra += 10) {
      index = this.sampleAt(track.nearestIndex(car.group.position), -this.heading * (behindM + extra));
      if (others.every((o) => o.distanceTo(track.samples[index]) > 9)) break;
    }
    const tan = track.tangents[index];
    const yaw = Math.atan2(tan.x * this.heading, tan.z * this.heading);
    patrol.deploy(track.samples[index].clone().add(new THREE.Vector3(0, 0.8, 0)), yaw, speed);
  }

  // ---------- Blokade ----------

  private manageRoadblock(dt: number, plan: AlertPlan): void {
    const { track, car } = this.session;
    const { index } = this.roadblock;
    if (index === null) {
      if (plan.blockEvery === null) return;
      this.blockIn -= dt;
      if (this.blockIn <= 0) this.blockIn = this.setUpRoadblock(plan) ? plan.blockEvery : 1;
      return;
    }
    const beyond = -this.metresAhead(index); // > 0 = sudah dilewati
    if (!this.blockPassed && beyond > 2 && beyond < 30) {
      this.blockPassed = true;
      this.events.onRoadblockPassed();
    }
    const away = car.group.position.distanceTo(track.samples[index]);
    if (away > (this.blockPassed ? BLOCK_BEHIND_M : 260)) {
      this.roadblock.remove();
      for (const patrol of this.session.patrols) patrol.detour = null;
    }
  }

  private setUpRoadblock(plan: AlertPlan): boolean {
    const { track, car } = this.session;
    const here = track.nearestIndex(car.group.position);
    const options: number[] = [];
    for (let m = BLOCK_AHEAD_M[0]; m <= BLOCK_AHEAD_M[1]; m += 5) {
      const index = this.sampleAt(here, this.heading * m);
      if (this.suitsRoadblock(index)) options.push(index);
    }
    if (options.length === 0) return false;
    const index = options[Math.floor(Math.random() * options.length)];
    const lane = Math.floor(Math.random() * 3) - 1;
    const gap = lane * track.halfWidth * 0.52;
    this.roadblock.place(index, gap, plan.gapWidth);
    this.blockPassed = false;
    for (const patrol of this.session.patrols) patrol.detour = { index, lane: gap };
    const seen = lane * this.heading; // kiri lintasan = kanan pengemudi yang melawan arah
    this.events.onRoadblockAhead(seen > 0 ? 'left' : seen < 0 ? 'right' : 'middle');
    return true;
  }

  private suitsRoadblock(index: number): boolean {
    const { track } = this.session;
    if (Math.abs(track.curvatureAt(index)) > MAX_BLOCK_CURVE) return false;
    const n = track.samples.length;
    const spots = [0, ...(track.def.rampsAt ?? []), ...(track.def.conesAt ?? [])];
    return spots.every((f) => {
      const d = Math.abs(index / n - f);
      return Math.min(d, 1 - d) * track.lapLength > BLOCK_CLEAR_M;
    });
  }

  // ---------- Geometri lintasan ----------

  private trackHeading(): void {
    const { track, car } = this.session;
    const v = car.body.linvel();
    const tan = track.tangents[track.nearestIndex(car.group.position)];
    const along = v.x * tan.x + v.z * tan.z;
    if (Math.abs(along) > 5) this.heading = along > 0 ? 1 : -1;
  }

  /** Jarak sepanjang lintasan dari buronan ke sampel itu, searah lajunya (negatif = sudah lewat). */
  private metresAhead(index: number): number {
    const { track, car } = this.session;
    const n = track.samples.length;
    const steps = (((index - track.nearestIndex(car.group.position)) * this.heading + n * 1.5) % n) - n / 2;
    return steps * (track.lapLength / n);
  }

  private sampleAt(from: number, metres: number): number {
    const { track } = this.session;
    const n = track.samples.length;
    return (((from + Math.round((metres / track.lapLength) * n)) % n) + n) % n;
  }
}
