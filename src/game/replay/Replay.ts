import * as THREE from 'three';
import type { RaceSession } from '../RaceSession';
import type { Moment } from './Highlights';
import type { ActorState, Recording } from './Recording';
import { ReplayCamera } from './ReplayCamera';

const LEAD_S = 2.4;
const TAIL_S = 1.5;
const SLOWEST = 0.32;
const SLOW_WITHIN_S = [0.35, 0.95] as const; // jarak dari puncak: paling lambat .. kembali normal

/** Memutar momen terbaik satu per satu; fisika berhenti selama tayangan. */
export class Replay {
  private index = -1;
  private at = 0;
  private readonly camera: ReplayCamera;
  private readonly visibleBefore: boolean[];
  /** Kecepatan putar saat ini (1 = nyata). */
  rate = 1;

  constructor(
    private readonly session: RaceSession,
    private readonly recording: Recording,
    readonly moments: readonly Moment[],
    camera: THREE.PerspectiveCamera,
    private readonly onClip: (moment: Moment, index: number) => void,
  ) {
    this.camera = new ReplayCamera(camera, session.track);
    this.visibleBefore = session.allCars.map((c) => c.group.visible);
    this.next();
  }

  get done(): boolean { return this.index >= this.moments.length; }

  restart(): void {
    this.index = -1;
    this.next();
  }

  next(): void {
    this.index++;
    if (this.done) return;
    const moment = this.moments[this.index];
    this.at = Math.max(0, moment.at - LEAD_S);
    this.camera.begin(moment.kind, this.recording.positionOf(0, moment.at));
    this.onClip(moment, this.index);
  }

  /** @returns keadaan mobil pemain di frame ini, atau null kalau tayangan sudah habis */
  update(dt: number): ActorState | null {
    if (!this.done && this.at > Math.min(this.moments[this.index].at + TAIL_S, this.recording.time - 0.05)) this.next();
    if (this.done) return null;
    const moment = this.moments[this.index];
    const [slow, normal] = SLOW_WITHIN_S;
    this.rate = SLOWEST + (1 - SLOWEST) * THREE.MathUtils.smoothstep(Math.abs(this.at - moment.at), slow, normal);
    const step = dt * this.rate;
    this.at += step;

    const actors = this.recording.show(this.at, step);
    const [hero] = actors;
    this.camera.update(dt, this.at - moment.at, hero, moment.rival === undefined ? null : actors[moment.rival + 1]);
    this.session.fx.replay(step, actors, this.session.track);
    this.session.updateWorld(step, hero.position);
    return hero;
  }

  /** Kembalikan tampilan mobil; posisinya ditulis ulang oleh simulasi di frame berikutnya. */
  leave(): void {
    this.session.allCars.forEach((car, i) => { car.group.visible = this.visibleBefore[i]; });
  }
}
