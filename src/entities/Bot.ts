import * as THREE from 'three';
import type { Car, Surface } from './Car';
import type { TrackData } from '../world/TrackData';
import type { InputState } from '../ui/input';
import { CAR_TUNING } from './carTuning';
import { LapTimer } from '../world/LapTimer';

export interface BotSkill {
  /** Kecepatan puncak di lurusan (m/s). */
  topSpeed: number;
  /** Percepatan menyamping yang berani diambil di tikungan (m/s²) — makin besar makin nekat. */
  grip: number;
}

// Grip dikalibrasi dari pengukuran (__lab): setir penuh = ~20 m/s² menyamping di aspal kering.
export const BOT_SKILLS: BotSkill[] = [
  { topSpeed: 32, grip: 12.5 }, // Rio: hati-hati
  { topSpeed: 36, grip: 14.5 }, // Sena: seimbang
  { topSpeed: 40, grip: 16 }, // Dika: agresif
];

const LINE_CUT = 0.95;          // jalur balap lebih pendek & landai dari garis tengah
const BRAKE_DECEL = 11;       // m/s² yang bisa dicapai rem mobil
const PROFILE_HORIZON = 60;    // sampel ke depan untuk antisipasi tikungan (~70 m)
const CURVATURE_SPAN = 8;      // TrackData.curvatureAt mengukur beda arah dalam ±4 sampel
const STALL_WINDOW_S = 2.5;
const STALL_MIN_ADVANCE_M = 4;
const CROSS_TRACK_GAIN = 0.05; // setir per meter menyimpang dari jalur target
const PURSUIT_GAIN = 1.25;
const LOOK_BASE_M = 5;         // jarak titik bidik setir: dasar + sekian detik ke depan
const LOOK_SECONDS = 0.42;
const OVERTAKE_LANE_M = 3;      // geser jalur sejauh ini untuk menyalip
const LANE_HOLD_S = 1.6;        // tahan jalur salip supaya tidak zig-zag

/**
 * Batas kecepatan di titik lintasan `i`: kecepatan aman tiap tikungan di depan
 * (v = √(grip·R)) ditambah jarak pengereman yang tersedia sampai ke sana.
 * Hasilnya: gas penuh di lurusan, rem tepat waktu sebelum tikungan.
 * @param direction -1 = melaju melawan arah lintasan
 */
export function speedLimitAt(track: TrackData, i: number, skill: BotSkill, direction: 1 | -1 = 1): number {
  const n = track.samples.length;
  const spacing = track.lapLength / n;
  // Aspal basah: cengkeraman menikung & rem turun bersama-sama
  const grip = skill.grip * track.grip;
  const decel = BRAKE_DECEL * track.grip;
  let limit = skill.topSpeed;
  for (let k = 0; k < PROFILE_HORIZON; k += 2) {
    const angle = Math.abs(track.curvatureAt((i + k * direction + n) % n));
    if (angle < 1e-3) continue;
    const radius = (CURVATURE_SPAN * spacing) / angle;
    const cornerSpeed = Math.sqrt(grip * radius);
    const reachable = Math.sqrt(cornerSpeed * cornerSpeed + 2 * decel * k * spacing);
    if (reachable < limit) limit = reachable;
  }
  return limit;
}

/** Perkiraan waktu lap (ms) dari profil kecepatan + akselerasi mobil — untuk kualifikasi & medali. */
export function estimateLapMs(track: TrackData, skill: BotSkill): number {
  const n = track.samples.length;
  const spacing = track.lapLength / n;
  let speed = skill.topSpeed * 0.6;
  let seconds = 0;
  // Putaran pertama hanya mencari kecepatan saat melintasi garis start
  for (let k = 0; k < n * 2; k++) {
    const pull = CAR_TUNING.acceleration * 0.72 * Math.max(0, 1 - (speed / CAR_TUNING.maxSpeed) ** 2);
    speed = Math.min(speedLimitAt(track, k % n, skill), Math.sqrt(speed * speed + 2 * pull * spacing));
    speed = Math.max(4, speed);
    if (k >= n) seconds += spacing / speed;
  }
  return seconds * 1000 * LINE_CUT;
}

/**
 * Pengemudi AI untuk sebuah Car — fisikanya sama persis dengan mobil pemain.
 * Dipakai lawan, demo di menu, dan autopilot mobil pemain setelah finis.
 */
export class Bot {
  /** Penghitung lap yang sama dengan pemain (wajib lewat checkpoint, tahan lap palsu). */
  private lapTimer: LapTimer;
  private clockMs = 0;
  private stallWindow = 0;
  private stallRef = -1;
  /** Jalur yang dituju relatif garis tengah (m, + = kiri). 0 = garis tengah. */
  private lane = 0;
  private laneHold = 0;

  constructor(readonly car: Car, private readonly track: TrackData, private readonly skill: BotSkill) {
    this.lapTimer = new LapTimer(track);
  }

  get laps(): number { return this.lapTimer.lapCount; }

  /** Lap sah + fraksi lintasan, untuk urutan posisi balapan. */
  totalProgress(): number {
    return this.lapTimer.raceProgress(this.car.group.position);
  }

