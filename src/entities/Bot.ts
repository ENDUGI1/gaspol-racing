import * as THREE from 'three';
import type { Car, Surface } from './Car';
import type { TrackData } from '../world/TrackData';
import type { InputState } from '../ui/controls/Input';
import { CAR_TUNING } from './carTuning';
import { LanePlanner, locate, neighboursOf, type Neighbour, type RoadPosition } from './traffic';
import { Defence, EVEN_TEMPERED, Nerves, type DrivingStyle } from './temperament';
import { LapTimer } from '../world/LapTimer';

export interface BotSkill {
  /** Kecepatan puncak di lurusan (m/s). */
  topSpeed: number;
  /** Percepatan menyamping yang berani diambil di tikungan (m/s²) — makin besar makin nekat. */
  grip: number;
  /** Kosong = pengemudi biasa. */
  style?: DrivingStyle;
}

// Grip dikalibrasi dari pengukuran (__lab): setir penuh = ~20 m/s² menyamping di aspal kering.
export const BOT_SKILLS: BotSkill[] = [
  // Rio: hati-hati dan sabar, tapi gugup kalau ditempel
  { topSpeed: 32, grip: 12.5, style: { braking: 0.9, boldness: 0.75, defence: 0, nerves: 1 } },
  // Sena: seimbang, dan tidak memberi jalan
  { topSpeed: 36, grip: 14.5, style: { braking: 1, boldness: 1, defence: 0.9, nerves: 0.25 } },
  // Dika: nekat, mengerem paling telat
  { topSpeed: 40, grip: 16, style: { braking: 1.2, boldness: 1.5, defence: 0, nerves: 0.4 } },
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
const WIDEST_LANE_M = 4.4;      // lebih mepet dari ini, tikungan cepat melempar mobil ke tembok
const FLIGHT_INSIDE_M = 1.5;     // ancang-ancang ke sisi dalam sebelum ramp: selama melayang mobil terdorong ke luar
const NITRO_PACE = 1.15;         // kecepatan puncak yang dikejar selama nitro
const NITRO_READY = 0.6;         // muatan minimum sebelum dinyalakan
const NITRO_PAUSE_S = 4;         // jeda antar semburan: satu semburan panjang, bukan kedip-kedip
const NITRO_ROOM = { start: 6, hold: 1.5 } as const; // m/s ruang menambah laju: untuk menyalakan / menahan
const NITRO_SIGHT_S = 2.4;       // sebelum menyalakan, jalan harus lurus sejauh ini ke depan
const NITRO_BEND = { start: 1 / 90, hold: 1 / 45 } as const; // lengkungan (1/m) yang masih dianggap lurus: hentakannya mendorong ke luar
const RATTLED_WIDE_M = 2.2;      // melebar ke luar saat gugup, sisi dalam terbuka
const BACK_OFF_AFTER_S = 0.7;   // hidung menempel tembok selama ini -> mundur
const BACK_OFF_S = 0.9;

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
  const decel = BRAKE_DECEL * track.grip * (skill.style?.braking ?? 1);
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
    // Mendarat di aspal basah: roda butuh lebih lama lagi untuk menggigit
    const control = track.control[at] < 1 ? track.control[at] * track.grip : 1;
    const climb = track.samples[at].y - track.samples[i].y;
    const reachable = Math.sqrt(Math.max(9, (grip * control) / load + 2 * decel * k * spacing + 2 * GRAVITY * climb));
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
  private readonly planner: LanePlanner;
  private readonly nerves: Nerves;
  private readonly defence: Defence;
  /** Kemampuan yang sama dengan kecepatan puncak nitro. */
  private readonly fullSend: BotSkill;
  private cruise = 0;
  private nitro = false;
  private nitroPause = 0;
  private pinned = 0;
  /** Sisa waktu mundur dari tembok. */
  private backingOff = 0;

  constructor(readonly car: Car, private readonly track: TrackData, private readonly skill: BotSkill) {
    const style = skill.style ?? EVEN_TEMPERED;
    this.lapTimer = new LapTimer(track);
    this.planner = new LanePlanner(Math.min(track.halfWidth - 1.6, WIDEST_LANE_M), style.boldness);
    this.nerves = new Nerves(style.nerves);
    this.defence = new Defence(style.defence);
    this.fullSend = { ...skill, topSpeed: skill.topSpeed * NITRO_PACE };
    this.planner.startAt(locate(track, car.body.translation() as THREE.Vector3).offset);
  }

  get laps(): number { return this.lapTimer.lapCount; }

  /** Mobil yang baru saja membuatnya gugup sampai melebar; sekali saja per kejadian. */
  consumeRattler(): Car | null { return this.nerves.consumeRattler(); }

  /** Berapa kali sudah menutup jalur pengejarnya. */
  get blocks(): number { return this.defence.moves; }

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
    const here = locate(this.track, this.car.group.position);
    if (racing) {
      this.readRoad(dt, here, playerProgress, traffic);
      this.leaveWall(dt, here);
    }
    // Saat countdown: rem tangan (BUKAN rem biasa — rem saat diam = mundur!)
    const input = racing
      ? this.drive(here)
      : { steer: 0, throttle: 0, brake: 0, handbrake: true, nitro: false, lookBack: false };
    this.car.update(dt, input, surface);
    this.clockMs += dt * 1000;
    this.lapTimer.update(this.car.group.position, this.clockMs, Math.abs(this.car.forwardSpeed()), dt);
    if (racing) this.unstick(dt, traffic);
  }

  /** Iring-iringan sebelum start bergulir: pertahankan jalur & laju yang diminta. */
  parade(dt: number, surface: Surface, lane: number, speed: number): void {
    const here = locate(this.track, this.car.group.position);
    // Di tikungan tajam barisan dua-dua tidak muat: merapat jadi satu baris
    const bend = this.sharpestBend(here.index, this.lookAhead(speed) * 2);
    this.planner.startAt(lane * (1 - THREE.MathUtils.smoothstep(bend, 1 / 45, 1 / 20)));
    this.planner.speedCap = speed;
    this.cruise = speedLimitAt(this.track, here.index, this.skill);
    this.car.update(dt, this.drive(here), surface);
  }

  /**
   * Rubber-banding: bot yang tertinggal jauh dapat sedikit tambahan kecepatan lurus,
   * yang terlalu jauh di depan sedikit mengendur — balapan tetap rapat.
   */
  private rubberBand(playerProgress: number): number {
    const gap = playerProgress - this.totalProgress(); // >0 = bot di belakang pemain
    return THREE.MathUtils.clamp(1 + gap * 0.8, 0.93, 1.12);
  }

  /** Tentukan laju idaman dan jalur berdasarkan tikungan di depan serta mobil di sekitar. */
  private readRoad(dt: number, here: RoadPosition, playerProgress: number, traffic: readonly Car[]): void {
    const speed = this.car.forwardSpeed();
    const ahead = 2 * this.lookAhead(speed);
    const others = neighboursOf(this.car, here, this.track, traffic);
    this.nerves.update(dt, speed, others);
    const burning = this.wantsNitro(here.index, speed, ahead);
    this.nitroPause = this.nitro && !burning ? NITRO_PAUSE_S : Math.max(0, this.nitroPause - dt);
    this.nitro = burning;
    const limit = speedLimitAt(this.track, here.index, this.nitro ? this.fullSend : this.skill);
    this.cruise = limit * this.rubberBand(playerProgress) * this.nerves.pace;
    this.planner.plan(
      dt,
      { offset: here.offset, speed, cruise: this.cruise, home: this.homeLane(dt, here, speed, ahead, others) },
      others,
      (lane) => this.fitLane(lane, here.index, ahead),
    );
  }

  /** Jalur saat jalan lega: garis tengah, kecuali ada lompatan, sedang gugup, atau menutup jalur pengejar. */
  private homeLane(dt: number, here: RoadPosition, speed: number, ahead: number, others: readonly Neighbour[]): number {
    const block = this.defence.update(dt, { offset: here.offset, speed }, others);
    const front = (here.index + ahead) % this.track.samples.length;
    const inside = Math.sign(this.track.curvatureAt(front));
    if (this.track.control[front] < 1) return inside * FLIGHT_INSIDE_M;
    if (this.nerves.slipping) return -inside * RATTLED_WIDE_M;
    return block ?? 0;
  }

  /** Nitro hanya untuk lurusan yang masih panjang, tanpa mobil yang menghalangi di depan. */
  private wantsNitro(from: number, speed: number, ahead: number): boolean {
    if (this.nitroPause > 0 || this.nerves.slipping) return false;
    if (this.car.nitroCharge < (this.nitro ? 0.02 : NITRO_READY)) return false;
    const n = this.track.samples.length;
    const sight = this.nitro ? ahead : Math.round((speed * NITRO_SIGHT_S * n) / this.track.lapLength);
    if (this.track.control[(from + ahead) % n] < 1 || this.track.control[(from + sight) % n] < 1) return false;
    if (this.sharpestBend(from, sight) > (this.nitro ? NITRO_BEND.hold : NITRO_BEND.start)) return false;
    const room = Math.min(speedLimitAt(this.track, from, this.fullSend), this.planner.speedCap) - speed;
    return room > (this.nitro ? NITRO_ROOM.hold : NITRO_ROOM.start);
  }

  /** Jarak titik bidik setir, dalam sampel lintasan: makin kencang makin jauh. */
  private lookAhead(speed: number): number {
    const metres = LOOK_BASE_M + Math.max(0, speed) * LOOK_SECONDS;
    return Math.round((metres / this.track.lapLength) * this.track.samples.length);
  }

  private drive(here: RoadPosition): InputState {
    const p = this.car.group.position;
    const n = this.track.samples.length;
    const speed = this.car.forwardSpeed();

    // Pure pursuit: bidik titik di depan (sedikit lebih jauh saat kencang)...
    const aimIdx = (here.index + this.lookAhead(speed)) % n;
    const aimTan = this.track.tangents[aimIdx];
    const aimCenter = this.track.samples[aimIdx];
    const { lane, speedCap } = this.planner;
    const aim = { x: aimCenter.x + aimTan.z * lane, z: aimCenter.z - aimTan.x * lane };
    const f = this.car.forwardDir();
    const dx = aim.x - p.x;
    const dz = aim.z - p.z;
    const headingError = Math.atan2(f.z * dx - f.x * dz, f.x * dx + f.z * dz);

    const curvature = (PURSUIT_GAIN * 2 * Math.sin(headingError)) / Math.max(1, Math.hypot(dx, dz));

    // ...plus koreksi cross-track (ala Stanley): tarik ke jalur target, supaya
    // tidak memotong tikungan tajam lalu menabrak dinding dalam
    const crossTrack = here.offset - lane;

    if (this.backingOff > 0) {
      // Mundur sambil membanting setir ke arah sebaliknya: hidungnya berayun menghadap jalan lagi
      return { steer: -Math.sign(headingError), throttle: 0, brake: 1, handbrake: false, nitro: false, lookBack: false };
    }

    const target = Math.min(this.cruise, speedCap);
    return {
      steer: THREE.MathUtils.clamp(this.car.steerFor(curvature, this.track.grip) - crossTrack * CROSS_TRACK_GAIN, -1, 1),
      throttle: speed < target ? 1 : 0,
      brake: speed > target + 1.5 ? 0.9 : 0,
      handbrake: false,
      nitro: this.nitro,
      lookBack: false,
    };
  }

  /** Jalur tujuan, tapi tidak di sisi dalam tikungan tajam: di hairpin sisi itu berujung di dinding. */
  private fitLane(lane: number, from: number, ahead: number): number {
    const inside = this.sharpestBend(from, ahead, Math.sign(lane));
    return lane * (1 - THREE.MathUtils.smoothstep(inside, 1 / 30, 1 / 12));
  }

  /**
   * Lengkungan tertajam (1/m) dalam `ahead` sampel ke depan.
   * @param side hanya hitung tikungan ke kiri (1) atau kanan (-1); 0 = dua-duanya
   */
  private sharpestBend(from: number, ahead: number, side = 0): number {
    const n = this.track.samples.length;
    const perMetre = 1 / (CURVATURE_SPAN * (this.track.lapLength / n));
    let sharpest = 0;
    for (let k = 0; k <= ahead; k += 2) {
      const bend = this.track.curvatureAt((from + k) % n) * perMetre;
      sharpest = Math.max(sharpest, side === 0 ? Math.abs(bend) : bend * side);
    }
    return sharpest;
  }

  /** Hidung menghadap tembok & nyaris diam: maju tidak mungkin, jadi mundur sebentar. */
  private leaveWall(dt: number, here: RoadPosition): void {
    this.backingOff = Math.max(0, this.backingOff - dt);
    if (this.backingOff > 0) return;
    const facing = this.car.forwardDir().dot(this.track.tangents[here.index]);
    const stuck = Math.abs(this.car.forwardSpeed()) < 1.5 && facing < 0.8;
    this.pinned = stuck ? this.pinned + dt : 0;
    if (this.pinned < BACK_OFF_AFTER_S) return;
    this.pinned = 0;
    this.backingOff = BACK_OFF_S;
  }

  /**
   * Macet = kemajuan di lintasan hampir nol dalam satu jendela waktu (nyangkut di dinding,
   * terbalik, atau merayap terjepit). Kecepatan saja tidak cukup: mobil bisa merayap
   * pelan menggesek dinding tanpa pernah benar-benar berhenti.
   */
  private unstick(dt: number, traffic: readonly Car[]): void {
    this.stallWindow += dt;
    if (this.stallWindow < STALL_WINDOW_S) return;
    const progress = this.totalProgress();
    const advancedM = (progress - this.stallRef) * this.track.lapLength;
    if (advancedM < STALL_MIN_ADVANCE_M) {
      this.car.reset(traffic);
      this.planner.startAt(locate(this.track, this.car.group.position).offset);
    }
    this.stallRef = this.totalProgress();
    this.stallWindow = 0;
  }
}
