import * as THREE from 'three';
import type { Car } from '../../entities/Car';

const STEP_S = 1 / 30;
const MAX_SECONDS = 600;
const TELEPORT_M = 5; // perpindahan sejauh ini dalam satu langkah = dikembalikan ke lintasan, bukan melaju

/** Letak tiap nilai di dalam rekaman satu mobil. */
const F = { x: 0, y: 1, z: 2, qx: 3, qy: 4, qz: 5, qw: 6, steer: 7, speed: 8, travel: 9, air: 10, left: 11, forward: 12, rpm: 13, flags: 14 } as const;
const STRIDE = 15;
const FLAG = { visible: 1, braking: 2, nitro: 4, drifting: 8 } as const;

/** Keadaan satu mobil pada satu saat di rekaman. */
export interface ActorState {
  car: Car;
  position: THREE.Vector3;
  /** Arah hadap mendatar. */
  forward: THREE.Vector3;
  speed: number;
  rpm: number;
  visible: boolean;
  nitro: boolean;
  drifting: boolean;
  airTime: number;
}

/** Merekam semua mobil selama balapan, lalu menaruhnya kembali di detik mana pun. */
export class Recording {
  private readonly frames: Float32Array[] = [];
  private due = 0;
  /** Detik balapan yang sudah terekam. */
  time = 0;

  constructor(private readonly cars: readonly Car[]) {}

  /** Batas memori tercapai: kejadian sesudahnya tidak bisa diputar ulang. */
  get full(): boolean { return this.time >= MAX_SECONDS; }

  capture(dt: number): void {
    if (this.full) return;
    this.time += dt;
    this.due -= dt;
    if (this.due > 0) return;
    this.due += STEP_S;
    const frame = new Float32Array(this.cars.length * STRIDE);
    this.cars.forEach((car, i) => write(frame, i * STRIDE, car));
    this.frames.push(frame);
  }

  /** Tampilkan semua mobil seperti pada detik `at`; `dt` untuk putaran roda dan redaman. */
  show(at: number, dt: number): ActorState[] {
    const last = this.frames.length - 1;
    const cursor = THREE.MathUtils.clamp(at / STEP_S, 0, Math.max(0, last - 0.001));
    const i = Math.floor(cursor);
    const pick = (k: number) => this.frames[THREE.MathUtils.clamp(k, 0, last)];
    return this.cars.map((car, c) => pose(car, c * STRIDE, [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)], cursor - i, dt));
  }

  /** Posisi satu mobil tanpa menampilkannya: untuk memasang kamera sebelum kejadiannya. */
  positionOf(carIndex: number, at: number): THREE.Vector3 {
    const frame = this.frames[THREE.MathUtils.clamp(Math.round(at / STEP_S), 0, this.frames.length - 1)];
    const o = carIndex * STRIDE;
    return new THREE.Vector3(frame[o + F.x], frame[o + F.y], frame[o + F.z]);
  }
}

function write(out: Float32Array, o: number, car: Car): void {
  const { position: p, quaternion: q, visible } = car.group;
  const pose = car.visual.shown;
  out.set([
    p.x, p.y, p.z, q.x, q.y, q.z, q.w,
    pose.steer, pose.forwardSpeed, pose.suspension, pose.airTime, pose.accelLeft, pose.accelForward, car.gearInfo().rpm,
    (visible ? FLAG.visible : 0) | (pose.braking ? FLAG.braking : 0) | (car.boosting ? FLAG.nitro : 0) | (car.drifting ? FLAG.drifting : 0),
  ], o);
}

function pose(car: Car, o: number, [before, a, b, after]: Float32Array[], t: number, dt: number): ActorState {
  const vector = (f: Float32Array) => new THREE.Vector3(f[o + F.x], f[o + F.y], f[o + F.z]);
  const rotation = (f: Float32Array) => new THREE.Quaternion(f[o + F.qx], f[o + F.qy], f[o + F.qz], f[o + F.qw]);
  const [p0, p1, p2, p3] = [before, a, b, after].map(vector);
  const jumped = p1.distanceTo(p2) > TELEPORT_M;
  const steady = !jumped && p0.distanceTo(p1) < TELEPORT_M && p2.distanceTo(p3) < TELEPORT_M;
  const position = jumped ? p1.clone() : steady ? smooth(p0, p1, p2, p3, t) : p1.clone().lerp(p2, t);
  const quaternion = rotation(a);
  if (!jumped) quaternion.slerp(rotation(b), t);
  const mix = (k: number) => (jumped ? a[o + k] : a[o + k] + (b[o + k] - a[o + k]) * t);
  const flags = a[o + F.flags];
  const suspension = mix(F.travel);
  car.group.visible = (flags & FLAG.visible) !== 0;
  car.visual.sync({
    position, quaternion, steer: mix(F.steer), forwardSpeed: mix(F.speed), suspensionLength: () => suspension,
    braking: (flags & FLAG.braking) !== 0, airTime: a[o + F.air], accelLeft: mix(F.left), accelForward: mix(F.forward),
  }, dt);
  return {
    car, position,
    forward: new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).setY(0).normalize(),
    speed: mix(F.speed), rpm: mix(F.rpm), airTime: a[o + F.air],
    visible: car.group.visible, nitro: (flags & FLAG.nitro) !== 0, drifting: (flags & FLAG.drifting) !== 0,
  };
}

/** Lengkung Catmull-Rom: di gerak lambat, garis lurus antar rekaman terlihat patah-patah. */
function smooth(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number): THREE.Vector3 {
  const along = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  return new THREE.Vector3(along(p0.x, p1.x, p2.x, p3.x), along(p0.y, p1.y, p2.y, p3.y), along(p0.z, p1.z, p2.z, p3.z));
}
