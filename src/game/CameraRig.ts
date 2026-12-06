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
const FOV_PUNCH_MAX = 10;
const FOV_PUNCH_TAU = 0.2;  // detik

/** Noise nilai deterministik di [-1, 1] (seed per sumbu supaya sumbu independen). */
function pseudoNoise(t: number, seed: number): number {
  const x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/** Kamera yang mengikuti mobil: chase/dekat/kap/kokpit, orbit saat finish, guncangan & FOV dinamis. */
export class CameraRig {
  private modeIdx = 0;
  private trauma = 0;
  private shakeTime = 0;
  private fovPunch = 0;
  private speedFov = BASE_FOV;
  private orbitAngle = 0;
  private readonly lookTarget = new THREE.Vector3();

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
    const fwd = car.forwardDir();
    this.camera.position.copy(car.group.position).addScaledVector(fwd, -9).add(new THREE.Vector3(0, 4.5, 0));
    this.lookTarget.copy(car.group.position);
  }

  update(dt: number, car: Car, speedKmh: number, opts: { lookBack: boolean; finished: boolean }): void {
    if (opts.finished) this.orbit(dt, car);
    else if (this.mode === 'hood' || this.mode === 'cockpit') this.mounted(car, opts.lookBack);
    else this.chase(dt, car, speedKmh, opts.lookBack);

    this.applyShake(dt);
    this.applyFov(dt, speedKmh, car.nitroActive || car.boostTime > 0);
  }

  /** Replay sinematik: drone mengorbit mobil setelah finish. */
  private orbit(dt: number, car: Car): void {
    const c = car.group.position;
    this.orbitAngle += dt * 0.45;
    const desired = new THREE.Vector3(
      c.x + Math.cos(this.orbitAngle) * 11,
      c.y + 5.5,
      c.z + Math.sin(this.orbitAngle) * 11
    );
    this.camera.position.lerp(desired, Math.min(1, dt * 2.5));
    this.camera.lookAt(c);
  }

  private mounted(car: Car, lookBack: boolean): void {
    const q = car.group.quaternion;
    // Kokpit: kursi kanan (setir kanan ala Indonesia)
    const seat = this.mode === 'hood' ? new THREE.Vector3(0, 0.85, 1.25) : new THREE.Vector3(-0.35, 1.0, -0.45);
    this.camera.position.copy(seat.applyQuaternion(q).add(car.group.position));
    const ahead = new THREE.Vector3(0, 0.8, lookBack ? -30 : 30).applyQuaternion(q).add(car.group.position);
    this.camera.lookAt(ahead);
  }

  /** Kamera hidup: menjauh saat ngebut, melirik ke dalam tikungan, menatap ke depan mobil. */
  private chase(dt: number, car: Car, speedKmh: number, lookBack: boolean): void {
    const carPos = car.group.position;
    const speedFrac = Math.min(1, speedKmh / 130);
    const near = this.mode === 'near';
    const dist = (near ? 6.2 : 9) + speedFrac * 1.7;
    const height = (near ? 3.1 : 4.5) + speedFrac * 0.4;

    const fwd = car.forwardDir().setY(0);
    if (fwd.lengthSq() > 0.001) fwd.normalize();
    const left = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const dir = lookBack ? 1 : -1;

    const desired = carPos.clone()
      .addScaledVector(fwd, dir * dist)
      .addScaledVector(left, -car.steerAngle * 2.4)
      .add(new THREE.Vector3(0, height, 0));
    const k = 1 - Math.exp(-4.5 * dt);
    this.camera.position.lerp(desired, k);

    const lookAhead = carPos.clone()
      .addScaledVector(fwd, -dir * (1.5 + speedFrac * 4))
      .add(new THREE.Vector3(0, 1.5, 0));
    this.lookTarget.lerp(lookAhead, Math.min(1, k * 1.5));
    this.camera.lookAt(this.lookTarget);
  }

  /** Dipanggil SETELAH posisi dasar kamera ditulis; offset tidak menumpuk antar frame. */
  private applyShake(dt: number): void {
    this.shakeTime += dt;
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
      : BASE_FOV + Math.min(1, speedKmh / 130) * 12 + (boosting ? 6 : 0);
    this.speedFov += (target - this.speedFov) * Math.min(1, dt * 5);
    this.fovPunch *= Math.exp(-dt / FOV_PUNCH_TAU);
    if (this.fovPunch < 0.01) this.fovPunch = 0;
    const fov = this.speedFov + this.fovPunch;
    if (Math.abs(this.camera.fov - fov) <= 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

}
