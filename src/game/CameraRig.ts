import * as THREE from 'three';
import type { Car } from '../entities/Car';
import { settings } from '../data/settings';

export const CAMERA_MODES = ['chase', 'near', 'hood', 'cockpit'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

const BASE_FOV = 65;

/** Kamera yang mengikuti mobil: chase/dekat/kap/kokpit, orbit saat finish, guncangan & FOV dinamis. */
export class CameraRig {
  private modeIdx = 0;
  private shake = 0;
  private orbitAngle = 0;
  private readonly lookTarget = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) {}

  get mode(): CameraMode { return CAMERA_MODES[this.modeIdx]; }
  get firstPerson(): boolean { return this.mode === 'cockpit'; }

  cycle(): CameraMode {
    this.modeIdx = (this.modeIdx + 1) % CAMERA_MODES.length;
    return this.mode;
  }

  addShake(amount: number): void {
    if (!settings.reduceFx) this.shake = Math.min(0.5, Math.max(this.shake, amount));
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

  private applyShake(dt: number): void {
    if (this.shake <= 0.001) return;
    this.camera.position.x += (Math.random() - 0.5) * this.shake;
    this.camera.position.y += (Math.random() - 0.5) * this.shake;
    this.shake *= Math.exp(-6 * dt);
  }

  /** FOV melebar saat ngebut / boost — sensasi kecepatan. */
  private applyFov(dt: number, speedKmh: number, boosting: boolean): void {
    const target = settings.reduceFx
      ? BASE_FOV
      : BASE_FOV + Math.min(1, speedKmh / 130) * 12 + (boosting ? 6 : 0);
    if (Math.abs(this.camera.fov - target) <= 0.05) return;
    this.camera.fov += (target - this.camera.fov) * Math.min(1, dt * 5);
    this.camera.updateProjectionMatrix();
  }
}
