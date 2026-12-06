import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { InputState } from '../ui/input';
import type { TrackData } from '../world/TrackData';
import type { CarPreset } from './carPresets';
import { CAR_TUNING as CFG, GEAR_LIMITS } from './carTuning';
import { CarVisual } from './CarVisual';

export interface Surface { onGrass: boolean; gripMul: number; slipstream?: boolean }
export interface Spawn { pos: THREE.Vector3; yaw: number }

const FORWARD = new THREE.Vector3(0, 0, 1);
const RIGHT = new THREE.Vector3(-1, 0, 0);

/**
 * Mobil = fisika kendaraan Rapier (raycast vehicle) + satu CarVisual.
 * Kelas ini memutuskan gaya mesin/rem/setir; tampilan didelegasikan.
 */
export class Car {
  readonly body: RAPIER.RigidBody;
  readonly preset: CarPreset;
  readonly visual: CarVisual;

  throttleNow = 0;
  nitroCharge = 0;    // 0..1
  nitroActive = false;
  driftTime = 0;      // detik drift berkelanjutan
  flippedTime = 0;    // detik dalam keadaan terbalik
  boostTime = 0;      // sisa durasi mini-turbo (detik)

  private controller: RAPIER.DynamicRayCastVehicleController;
  private track: TrackData;
  private steer = 0;
  private throttleSmooth = 0;
  private braking = false;
  private handbrakeDrift = 0; // durasi drift selama rem tangan ditahan
  private miniTurboFired = false;
  private nitroStarted = false;
  private prevPos = new THREE.Vector3();
  private currPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private currQuat = new THREE.Quaternion();
  private lastVel = new THREE.Vector3();
  private crashIntensity = 0;

