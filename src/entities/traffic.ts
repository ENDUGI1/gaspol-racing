import * as THREE from 'three';
import type { Car } from './Car';
import type { TrackData } from '../world/TrackData';

const CAR_LENGTH = 3.9;
/** Jarak menyamping antar pusat mobil supaya bodinya tidak bersenggolan. */
const CLEAR_WIDTH = 2.4;
const SIGHT_M = 40;

/** Kedudukan mobil menurut lintasan, bukan menurut arah moncongnya: tetap benar di tikungan. */
export interface RoadPosition {
  index: number;
  /** Meter dari garis start searah lintasan. */
  along: number;
  /** Meter dari garis tengah, + = kiri. */
  offset: number;
}

export interface Neighbour {
  car: Car;
  /** Meter di depan (+) atau di belakang (-) kita. */
  ahead: number;
  offset: number;
  /** Laju searah lintasan (m/s). */
  speed: number;
}

export function locate(track: TrackData, p: THREE.Vector3): RoadPosition {
  const index = track.nearestIndex(p);
  const center = track.samples[index];
  const tan = track.tangents[index];
  const dx = p.x - center.x;
  const dz = p.z - center.z;
  return {
    index,
    along: (index * track.lapLength) / track.samples.length + dx * tan.x + dz * tan.z,
    offset: dx * tan.z - dz * tan.x,
  };
}

/** Mobil lain di sekitar, dalam koordinat lintasan. */
export function neighboursOf(car: Car, here: RoadPosition, track: TrackData, traffic: readonly Car[]): Neighbour[] {
  const found: Neighbour[] = [];
  for (const other of traffic) {
    const p = other.group.position;
    if (other === car || !other.group.visible || p.distanceTo(car.group.position) > SIGHT_M) continue;
    const there = locate(track, p);
    let ahead = there.along - here.along;
    if (ahead > track.lapLength / 2) ahead -= track.lapLength;
    if (ahead < -track.lapLength / 2) ahead += track.lapLength;
    const v = other.body.linvel();
    const tan = track.tangents[there.index];
    found.push({ car: other, ahead, offset: there.offset, speed: v.x * tan.x + v.z * tan.z });
  }
  return found;
}

/** Titik lintasan terdekat yang lowong untuk menaruh kembali sebuah mobil: di sebelah dulu, lalu mundur. */
export function clearSpot(track: TrackData, car: Car, traffic: readonly Car[]): { pos: THREE.Vector3; yaw: number } {
  const n = track.samples.length;
  const here = track.nearestIndex(car.group.position);
  const backStep = Math.ceil((CAR_LENGTH * 1.4 * n) / track.lapLength);
  const side = Math.min(3.2, track.halfWidth - 2);
  const others = traffic.filter((other) => other !== car && other.group.visible);
  const spotAt = (index: number, offset: number) => {
    const center = track.samples[index];
    const tan = track.tangents[index];
    const pos = new THREE.Vector3(center.x + tan.z * offset, center.y + 1, center.z - tan.x * offset);
    return { pos, yaw: Math.atan2(tan.x, tan.z) };
  };
  for (let back = 0; back < 5; back++) {
    const index = (here - back * backStep + n) % n;
    for (const offset of [0, side, -side]) {
      const spot = spotAt(index, offset);
      if (others.every((other) => other.group.position.distanceTo(spot.pos) > CAR_LENGTH)) return spot;
    }
  }
  return spotAt(here, 0);
}

const LANE_SPEED = 4;          // m/s; secepat ini jalur tujuan bergeser
const PASS_GAP = 2.9;          // jarak menyamping saat menyalip
const SETTLE_S = 0.7;          // tunggu selama ini sebelum kembali ke jalur biasa
const FOLLOW_DECEL = 7;        // m/s², rem santai mengikuti mobil depan
const FOLLOW_GAP = 1.2;        // m, bemper ke bemper
const STOPPED_GAP = 3;         // beri ruang memutar di belakang mobil yang berhenti
const SQUEEZE_CLOSING = 2.5;   // m/s, selisih laju saat sudah mulai keluar jalur untuk menyalip

/** Yang perlu diketahui perencana tentang mobilnya sendiri. */
interface Self {
  offset: number;
  speed: number;
  /** Laju yang diinginkan kalau jalan kosong. */
  cruise: number;
  /** Jalur yang dituju saat tidak ada siapa-siapa. */
  home: number;
}

/**
 * Perencana jalur seorang pengemudi: kapan menyalip, lewat sisi mana, kapan sabar di belakang.
 * Hanya memutuskan jalur & batas laju; menyetir tetap tugas Bot.
 */
export class LanePlanner {
  /** Jalur tujuan saat ini (m dari garis tengah, + = kiri). */
  lane = 0;
  /** Batas laju karena mobil lain (m/s). */
  speedCap = Infinity;
  private goal = 0;
  private settle = 0;

  /**
   * @param room jarak terjauh dari garis tengah yang masih nyaman
   * @param boldness seberapa dini dan ngotot menyalip (1 = biasa)
   */
  constructor(private readonly room: number, private readonly boldness = 1) {}

