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
const GRAVITY = 9.81;
const CURVATURE_SPAN = 8;      // TrackData.curvatureAt mengukur beda arah dalam ±4 sampel
const STALL_WINDOW_S = 2.5;
const STALL_MIN_ADVANCE_M = 4;
const CROSS_TRACK_GAIN = 0.05; // setir per meter menyimpang dari jalur target
const PURSUIT_GAIN = 1.25;
const LOOK_BASE_M = 5;         // jarak titik bidik setir: dasar + sekian detik ke depan
const LOOK_SECONDS = 0.42;
const OVERTAKE_LANE_M = 3;      // geser jalur sejauh ini untuk menyalip
const LANE_HOLD_S = 1.6;        // tahan jalur salip supaya tidak zig-zag
const CRAWL = 7;                // m/s; di bawah ini dua mobil yang beradu dianggap macet
const BUMPER_M = 5;             // jarak pusat ke pusat saat hidung menempel ekor
const BACK_OFF_AFTER_S = 0.7;   // hidung menempel tembok selama ini -> mundur
const BACK_OFF_S = 0.9;
const YIELD_S = 1;              // lepas gas selama ini supaya mobil di depan bisa membebaskan diri

/**
 * Batas kecepatan di titik lintasan `i`: kecepatan aman tiap tikungan di depan
 * (v = √(grip·R)) ditambah jarak pengereman yang tersedia sampai ke sana.
 * Tanjakan ikut dihitung: di puncak ban kehilangan beban, dan turunan memperpanjang jarak rem.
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
    const at = (i + k * direction + n) % n;
    const bend = Math.abs(track.curvatureAt(at)) / (CURVATURE_SPAN * spacing);
    if (bend < 1e-4) continue;
    // v²·bend ≤ grip·(1 − v²·crest/g): makin tajam puncaknya, makin sedikit sisa cengkeraman.
    // Di puncak yang nyaris lurus ban ringan tidak masalah — biarkan mobil melayang.
    const matters = THREE.MathUtils.smoothstep(bend, 0.005, 0.016);
    // Lembah tidak dianggap bonus: tikungan di kaki tanjakan jadi terlalu kencang & lawan saling tabrak
    const load = bend + (matters * grip * Math.max(0, track.crests[at])) / GRAVITY;
    const climb = track.samples[at].y - track.samples[i].y;
    const reachable = Math.sqrt(Math.max(9, grip / load + 2 * decel * k * spacing + 2 * GRAVITY * climb));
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
    const uphill = GRAVITY * track.slopes[k % n];
    speed = Math.min(speedLimitAt(track, k % n, skill), Math.sqrt(Math.max(16, speed * speed + 2 * (pull - uphill) * spacing)));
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
  /** > 0: sedang mengalah; < 0: jeda sebelum boleh mengalah lagi (jangan diam selamanya di belakang mobil parkir). */
  private yielding = 0;
  private pinned = 0;
  /** Sisa waktu mundur dari tembok. */
  private backingOff = 0;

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
    if (racing) {
      this.chooseLane(dt, traffic);
      this.giveWay(dt, traffic);
      this.leaveWall(dt);
    }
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
    const lane = this.safeLane(i, look * 2);
    const aim = { x: aimCenter.x + aimTan.z * lane, z: aimCenter.z - aimTan.x * lane };
    const f = this.car.forwardDir();
    const dx = aim.x - p.x;
    const dz = aim.z - p.z;
    const headingError = Math.atan2(f.z * dx - f.x * dz, f.x * dx + f.z * dz);

    const curvature = (PURSUIT_GAIN * 2 * Math.sin(headingError)) / Math.max(1, Math.hypot(dx, dz));

    // ...plus koreksi cross-track (ala Stanley): tarik ke jalur target, supaya
    // tidak memotong tikungan tajam lalu menabrak dinding dalam
    const crossTrack = this.leftOffset() - lane;

    if (this.backingOff > 0) {
      // Mundur sambil membanting setir ke arah sebaliknya: hidungnya berayun menghadap jalan lagi
      return { steer: -Math.sign(headingError), throttle: 0, brake: 1, handbrake: false, nitro: false, lookBack: false };
    }

    const target = speedLimitAt(this.track, i, this.skill) * rubberBand;
    return {
      steer: THREE.MathUtils.clamp(this.car.steerFor(curvature, this.track.grip) - crossTrack * CROSS_TRACK_GAIN, -1, 1),
      throttle: speed < target && this.yielding <= 0 ? 1 : 0,
      brake: speed > target + 1.5 ? 0.9 : 0,
      handbrake: false,
      nitro: false,
      lookBack: false,
    };
  }

  /** Jalur tujuan, tapi tidak di sisi dalam tikungan tajam: di hairpin sisi itu berujung di dinding. */
  private safeLane(from: number, ahead: number): number {
    const n = this.track.samples.length;
    const perMetre = 1 / (CURVATURE_SPAN * (this.track.lapLength / n));
    const inside = Math.sign(this.lane);
    let sharpest = 0;
    for (let k = 0; k <= ahead; k += 2) {
      sharpest = Math.max(sharpest, this.track.curvatureAt((from + k) % n) * perMetre * inside);
    }
    return this.lane * (1 - THREE.MathUtils.smoothstep(sharpest, 1 / 30, 1 / 12));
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

  /** Hidung menghadap tembok & nyaris diam: maju tidak mungkin, jadi mundur sebentar. */
  private leaveWall(dt: number): void {
    this.backingOff = Math.max(0, this.backingOff - dt);
    if (this.backingOff > 0) return;
    const facing = this.car.forwardDir().dot(this.track.tangents[this.track.nearestIndex(this.car.group.position)]);
    const stuck = Math.abs(this.car.forwardSpeed()) < 1.5 && facing < 0.8;
    this.pinned = stuck ? this.pinned + dt : 0;
    if (this.pinned < BACK_OFF_AFTER_S) return;
    this.pinned = 0;
    this.backingOff = BACK_OFF_S;
  }

  /** Mendorong ekor mobil yang tersangkut di dinding malah mengunci keduanya: lepas gas sebentar. */
  private giveWay(dt: number, traffic: readonly Car[]): void {
    if (this.yielding > 0) {
      this.yielding -= dt;
      if (this.yielding <= 0) this.yielding = -YIELD_S;
      return;
    }
    this.yielding = Math.min(0, this.yielding + dt);
    if (this.yielding < 0 || Math.abs(this.car.forwardSpeed()) > CRAWL) return;
    const p = this.car.group.position;
    const f = this.car.forwardDir();
    const pushing = traffic.some((other) => {
      if (other === this.car || Math.abs(other.forwardSpeed()) > CRAWL) return false;
      const dx = other.group.position.x - p.x;
      const dz = other.group.position.z - p.z;
      const ahead = dx * f.x + dz * f.z;
      return ahead > 1.5 && ahead < BUMPER_M && Math.abs(dx * f.z - dz * f.x) < 2;
    });
    if (pushing) this.yielding = YIELD_S;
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