  constructor(world: RAPIER.World, scene: THREE.Scene, track: TrackData, preset: CarPreset, spawn?: Spawn) {
    this.track = track;
    this.preset = preset;
    const start = spawn?.pos ?? track.startPos;
    const yaw = spawn?.yaw ?? track.startYaw;

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(start.x, start.y, start.z)
        .setRotation(yawQuat(yaw))
        .setLinearDamping(0.15)
        .setAngularDamping(0.6)
        .setCanSleep(false)
    );
    const h = CFG.chassisHalf;
    // Collider digeser ke bawah -> titik berat rendah, susah terguling
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(0, -0.12, 0).setDensity(CFG.density).setFriction(0.4),
      this.body
    );

    this.controller = createVehicleController(world, this.body);
    this.visual = new CarVisual(preset);
    scene.add(this.visual.group);
    this.snapTransforms();
  }

  get group(): THREE.Group { return this.visual.group; }
  get steerAngle(): number { return this.steer; }

  // ---------- Kueri ----------

  forwardDir(): THREE.Vector3 { return this.localDir(FORWARD); }
  rightDir(): THREE.Vector3 { return this.localDir(RIGHT); }

  forwardSpeed(): number { return this.velocityAlong(this.forwardDir()); }

  /** Kecepatan menyamping (m/s) — dasar deteksi drift. */
  lateralSlip(): number { return this.velocityAlong(this.rightDir()); }

  speedKmh(): number {
    const v = this.body.linvel();
    return Math.hypot(v.x, v.y, v.z) * 3.6;
  }

  gearInfo(): { gear: number; rpm: number } {
    const kmh = Math.max(0, this.forwardSpeed() * 3.6);
    for (let g = 1; g < GEAR_LIMITS.length; g++) {
      if (kmh < GEAR_LIMITS[g] || g === GEAR_LIMITS.length - 1) {
        const lo = GEAR_LIMITS[g - 1];
        const hi = GEAR_LIMITS[g];
        return { gear: g, rpm: THREE.MathUtils.clamp((kmh - lo) / (hi - lo), 0.12, 1) };
      }
    }
    return { gear: 1, rpm: 0.12 };
  }

  /** Posisi roda belakang (dunia) untuk asap & bekas ban. */
  rearWheelWorld(side: 0 | 1): THREE.Vector3 {
    const local = new THREE.Vector3(side === 0 ? -CFG.wheel.x : CFG.wheel.x, -0.45, -CFG.wheel.z);
    return local.applyQuaternion(this.group.quaternion).add(this.group.position);
  }

  // ---------- Simulasi (dipanggil tiap tick fisika) ----------

  update(dt: number, input: InputState, surface: Surface): void {
    const speed = Math.abs(this.forwardSpeed());
    const slip = Math.abs(this.lateralSlip());

    this.updateThrottle(dt, input);
    this.updateSteering(dt, input, speed);
    this.updateDriftAndNitro(dt, input, speed, slip);
    this.updateMiniTurbo(dt, input, speed);

    const { engine, brake } = this.computeDrive(input, surface);
    this.applyWheelForces(engine, brake, input.handbrake, surface);
    this.stabilityAssist(dt, input, speed, slip);
    this.trackFlip(dt);

    this.braking = input.brake > 0 && this.forwardSpeed() > 0.5;
    this.controller.updateVehicle(dt);
  }

  private updateThrottle(dt: number, input: InputState): void {
    // Gas analog dengan ramp halus; rem langsung membatalkan sisa gas
    if (input.brake > 0) this.throttleSmooth = 0;
    this.throttleSmooth += (input.throttle - this.throttleSmooth) * Math.min(1, dt * CFG.throttleRamp);
    if (input.throttle === 0 && this.throttleSmooth < 0.03) this.throttleSmooth = 0;
    this.throttleNow = this.throttleSmooth;
  }

  private updateSteering(dt: number, input: InputState, speed: number): void {
    // Makin kencang makin kecil sudut maksimal biar stabil
    const steerLimit = CFG.maxSteer / (1 + speed * 0.04);
    const target = input.steer * steerLimit;
    const centering = Math.abs(target) < Math.abs(this.steer);
    const delta = CFG.steerSpeed * dt * (centering ? CFG.steerCenteringMul : 1);
    this.steer = THREE.MathUtils.clamp(target, this.steer - delta, this.steer + delta);
    this.controller.setWheelSteering(0, this.steer);
    this.controller.setWheelSteering(1, this.steer);
  }

  private updateDriftAndNitro(dt: number, input: InputState, speed: number, slip: number): void {
    const drifting = slip > CFG.driftSlipThreshold && speed > 7;
    if (drifting) {
      this.driftTime += dt;
      this.nitroCharge = Math.min(1, this.nitroCharge + dt * 0.3);
    } else {
      this.driftTime = 0;
    }
    const wasActive = this.nitroActive;
    this.nitroActive = input.nitro && this.nitroCharge > 0.05;
    if (this.nitroActive && !wasActive) this.nitroStarted = true;
    if (this.nitroActive) this.nitroCharge = Math.max(0, this.nitroCharge - dt * 0.4);
  }

  /** Mini-turbo ala kart: drift dengan rem tangan cukup lama, lepas -> dorongan singkat. */
  private updateMiniTurbo(dt: number, input: InputState, speed: number): void {
    const mt = CFG.miniTurbo;
    if (input.handbrake) {
      if (this.driftTime > 0) this.handbrakeDrift += dt;
    } else {
      if (this.handbrakeDrift >= mt.minDrift && speed > 8) {
        const bonus = Math.min(1, (this.handbrakeDrift - mt.minDrift) / 1.5);
        this.boostTime = mt.baseTime + bonus * mt.maxBonusTime;
        this.miniTurboFired = true;
      }
      this.handbrakeDrift = 0;
    }
    this.boostTime = Math.max(0, this.boostTime - dt);
  }

  private computeDrive(input: InputState, surface: Surface): { engine: number; brake: number } {
    let engine = 0;
    let brake = 0;
    const fwd = this.forwardSpeed();
    const boosting = this.boostTime > 0;
    const maxSpd = this.nitroActive || boosting ? CFG.nitroMaxSpeed : CFG.maxSpeed;

    if (this.throttleSmooth > 0.01) {
      const falloff = THREE.MathUtils.clamp(1 - fwd / maxSpd, 0, 1);
      engine = CFG.engineForce * this.preset.engineMul * this.throttleSmooth * falloff;
      if (this.nitroActive) engine *= CFG.nitroBoost;
      if (boosting) engine *= CFG.miniTurbo.boost;
      if (surface.slipstream) engine *= CFG.slipstreamBoost;
    } else if (input.brake > 0) {
      if (fwd > 0.5) {
        brake = CFG.brakeForce * input.brake;
      } else {
        // Sudah berhenti: tombol rem = mundur
        const falloff = THREE.MathUtils.clamp(1 + fwd / CFG.maxReverseSpeed, 0, 1);
        engine = -CFG.reverseForce * input.brake * falloff;
      }
    }

    if (surface.onGrass) {
      engine *= this.preset.grassImmune ? 0.85 : CFG.grassEngineFactor;
      brake += this.preset.grassImmune ? 1 : CFG.grassDragBrake;
    }
    return { engine, brake };
  }

  private applyWheelForces(engine: number, brake: number, handbrake: boolean, surface: Surface): void {
    const grassHit = surface.onGrass && !this.preset.grassImmune;
    const baseSlip = grassHit ? CFG.grassFrictionSlip : CFG.frictionSlip * surface.gripMul;
    const frictionSlip = baseSlip * this.preset.gripMul;

    for (let i = 0; i < 4; i++) {
      this.controller.setWheelEngineForce(i, i >= 2 ? engine : 0); // penggerak roda belakang
      this.controller.setWheelBrake(i, brake);
      this.controller.setWheelFrictionSlip(i, frictionSlip);
    }
    if (handbrake) {
      // Ban belakang melicin + rem sedang — mengunci keras bikin mobil terguling
      for (const i of [2, 3]) {
        this.controller.setWheelBrake(i, CFG.handbrakeBrake);
        this.controller.setWheelFrictionSlip(i, frictionSlip * CFG.handbrakeGrip);
      }
    }
  }

  /** Redam spin-out saat slip parah, tanpa mengganggu drift yang disengaja. */
  private stabilityAssist(dt: number, input: InputState, speed: number, slip: number): void {
    if (slip <= 3.2 || input.handbrake || speed <= 8) return;
    const av = this.body.angvel();
    this.body.setAngvel({ x: av.x, y: av.y * (1 - Math.min(0.35, dt * 4)), z: av.z }, true);
  }

  private trackFlip(dt: number): void {
    const q = this.body.rotation();
    const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
    this.flippedTime = upY < 0.25 ? this.flippedTime + dt : 0;
  }

  /** Panggil SETELAH world.step(): simpan transform untuk interpolasi + deteksi tabrakan. */
  postPhysics(): void {
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);

    // Tabrakan = perubahan kecepatan mendadak
    const v = this.body.linvel();
    const dv = Math.hypot(v.x - this.lastVel.x, v.y - this.lastVel.y, v.z - this.lastVel.z);
    if (dv > 6) this.crashIntensity = Math.min(1, dv / 20);
    this.lastVel.set(v.x, v.y, v.z);
  }

  /** Intensitas tabrakan terakhir (sekali baca, lalu 0). */
  consumeCrash(): number {
    const c = this.crashIntensity;
    this.crashIntensity = 0;
    return c;
  }

  /** True sekali tepat saat nitro mulai menyala. */
  consumeNitroStart(): boolean {
    const started = this.nitroStarted;
    this.nitroStarted = false;
    return started;
  }

  /** True sekali tepat saat mini-turbo menyala. */
  consumeMiniTurbo(): boolean {
    const fired = this.miniTurboFired;
    this.miniTurboFired = false;
    return fired;
  }

  // ---------- Tampilan ----------

  /** Render pakai posisi interpolasi antara dua tick fisika — kunci anti-getar. */
  visualSync(alpha: number, dt: number): void {
    this.visual.sync({
      position: new THREE.Vector3().lerpVectors(this.prevPos, this.currPos, alpha),
      quaternion: new THREE.Quaternion().slerpQuaternions(this.prevQuat, this.currQuat, alpha),
      steer: this.steer,
      forwardSpeed: this.forwardSpeed(),
      suspensionLength: (i) => this.controller.wheelSuspensionLength(i) ?? CFG.wheel.restLength,
      braking: this.braking,
    }, dt);
  }

  setFirstPerson(on: boolean): void { this.visual.setFirstPerson(on); }
  applyDamage(intensity: number): void { this.visual.applyDamage(intensity); }

  // ---------- Reposisi ----------

  /** Kembalikan mobil ke titik lintasan terdekat, menghadap arah lintasan. */
  reset(): void {
    const idx = this.track.nearestIndex(this.group.position);
    const s = this.track.samples[idx];
    const tan = this.track.tangents[idx];
    this.placeAt(new THREE.Vector3(s.x, s.y + 1, s.z), Math.atan2(tan.x, tan.z));
  }

  placeAt(pos: THREE.Vector3, yaw: number): void {
    this.visual.repair();
    this.body.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    this.body.setRotation(yawQuat(yaw), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.boostTime = 0;
    this.handbrakeDrift = 0;
    this.snapTransforms();
  }

  private snapTransforms(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    this.group.position.copy(this.currPos);
    this.group.quaternion.copy(this.currQuat);
    const v = this.body.linvel();
    this.lastVel.set(v.x, v.y, v.z);
  }

  private localDir(axis: THREE.Vector3): THREE.Vector3 {
    const q = this.body.rotation();
    return axis.clone().applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  }

  private velocityAlong(dir: THREE.Vector3): number {
    const v = this.body.linvel();
    return v.x * dir.x + v.y * dir.y + v.z * dir.z;
  }
}