  /** Mulai dari jalur ini (grid, atau setelah dikembalikan ke lintasan). */
  startAt(offset: number): void {
    this.lane = this.goal = THREE.MathUtils.clamp(offset, -this.room, this.room);
    this.settle = SETTLE_S;
  }

  /** @param fit menyempitkan jalur yang tidak muat di tikungan tajam di depan */
  plan(dt: number, me: Self, others: readonly Neighbour[], fit: (lane: number) => number): void {
    this.settle = Math.max(0, this.settle - dt);
    this.goal = this.chooseGoal(me, others, fit);
    this.lane += THREE.MathUtils.clamp(this.goal - this.lane, -LANE_SPEED * dt, LANE_SPEED * dt);

    const steered = this.besideOthers(fit(this.lane), me, others);
    // Sejajar di sisi dalam tikungan yang terlalu tajam untuk berdua: yang di belakang mengalah
    const pinched = Math.abs(fit(steered) - steered) > 0.6;
    this.lane = steered;
    this.speedCap = this.capBehind(me, others, steered, pinched);
  }

  private chooseGoal(me: Self, others: readonly Neighbour[], fit: (lane: number) => number): number {
    const reach = THREE.MathUtils.clamp(6 + me.speed * 0.6, 10, 28) * this.boldness;
    const blocker = others
      .filter((n) => n.ahead > 0 && n.ahead < reach && n.speed < me.cruise - 0.8 && Math.abs(n.offset - me.offset) < CLEAR_WIDTH)
      .sort((a, b) => a.ahead - b.ahead)[0];
    if (!blocker) {
      if (this.settle > 0 || !laneIsFree(me.home, me, others)) return this.goal;
      return me.home;
    }
    const options = [blocker.offset + PASS_GAP, blocker.offset - PASS_GAP]
      .filter((lane) => Math.abs(lane) <= this.room && Math.abs(fit(lane) - lane) < 0.6 && laneIsFree(lane, me, others))
      .sort((a, b) => this.effort(a, me) - this.effort(b, me));
    if (!options.length) return this.goal;
    this.settle = SETTLE_S;
    return options[0];
  }

  /** Makin kecil makin enak; jalur yang sedang dituju diutamakan supaya tidak zig-zag. */
  private effort(lane: number, me: Self): number {
    return Math.abs(lane - me.offset) + Math.abs(lane - this.goal) * 0.5 + Math.abs(lane - me.home) * 0.3;
  }

  /** Beri ruang untuk mobil yang sejajar di samping, sejauh jalannya masih ada. */
  private besideOthers(lane: number, me: Self, others: readonly Neighbour[]): number {
    let low = -this.room;
    let high = this.room;
    for (const n of others) {
      if (Math.abs(n.ahead) > CAR_LENGTH + 0.6 || Math.abs(n.offset - me.offset) < 1) continue;
      if (n.offset > me.offset) high = Math.min(high, n.offset - CLEAR_WIDTH);
      else low = Math.max(low, n.offset + CLEAR_WIDTH);
    }
    if (low > high) return THREE.MathUtils.clamp((low + high) / 2, -this.room, this.room);
    return THREE.MathUtils.clamp(lane, low, high);
  }

  /** Laju maksimum supaya sempat menyamai mobil di depan sebelum menyentuh ekornya. */
  private capBehind(me: Self, others: readonly Neighbour[], lane: number, pinched: boolean): number {
    let cap = Infinity;
    for (const n of others) {
      if (n.ahead < 0.5) continue;
      const gap = n.ahead - CAR_LENGTH;
      const overlapping = Math.abs(n.offset - me.offset) < CLEAR_WIDTH - 0.3;
      if (!overlapping && !(pinched && gap < FOLLOW_GAP)) continue;
      const pace = Math.max(0, n.speed);
      const spare = gap - (pace < 4 ? STOPPED_GAP : FOLLOW_GAP);
      let limit = spare > 0 ? Math.sqrt(pace * pace + 2 * FOLLOW_DECEL * spare) : pace * 0.9;
      const slippingPast = Math.abs(n.offset - lane) >= CLEAR_WIDTH - 0.3 && !pinched;
      if (slippingPast) limit = Math.max(limit, pace + SQUEEZE_CLOSING * this.boldness);
      cap = Math.min(cap, limit);
    }
    return cap;
  }
}

/** Jalur kosong = tak ada mobil di sana, dan tak ada yang sejajar di antara kita dan jalur itu. */
function laneIsFree(lane: number, me: Self, others: readonly Neighbour[]): boolean {
  return others.every((n) => {
    const behind = CAR_LENGTH + 0.8 + Math.max(0, n.speed - me.speed) * 0.8;
    const front = CAR_LENGTH + 2 + Math.max(0, me.speed - n.speed) * 1.2;
    if (n.ahead < -behind || n.ahead > front) return true;
    const alongside = Math.abs(n.ahead) < CAR_LENGTH + 0.6;
    const between = (n.offset - me.offset) * (n.offset - lane) < 0;
    return Math.abs(n.offset - lane) >= CLEAR_WIDTH && !(alongside && between);
  });
}