  /**
   * Dipanggil tiap tick fisika.
   * @param playerProgress untuk rubber-banding
   * @param traffic semua mobil di lintasan (untuk menyalip)
   */
  update(dt: number, surface: Surface, racing: boolean, playerProgress: number, traffic: readonly Car[]): void {
    if (racing) this.chooseLane(dt, traffic);
    // Saat countdown: rem tangan (BUKAN rem biasa — rem saat diam = mundur!)
    const input = racing
      ? this.drive(this.rubberBand(playerProgress))
      : { steer: 0, throttle: 0, brake: 0, handbrake: true, nitro: false, lookBack: false };
    this.car.update(dt, input, surface);
    this.clockMs += dt * 1000;
    this.lapTimer.update(this.car.group.position, this.clockMs, Math.abs(this.car.forwardSpeed()), dt);
    if (racing) this.unstick(dt);
  }

  /**
   * Rubber-banding: bot yang tertinggal jauh dapat sedikit tambahan kecepatan lurus,
   * yang terlalu jauh di depan sedikit mengendur — balapan tetap rapat.
   */
  private rubberBand(playerProgress: number): number {
    const gap = playerProgress - this.totalProgress(); // >0 = bot di belakang pemain
    return THREE.MathUtils.clamp(1 + gap * 0.8, 0.93, 1.12);
  }

  private drive(rubberBand: number): InputState {
    const p = this.car.group.position;
    const n = this.track.samples.length;
    const i = this.track.nearestIndex(p);
    const speed = this.car.forwardSpeed();

    // Pure pursuit: bidik titik di depan (sedikit lebih jauh saat kencang)...
    const lookM = LOOK_BASE_M + Math.max(0, speed) * LOOK_SECONDS;
    const look = Math.round((lookM / this.track.lapLength) * n);
    const aimIdx = (i + look) % n;
    const aimTan = this.track.tangents[aimIdx];
    const aimCenter = this.track.samples[aimIdx];
    const aim = { x: aimCenter.x + aimTan.z * this.lane, z: aimCenter.z - aimTan.x * this.lane };
    const f = this.car.forwardDir();
    const dx = aim.x - p.x;
    const dz = aim.z - p.z;
    const headingError = Math.atan2(f.z * dx - f.x * dz, f.x * dx + f.z * dz);

    const curvature = (PURSUIT_GAIN * 2 * Math.sin(headingError)) / Math.max(1, Math.hypot(dx, dz));

    // ...plus koreksi cross-track (ala Stanley): tarik ke jalur target, supaya
    // tidak memotong tikungan tajam lalu menabrak dinding dalam
    const crossTrack = this.leftOffset() - this.lane;

    const target = speedLimitAt(this.track, i, this.skill) * rubberBand;
    return {
      steer: THREE.MathUtils.clamp(this.car.steerFor(curvature, this.track.grip) - crossTrack * CROSS_TRACK_GAIN, -1, 1),
      throttle: speed < target ? 1 : 0,
      brake: speed > target + 1.5 ? 0.9 : 0,
      handbrake: false,
      nitro: false,
      lookBack: false,
    };
  }

  /** Jarak menyamping dari garis tengah (m, + = kiri). */
  private leftOffset(): number {
    const p = this.car.group.position;
    const i = this.track.nearestIndex(p);
    const center = this.track.samples[i];
    const tan = this.track.tangents[i];
    return (p.x - center.x) * tan.z - (p.z - center.z) * tan.x;
  }

  /** Ada mobil tepat di depan di jalur yang sama? Pindah ke sisi yang lebih lega. */
  private chooseLane(dt: number, traffic: readonly Car[]): void {
    this.laneHold = Math.max(0, this.laneHold - dt);
    const p = this.car.group.position;
    const f = this.car.forwardDir();
    const myOffset = this.leftOffset();

    let alongside = false;
    for (const other of traffic) {
      if (other === this.car) continue;
      const dx = other.group.position.x - p.x;
      const dz = other.group.position.z - p.z;
      const ahead = dx * f.x + dz * f.z;
      const side = dx * f.z - dz * f.x; // + = mobil lain di kiri kita
      // Mobil sejajar di samping: jangan kembali ke tengah dan menjepitnya ke dinding
      if (ahead > -4 && ahead < 2 && Math.abs(side) < 3.4) alongside = true;
      if (ahead < 2 || ahead > 14 || Math.abs(side) > 2.6) continue;
      const room = this.track.halfWidth - 2;
      const blockerOffset = myOffset + side;
      this.lane = THREE.MathUtils.clamp(blockerOffset >= 0 ? -OVERTAKE_LANE_M : OVERTAKE_LANE_M, -room, room);
      this.laneHold = LANE_HOLD_S;
      return;
    }
    if (alongside) this.laneHold = Math.max(this.laneHold, 0.4);
    // Jalan sudah lega: kembali perlahan ke garis tengah
    if (this.laneHold === 0) this.lane *= Math.max(0, 1 - dt * 0.8);
  }

  /**
   * Macet = kemajuan di lintasan hampir nol dalam satu jendela waktu (nyangkut di dinding,
   * terbalik, atau merayap terjepit). Kecepatan saja tidak cukup: mobil bisa merayap
   * pelan menggesek dinding tanpa pernah benar-benar berhenti.
   */
  private unstick(dt: number): void {
    this.stallWindow += dt;
    if (this.stallWindow < STALL_WINDOW_S) return;
    const progress = this.totalProgress();
    const advancedM = (progress - this.stallRef) * this.track.lapLength;
    if (advancedM < STALL_MIN_ADVANCE_M) {
      this.car.reset();
      this.lane = 0;
    }
    this.stallRef = this.totalProgress();
    this.stallWindow = 0;
  }
}
