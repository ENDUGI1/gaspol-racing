import { BOT_NAMES } from '../../core/constants';
import type { RaceSession } from '../RaceSession';
import type { Telemetry } from '../systems/Telemetry';

/** Cara sesi berakhir: melintasi garis, lolos atau tertangkap patroli, atau waktunya habis. */
export type Ending = 'finish' | 'escaped' | 'caught' | 'time_up';
export type MomentKind = 'overtake' | 'lead' | 'jump' | 'drift' | 'crash' | 'photo_finish' | Ending;

export interface Moment {
  kind: MomentKind;
  /** Detik rekaman saat puncak kejadian. */
  at: number;
  score: number;
  /** Lawan yang terlibat (indeks bot). */
  rival?: number;
  /** Lama melayang atau drift (detik). */
  seconds?: number;
}

const MAX_CLIPS = 4;
const REPEAT_WORTH = 0.65;       // momen sejenis kedua dan seterusnya kurang menarik
const APART_S = 4.5;             // klip tidak boleh memutar kejadian yang sama
const HOLD_PASS_S = 1.2;         // salipan dihitung kalau bertahan selama ini
const PASS_LEAD_M = 2;
const PASS_RANGE_M = 15;
const LAUNCH_S = 4;              // rebutan selepas start kurang istimewa
const MIN_DRIFT_S = 1.2;
const MIN_CRASH = 0.55;
const PHOTO_FINISH_M = 14;

/** Mengamati balapan dan mencatat kejadian yang layak diputar ulang. */
export class Highlights {
  private readonly moments: Moment[] = [];
  private readonly ahead: boolean[] = [];
  /** Per lawan: detik saat pemain mulai unggul, menunggu dipastikan. */
  private readonly passing = new Map<number, number>();
  private driftSeconds = 0;

  constructor(private readonly session: RaceSession) {}

  update(tm: Telemetry, now: number): void {
    if (tm.landing > 0) this.moments.push({ kind: 'jump', at: now - tm.landing / 2, score: 3 + tm.landing * 4, seconds: tm.landing });
    if (tm.crash > MIN_CRASH) this.moments.push({ kind: 'crash', at: now, score: 2 + tm.crash * 3 });
    this.watchDrift(now);
    this.watchPasses(now);
  }

  /** Tutup catatan saat sesi berakhir. */
  finish(now: number, ending: Ending): void {
    for (const [rival, at] of this.passing) this.addPass(rival, at);
    this.passing.clear();
    if (ending !== 'finish') {
      this.moments.push({ kind: ending, at: now, score: ending === 'time_up' ? 1 : 6 });
      return;
    }
    const leads = this.leads();
    const nearest = leads.reduce((best, lead, i) => (Math.abs(lead) < Math.abs(leads[best]) ? i : best), 0);
    const close = leads.length > 0 && Math.abs(leads[nearest]) < PHOTO_FINISH_M;
    this.moments.push(close ? { kind: 'photo_finish', at: now, score: 10, rival: nearest } : { kind: 'finish', at: now, score: 6 });
  }

  /** Momen terbaik yang beragam, menurut urutan kejadiannya. */
  best(): Moment[] {
    const chosen: Moment[] = [];
    let pool = [...this.moments];
    while (chosen.length < MAX_CLIPS && pool.length > 0) {
      const worth = (m: Moment) => m.score * REPEAT_WORTH ** chosen.filter((c) => c.kind === m.kind).length;
      const top = pool.reduce((a, b) => (worth(b) > worth(a) ? b : a));
      chosen.push(top);
      pool = pool.filter((m) => Math.abs(m.at - top.at) > APART_S);
    }
    return chosen.sort((a, b) => a.at - b.at);
  }

  private watchDrift(now: number): void {
    const { car } = this.session;
    if (car.drifting) {
      this.driftSeconds = car.driftTime;
      return;
    }
    const seconds = this.driftSeconds;
    this.driftSeconds = 0;
    if (seconds >= MIN_DRIFT_S) this.moments.push({ kind: 'drift', at: now - seconds * 0.4, score: Math.min(7.5, 2 + seconds * 1.3), seconds });
  }

  private watchPasses(now: number): void {
    this.leads().forEach((lead, i) => {
      const inFront = lead > 0;
      if (this.ahead[i] === false && inFront && this.isBeside(i)) this.passing.set(i, now);
      if (!inFront) this.passing.delete(i);
      this.ahead[i] = inFront;
      const since = this.passing.get(i);
      if (since === undefined || now - since < HOLD_PASS_S || lead < PASS_LEAD_M) return;
      this.passing.delete(i);
      this.addPass(i, since);
    });
  }

  private isBeside(rival: number): boolean {
    const { car, bots } = this.session;
    return car.group.position.distanceTo(bots[rival].car.group.position) < PASS_RANGE_M;
  }

  private addPass(rival: number, at: number): void {
    const first = this.session.playerRank() === 1;
    this.moments.push({ kind: first ? 'lead' : 'overtake', at, score: (first ? 9 : 6) - (at < LAUNCH_S ? 4 : 0), rival });
  }

  /** Jarak pemain di depan (+) tiap lawan, dalam meter lintasan. */
  private leads(): number[] {
    const mine = this.session.playerProgress();
    return this.session.bots.map((b) => (mine - b.totalProgress()) * this.session.track.lapLength);
  }
}

export const rivalName = (moment: Moment): string => (moment.rival === undefined ? '' : BOT_NAMES[moment.rival]);
