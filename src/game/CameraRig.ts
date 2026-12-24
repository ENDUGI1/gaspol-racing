import * as THREE from 'three';
import type { Car } from '../entities/Car';
import { settings } from '../data/settings';

export const CAMERA_MODES = ['chase', 'near', 'hood', 'cockpit'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

const BASE_FOV = 65;
// Trauma-based shake: guncangan = trauma², jadi benturan kecil halus & besar terasa keras
const TRAUMA_DECAY = 1.4;   // unit trauma per detik
const SHAKE_OFFSET = 0.55;  // meter saat trauma penuh
const SHAKE_ROLL = 0.06;    // radian saat trauma penuh
const FOV_PUNCH_MAX = 12;
const FOV_PUNCH_TAU = 0.2;  // detik

const INTRO_S = 2.6;
const YAW_FOLLOW = 5.5; // seberapa cepat kamera berputar mengikuti arah gerak
const FULL_SPEED_KMH = 150; // acuan efek kecepatan
const SPEED_FOV = 17;
const BOOST_FOV = 9;
const BOOST_PULL = 1.35;    // meter mobil "lepas" dari kamera saat boost
const DRIFT_SWING = 1.1;    // meter kamera bergeser ke luar tikungan saat drift
const DRIFT_ROLL = 0.045;   // rad
const BUZZ = 0.012;         // meter getaran aspal di kecepatan puncak
const GRADE_FOLLOW = 0.7;   // seberapa jauh kamera ikut miring di tanjakan (1 = penuh, jalan jadi terasa datar)
const CHASE = {
  chase: { dist: 6.3, speedDist: 0.9, height: 2.35, aim: 0.75 },
  near: { dist: 4.7, speedDist: 0.7, height: 1.55, aim: 0.7 },
} as const;

/** Campuran arah moncong & arah gerak; saat pelan atau mundur pakai moncong saja. */
function travelHeading(car: Car): number {
  const fwd = car.forwardDir();
  const v = car.body.linvel();
  const speed = Math.hypot(v.x, v.z);
  const w = car.forwardSpeed() > 0 ? THREE.MathUtils.smoothstep(speed, 4, 12) * 0.72 : 0;
  const x = fwd.x * (1 - w) + (v.x / Math.max(speed, 1)) * w;
  const z = fwd.z * (1 - w) + (v.z / Math.max(speed, 1)) * w;
  return Math.atan2(x, z);
}

/** Noise nilai deterministik di [-1, 1] (seed per sumbu supaya sumbu independen). */
function pseudoNoise(t: number, seed: number): number {
  const x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/** Kamera pemain: chase/dekat/kap/kokpit, sapuan pembuka, guncangan & FOV dinamis. */
export class CameraRig {
  private modeIdx = 0;
  private trauma = 0;
  private shakeTime = 0;
  private fovPunch = 0;
  private speedFov = BASE_FOV;
  private yaw = 0;
  private groundY = 0;
  private grade = 0; // kemiringan jalan di bawah mobil, diratakan
  private smoothSpeed = 0;
  private introLeft = 0;
  private boostPull = 0;
  private swing = 0; // -1..1, + = drift ke kiri (kamera mengayun ke luar tikungan)

  constructor(private camera: THREE.PerspectiveCamera) {}

  get mode(): CameraMode { return CAMERA_MODES[this.modeIdx]; }
  get firstPerson(): boolean { return this.mode === 'cockpit'; }

  cycle(): CameraMode {
    this.modeIdx = (this.modeIdx + 1) % CAMERA_MODES.length;
    return this.mode;
  }

  /** Tambah trauma (0..1). Rekomendasi: senggolan 0.15, tabrakan 0.4, tabrakan keras 0.7. */
  addTrauma(amount: number): void {
    if (!settings.reduceFx) this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Lonjakan FOV sesaat (derajat) — terasa seperti hentakan akselerasi. */
  punchFov(degrees: number): void {
    if (!settings.reduceFx) this.fovPunch = Math.min(FOV_PUNCH_MAX, this.fovPunch + degrees);
  }

  /** Langsung tempatkan kamera di belakang mobil (awal sesi). */
  snapBehind(car: Car): void {
    this.introLeft = settings.reduceFx ? 0 : INTRO_S;
    const fwd = car.forwardDir();
    this.yaw = Math.atan2(fwd.x, fwd.z);
    this.groundY = car.group.position.y;
    this.grade = 0;
    this.smoothSpeed = 0;
    this.boostPull = 0;
    this.swing = 0;
    this.chase(0, car, 0, false);
  }

  update(dt: number, car: Car, speedKmh: number, opts: { lookBack: boolean }): void {
    if (this.mode === 'hood' || this.mode === 'cockpit') this.mounted(car, opts.lookBack);
    else this.chase(dt, car, speedKmh, opts.lookBack);

    this.applyShake(dt, speedKmh);
    this.introLeft = Math.max(0, this.introLeft - dt);
    this.applyFov(dt, speedKmh, car.boosting);
  }

  private mounted(car: Car, lookBack: boolean): void {
    const q = car.group.quaternion;
    // Kokpit: kursi kanan (setir kanan ala Indonesia)
    const seat = this.mode === 'hood' ? new THREE.Vector3(0, 0.85, 1.25) : new THREE.Vector3(-0.35, 1.07, -0.45);
    this.camera.position.copy(seat.applyQuaternion(q).add(car.group.position));
    const ahead = new THREE.Vector3(0, 0.8, lookBack ? -30 : 30).applyQuaternion(q).add(car.group.position);
    this.camera.lookAt(ahead);
  }

  /**
   * Kamera pengejar: rendah & dekat, jaraknya mengulur saat berakselerasi.
   * Arahnya mengikuti arah GERAK mobil (bukan moncong), jadi saat drift bodi mobil terlihat menyamping.
   */
  private chase(dt: number, car: Car, speedKmh: number, lookBack: boolean): void {
    const carPos = car.group.position;
    const shape = CHASE[this.mode === 'near' ? 'near' : 'chase'];
    const speedFrac = Math.min(1, speedKmh / FULL_SPEED_KMH);
    const calm = settings.reduceFx ? 0 : 1;

    const heading = travelHeading(car);
    const turn = Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw));
    this.yaw += turn * (1 - Math.exp(-YAW_FOLLOW * dt));

    const slip = car.drifting ? THREE.MathUtils.clamp(car.lateralSlip() / 14, -1, 1) : 0;
    this.swing += (slip * calm - this.swing) * (1 - Math.exp(-3.2 * dt));
    this.boostPull += ((car.boosting ? BOOST_PULL * calm : 0) - this.boostPull) * (1 - Math.exp(-(car.boosting ? 5 : 1.8) * dt));

    const pull = this.boostPull + THREE.MathUtils.clamp((speedKmh - this.smoothSpeed) * 0.05, -1.1, 1.3);
    this.smoothSpeed += (speedKmh - this.smoothSpeed) * (1 - Math.exp(-2.2 * dt));
    const dist = shape.dist + speedFrac * shape.speedDist + pull;
    const height = shape.height - speedFrac * 0.35; // makin kencang makin rendah: aspal terasa lebih dekat
    this.groundY += (carPos.y - this.groundY) * (1 - Math.exp(-(car.airTime > 0.1 ? 5 : 11) * dt)); // redam guncangan suspensi
    // Di udara kemiringan ditahan: kamera tidak ikut mengangguk bersama moncong mobil
    if (car.airTime === 0) this.grade += (car.forwardDir().y * GRADE_FOLLOW - this.grade) * (1 - Math.exp(-5 * dt));
    const grade = lookBack ? -this.grade : this.grade;

    // Sapuan pembuka saat lampu start: dari depan grid, memutar rendah ke belakang mobil
    const intro = THREE.MathUtils.smootherstep(this.introLeft / INTRO_S, 0, 1);
    const angle = this.yaw + intro * Math.PI * 0.86 + (lookBack ? Math.PI : 0);
    const dirX = Math.sin(angle);
    const dirZ = Math.cos(angle);
    const reach = dist * (1 - intro * 0.12);
    const side = this.swing * DRIFT_SWING;
    this.camera.position.set(
      carPos.x - dirX * reach - dirZ * side,
      this.groundY + height * (1 - intro * 0.6) - grade * reach * (1 - intro),
      carPos.z - dirZ * reach + dirX * side
    );
    const ahead = 4 * (1 - intro);
    this.camera.lookAt(carPos.x + dirX * ahead, this.groundY + shape.aim * (1 - intro * 0.7) + grade * ahead, carPos.z + dirZ * ahead);
    this.camera.rotateZ(THREE.MathUtils.clamp(turn, -0.5, 0.5) * 0.1 * calm + this.swing * DRIFT_ROLL);
  }

  /** Dipanggil SETELAH posisi dasar kamera ditulis; offset tidak menumpuk antar frame. */
  private applyShake(dt: number, speedKmh: number): void {
    this.shakeTime += dt;
    if (!settings.reduceFx) {
      const buzz = BUZZ * Math.max(0, speedKmh / FULL_SPEED_KMH - 0.55);
      this.camera.position.y += buzz * Math.sin(this.shakeTime * 71) + buzz * 0.6 * Math.sin(this.shakeTime * 113);
    }
    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY * dt);
    if (this.trauma <= 0) return;
    const shake = this.trauma * this.trauma;
    const t = this.shakeTime * 32;
    this.camera.position.x += SHAKE_OFFSET * shake * pseudoNoise(t, 1);
    this.camera.position.y += SHAKE_OFFSET * shake * pseudoNoise(t, 2);
    this.camera.rotateZ(SHAKE_ROLL * shake * pseudoNoise(t, 3));
  }

  /** FOV melebar saat ngebut / boost (halus) + punch sesaat (langsung, tidak diredam). */
  private applyFov(dt: number, speedKmh: number, boosting: boolean): void {
    const target = settings.reduceFx
      ? BASE_FOV
      : BASE_FOV + Math.min(1, speedKmh / FULL_SPEED_KMH) ** 1.4 * SPEED_FOV + (boosting ? BOOST_FOV : 0);
    this.speedFov += (target - this.speedFov) * Math.min(1, dt * (boosting ? 7 : 3.5));
    this.fovPunch *= Math.exp(-dt / FOV_PUNCH_TAU);
    if (this.fovPunch < 0.01) this.fovPunch = 0;
    const fov = this.speedFov + this.fovPunch;
    if (Math.abs(this.camera.fov - fov) <= 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

}