function yawQuat(yaw: number): RAPIER.Rotation {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

function createVehicleController(world: RAPIER.World, body: RAPIER.RigidBody): RAPIER.DynamicRayCastVehicleController {
  const controller = world.createVehicleController(body);
  // Sumbu maju mobil = +Z lokal, sumbu atas = +Y (setter Rapier memang bernama begini)
  controller.setIndexForwardAxis = 2;
  controller.indexUpAxis = 1;

  const w = CFG.wheel;
  const suspDir = new RAPIER.Vector3(0, -1, 0);
  const axle = new RAPIER.Vector3(-1, 0, 0);
  const mounts = [[-w.x, w.z], [w.x, w.z], [-w.x, -w.z], [w.x, -w.z]];
  mounts.forEach(([x, z], i) => {
    controller.addWheel(new RAPIER.Vector3(x, w.y, z), suspDir, axle, w.restLength, w.radius);
    controller.setWheelSuspensionStiffness(i, CFG.suspension.stiffness);
    controller.setWheelSuspensionCompression(i, CFG.suspension.compression);
    controller.setWheelSuspensionRelaxation(i, CFG.suspension.relaxation);
    controller.setWheelMaxSuspensionTravel(i, CFG.suspension.maxTravel);
    controller.setWheelMaxSuspensionForce(i, CFG.suspension.maxForce);
    controller.setWheelFrictionSlip(i, CFG.frictionSlip);
  });
  return controller;
}
