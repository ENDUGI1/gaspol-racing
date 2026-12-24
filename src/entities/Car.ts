import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { InputState } from '../ui/input';
import type { TrackData } from '../world/TrackData';
import type { CarPreset } from './carPresets';
import { CAR_TUNING as CFG } from './carTuning';
import { CarVisual } from './CarVisual';
import { DriftController, type DriftForces } from './DriftController';
import { Gearbox } from './Gearbox';

export interface Surface { onGrass: boolean; gripMul: number; slipstream?: boolean }
export interface Spawn { pos: THREE.Vector3; yaw: number }

const FORWARD = new THREE.Vector3(0, 0, 1);
const RIGHT = new THREE.Vector3(-1, 0, 0);
const WHEELBASE = CFG.wheel.z * 2;
const REAR_WHEELS = [2, 3] as const;
const TICK_RATE = 60;
/** Di kecepatan tinggi roda nyaris tidak berbelok; dibesarkan di tampilan supaya terlihat. */
const VISIBLE_STEER = 0.24;

/** Keadaan gerak mobil di awal satu tick fisika. */
interface Motion {
  forward: THREE.Vector3;
  forwardSpeed: number;
  speed: number;
  slipAngle: number;
  /** Jumlah roda yang menapak. */
  contacts: number;
  grounded: boolean;
}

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
  flippedTime = 0;    // detik dalam keadaan terbalik
  boostTime = 0;      // sisa durasi drift boost (detik)
  airTime = 0;        // lama melayang saat ini (detik)

  private controller: RAPIER.DynamicRayCastVehicleController;
  private track: TrackData;
  private readonly drift: DriftController;
  private readonly gearbox = new Gearbox();
  private readonly mass: number;
  private steerInput = 0; // -1..1, sudah dihaluskan
  private steer = 0;      // sudut roda depan (rad)
  private throttleSmooth = 0;
  private braking = false;
  private kickLeft = 0;
  private miniTurboFired = false;
  private landedAfter = 0;
  private nitroStarted = false;
  private prevPos = new THREE.Vector3();
  private currPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private currQuat = new THREE.Quaternion();
  private lastVel = new THREE.Vector3();
  private crashIntensity = 0;
  private accel = new THREE.Vector3(); // m/s², diratakan

  constructor(world: RAPIER.World, scene: THREE.Scene, track: TrackData, preset: CarPreset, spawn?: Spawn) {
    this.track = track;
    this.preset = preset;
    this.drift = new DriftController(preset.driftMul ?? 1);
    const start = spawn?.pos ?? track.startPos;
    const yaw = spawn?.yaw ?? track.startYaw;

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(start.x, start.y, start.z)
        .setRotation(yawQuat(yaw))
        .setLinearDamping(0.02)
        .setAngularDamping(0.6)
        .setCanSleep(false)
    );
    const h = CFG.chassisHalf;
    // Collider digeser ke bawah -> titik berat rendah, susah terguling
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(0, -0.12, 0).setDensity(CFG.density).setFriction(0.4),
      this.body
    );

    this.mass = this.body.mass();
    this.controller = createVehicleController(world, this.body);
    this.visual = new CarVisual(preset);
    scene.add(this.visual.group);
    this.snapTransforms();
  }

  get group(): THREE.Group { return this.visual.group; }
  get steerAngle(): number { return this.steer; }
  get drifting(): boolean { return this.drift.active; }
  /** Lama drift yang sedang berjalan (detik). */
  get driftTime(): number { return this.drift.time; }
  get boosting(): boolean { return this.nitroActive || this.boostTime > 0; }

  // ---------- Kueri ----------

  forwardDir(): THREE.Vector3 { return this.localDir(FORWARD); }
  rightDir(): THREE.Vector3 { return this.localDir(RIGHT); }

  forwardSpeed(): number { return this.velocityAlong(this.forwardDir()); }

  /** Input setir (-1..1) untuk menempuh lengkungan jalur ini (1/m, + = kiri) — dipakai AI. */
  steerFor(curvature: number, surfaceGrip: number): number {
    const limit = steerLimit(Math.abs(this.forwardSpeed()), this.preset.gripMul * surfaceGrip);
    return THREE.MathUtils.clamp(Math.atan(WHEELBASE * curvature) / limit, -1, 1);
  }

  /** Kecepatan menyamping (m/s) — dasar deteksi drift. */
  lateralSlip(): number { return this.velocityAlong(this.rightDir()); }

  speedKmh(): number {
    const v = this.body.linvel();
    return Math.hypot(v.x, v.y, v.z) * 3.6;
  }

  gearInfo(): { gear: number; rpm: number } { return this.gearbox; }

  /** Posisi roda belakang (dunia) untuk asap & bekas ban. */
  rearWheelWorld(side: 0 | 1): THREE.Vector3 {
    const local = new THREE.Vector3(side === 0 ? -CFG.wheel.x : CFG.wheel.x, -0.7, -CFG.wheel.z);
    return local.applyQuaternion(this.group.quaternion).add(this.group.position);
  }

  // ---------- Simulasi (dipanggil tiap tick fisika) ----------

  update(dt: number, input: InputState, surface: Surface): void {
    const motion = this.readMotion();
    const grip = this.preset.gripMul * (this.slippery(surface) ? 0.5 : surface.gripMul);

    this.updateThrottle(dt, input);
    this.updateSteering(dt, input, motion, grip);
    const forces = this.drift.update(dt, {
      steer: this.steerInput,
      throttle: input.throttle,
      handbrake: input.handbrake,
      speed: motion.speed,
      slipAngle: motion.slipAngle,
      planted: motion.grounded && motion.forwardSpeed > 0,
      grip: surface.gripMul,
    });
    this.updateBoosts(dt, input, surface);
    this.gearbox.update(dt, Math.max(0, motion.forwardSpeed) * 3.6, this.drift.blend);

    const { engine, brake } = this.computeDrive(input, surface, motion.forwardSpeed);
    this.applyWheelForces(engine, brake, input.handbrake, surface);
    this.trackJump(dt, motion.grounded);
    if (motion.grounded) this.shapeMotion(dt, motion, forces);
    else this.fly(dt);
    this.steady(dt, motion, grip);
    this.trackFlip(dt);

    this.braking = input.brake > 0 && motion.forwardSpeed > 0.5;
    // Roda hanya menapak di jalan & ramp. Kalau kerucut terlindas dianggap tanah, satu roda mendapat
    // cengkeraman menyamping yang ngawur dan mobil melintir.
    this.controller.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
  }

  private readMotion(): Motion {
    const forward = this.forwardDir();
    const v = this.body.linvel();
    const speed = Math.hypot(v.x, v.z);
    let slipAngle = 0;
    if (speed > 3) {
      const diff = Math.atan2(forward.x, forward.z) - Math.atan2(v.x, v.z);
      slipAngle = Math.atan2(Math.sin(diff), Math.cos(diff));
    }
    let contacts = 0;
    for (let i = 0; i < 4; i++) if (this.controller.wheelIsInContact(i)) contacts++;
    return { forward, forwardSpeed: this.velocityAlong(forward), speed, slipAngle, contacts, grounded: contacts >= 2 };
  }

  private slippery(surface: Surface): boolean { return surface.onGrass && !this.preset.grassImmune; }

  private updateThrottle(dt: number, input: InputState): void {
    // Gas analog dengan ramp halus; rem langsung membatalkan sisa gas
    if (input.brake > 0) this.throttleSmooth = 0;
    this.throttleSmooth += (input.throttle - this.throttleSmooth) * Math.min(1, dt * CFG.throttleRamp);
    if (input.throttle === 0 && this.throttleSmooth < 0.03) this.throttleSmooth = 0;
    this.throttleNow = this.throttleSmooth;
  }

  /** Setir penuh selalu berarti "belok sekencang yang ban sanggup", di kecepatan berapa pun. */
  private updateSteering(dt: number, input: InputState, motion: Motion, grip: number): void {
    const fast = Math.min(1, motion.speed / 30);
    const centering = Math.abs(input.steer) < Math.abs(this.steerInput) || input.steer * this.steerInput < 0;
    const { slow, fast: quick, center } = CFG.steerRate;
    const step = (centering ? center : THREE.MathUtils.lerp(slow, quick, fast)) * dt;
    this.steerInput = THREE.MathUtils.clamp(input.steer, this.steerInput - step, this.steerInput + step);

    const gripped = this.steerInput * steerLimit(motion.speed, grip);
    // Saat drift roda depan membuka ke arah gerak (counter-steer)
    const countered = THREE.MathUtils.clamp(-motion.slipAngle, -CFG.maxSteer, CFG.maxSteer);
    this.steer = THREE.MathUtils.lerp(gripped, countered, this.drift.blend);
    this.controller.setWheelSteering(0, this.steer);
    this.controller.setWheelSteering(1, this.steer);
  }

  /** Nitro (diisi drift & slipstream) dan drift boost: keluar dari drift dengan mulus = dorongan. */
  private updateBoosts(dt: number, input: InputState, surface: Surface): void {
    const { nitro, kick, driftBoost } = CFG;
    if (this.drift.active) this.nitroCharge += dt * nitro.fromDrift;
    if (surface.slipstream) this.nitroCharge += dt * nitro.fromSlipstream;
    this.nitroCharge = Math.min(1, this.nitroCharge);

    const wasActive = this.nitroActive;
    this.nitroActive = input.nitro && this.nitroCharge > (wasActive ? 0 : nitro.minCharge);
    if (this.nitroActive) {
      if (!wasActive) {
        this.nitroStarted = true;
        this.kickLeft = kick.nitroTime;
      }
      this.nitroCharge = Math.max(0, this.nitroCharge - dt * nitro.drain);
    }

    this.boostTime = Math.max(0, this.boostTime - dt);
    const drifted = this.drift.consumeFinished();
    if (drifted >= driftBoost.minDrift && input.throttle > 0) {
      const bonus = Math.min(1, (drifted - driftBoost.minDrift) / (driftBoost.fullAt - driftBoost.minDrift));
      this.boostTime = driftBoost.baseTime + bonus * driftBoost.maxBonusTime;
      this.kickLeft = Math.max(this.kickLeft, kick.driftTime);
      this.miniTurboFired = true;
    }
  }

  /** @returns percepatan mesin (m/s²) dan gaya rem roda. */
  private computeDrive(input: InputState, surface: Surface, fwd: number): { engine: number; brake: number } {
    let engine = 0;
    let brake = 0;
    const maxSpeed = (this.boosting ? CFG.boostMaxSpeed : CFG.maxSpeed) * (this.preset.speedMul ?? 1);

    if (this.throttleSmooth > 0.01) {
      // Kuadratik: tenaga tetap padat sampai dekat kecepatan puncak
      const falloff = THREE.MathUtils.clamp(1 - (fwd / maxSpeed) ** 2, -0.4, 1);
      engine = CFG.acceleration * this.preset.engineMul * this.throttleSmooth * falloff * this.gearbox.torque;
      if (engine > 0) {
        if (this.nitroActive) engine *= CFG.nitroBoost;
        if (this.boostTime > 0) engine *= CFG.driftBoost.boost;
        if (surface.slipstream) engine *= CFG.slipstreamBoost;
      }
    } else if (input.brake > 0) {
      if (fwd > 0.5) {
        brake = CFG.brakeForce * input.brake;
      } else {
        // Sudah berhenti: tombol rem = mundur
        const falloff = THREE.MathUtils.clamp(1 + fwd / CFG.maxReverseSpeed, 0, 1);
        engine = -CFG.reverseAcceleration * input.brake * falloff;
      }
    } else {
      brake = CFG.coastDrag;
    }

    if (surface.onGrass) {
      engine *= this.preset.grassImmune ? 0.85 : CFG.grassEngineFactor;
      brake += this.preset.grassImmune ? 1 : CFG.grassDragBrake;
    }
    return { engine, brake };
  }

  private applyWheelForces(engine: number, brake: number, handbrake: boolean, surface: Surface): void {
    const frictionSlip = (this.slippery(surface) ? CFG.grassFrictionSlip : CFG.frictionSlip * surface.gripMul) * this.preset.gripMul;
    const sideGrip = 1 - this.drift.blend; // selama drift, arah gerak diatur shapeMotion
    const force = (engine * this.mass) / REAR_WHEELS.length;

    for (let i = 0; i < 4; i++) {
      const rear = i >= 2;
      const locked = handbrake && rear && !this.drift.active;
      this.controller.setWheelEngineForce(i, rear ? force : 0);
      this.controller.setWheelBrake(i, locked ? Math.max(brake, CFG.handbrakeBrake) : brake);
      this.controller.setWheelFrictionSlip(i, frictionSlip);
      this.controller.setWheelSideFrictionStiffness(i, sideGrip);
    }
  }

  /** Terapkan drift dan hentakan boost langsung ke gerak bodi. */
  private shapeMotion(dt: number, motion: Motion, forces: DriftForces): void {
    const v = this.body.linvel();
    let { x, z } = v;
    const blend = this.drift.blend;

    if (blend > 0 && motion.speed > 1) {
      const heading = Math.atan2(x, z) + forces.turnRate * dt * blend;
      const speed = Math.max(0, motion.speed - forces.drag * dt * blend);
      x = Math.sin(heading) * speed;
      z = Math.cos(heading) * speed;
      const spin = this.body.angvel();
      const yaw = THREE.MathUtils.lerp(spin.y, forces.yawRate, blend * Math.min(1, dt * 16));
      this.body.setAngvel({ x: spin.x, y: yaw, z: spin.z }, true);
    }
    if (this.kickLeft > 0) {
      this.kickLeft -= dt;
      if (motion.forwardSpeed < CFG.boostMaxSpeed) {
        x += motion.forward.x * CFG.kick.acceleration * dt;
        z += motion.forward.z * CFG.kick.acceleration * dt;
      }
    }
    this.body.setLinvel({ x, y: v.y, z }, true);
  }

  /**
   * Di udara mobil jatuh lebih cepat dari aslinya (lompatan terasa berbobot), dan moncongnya
   * menunduk mengikuti lintasan jatuhnya supaya mendarat di keempat roda.
   */
  private fly(dt: number): void {
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x, y: v.y - CFG.airGravity * dt, z: v.z }, true);

    const speed = Math.hypot(v.x, v.z);
    if (speed < 8 || this.forwardSpeed() < 0) return;
    const nose = this.forwardDir().y;
    const wanted = THREE.MathUtils.clamp(v.y / speed, -0.3, 0.2);
    const right = this.rightDir();
    const spin = this.body.angvel();
    const rolling = spin.x * right.x + spin.y * right.y + spin.z * right.z; // + = moncong naik
    const correction = ((wanted - nose) * CFG.jump.levelling - rolling) * Math.min(1, dt * 8);
    this.body.setAngvel({ x: spin.x + right.x * correction, y: spin.y + right.y * correction, z: spin.z + right.z * correction }, true);
  }

  /**
   * Jaga mobil dari putaran yang mustahil dihasilkan setirnya sendiri: disenggol dari samping, atau di puncak
   * bukit saat satu roda yang masih menggigit memutarnya seperti gasing. Selama roda belum menapak
   * semua, oleng ikut diredam; di udara moncong diluruskan ke arah gerak.
   */
  private steady(dt: number, motion: Motion, grip: number): void {
    if (this.drift.active || motion.speed < 12 || motion.forwardSpeed < 0) return;
    const planted = motion.contacts === 4;
    const spin = this.body.angvel();
    const limit = (CFG.cornerGrip * grip * (planted ? 1.6 : 1.15)) / motion.speed;
    const wanted = motion.grounded
      ? THREE.MathUtils.clamp(spin.y, -limit, limit)
      : THREE.MathUtils.clamp(-motion.slipAngle * 2.5, -1, 1);
    const yaw = (wanted - spin.y) * Math.min(1, dt * 14);
    const roll = planted ? 0 : -(spin.x * motion.forward.x + spin.z * motion.forward.z) * Math.min(1, dt * 7);
    if (yaw === 0 && roll === 0) return;
    this.body.setAngvel({ x: spin.x + motion.forward.x * roll, y: spin.y + yaw, z: spin.z + motion.forward.z * roll }, true);
  }

  /** Lompatan panjang dihargai nitro; lamanya dilaporkan sekali lewat consumeLanding(). */
  private trackJump(dt: number, grounded: boolean): void {
    if (!grounded) {
      this.airTime += dt;
      return;
    }
    if (this.airTime >= CFG.jump.minAir && this.flippedTime === 0) {
      this.landedAfter = this.airTime;
      this.nitroCharge = Math.min(1, this.nitroCharge + this.airTime * CFG.jump.nitroPerSecond);
    }
    this.airTime = 0;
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
    if (dv > 6) {
      this.crashIntensity = Math.min(1, dv / 20);
      this.drift.cancel();
    }
    else this.accel.lerp(new THREE.Vector3(v.x, v.y, v.z).sub(this.lastVel).multiplyScalar(TICK_RATE), 0.2);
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

  /** True sekali tepat saat drift boost menyala. */
  consumeMiniTurbo(): boolean {
    const fired = this.miniTurboFired;
    this.miniTurboFired = false;
    return fired;
  }

  /** Lama lompatan yang baru saja selesai (detik); 0 kalau tidak ada. Sekali baca. */
  consumeLanding(): number {
    const seconds = this.landedAfter;
    this.landedAfter = 0;
    return seconds;
  }

  // ---------- Tampilan ----------

  /** Render pakai posisi interpolasi antara dua tick fisika — kunci anti-getar. */
  visualSync(alpha: number, dt: number): void {
    const shown = this.steerInput * VISIBLE_STEER * (1 - this.drift.blend);
    this.visual.sync({
      position: new THREE.Vector3().lerpVectors(this.prevPos, this.currPos, alpha),
      quaternion: new THREE.Quaternion().slerpQuaternions(this.prevQuat, this.currQuat, alpha),
      steer: Math.abs(shown) > Math.abs(this.steer) ? shown : this.steer,
      forwardSpeed: this.forwardSpeed(),
      suspensionLength: (i) => this.controller.wheelSuspensionLength(i) ?? CFG.wheel.restLength,
      braking: this.braking,
      airTime: this.airTime,
      accelLeft: -this.accel.dot(this.rightDir()),
      accelForward: this.accel.dot(this.forwardDir()),
    }, dt);
  }

  setFirstPerson(on: boolean): void { this.visual.setFirstPerson(on); }
  applyDamage(intensity: number): void { this.visual.applyDamage(intensity); }

  // ---------- Reposisi ----------

  /** Mobil nonaktif tidak terlihat dan tidak ikut fisika (mis. patroli cadangan). */
  setActive(on: boolean): void {
    this.body.setEnabled(on);
    this.group.visible = on;
  }

  /** Langsung melaju ke depan; dipakai setelah placeAt supaya tidak mulai dari diam. */
  launch(speed: number): void {
    const f = this.forwardDir();
    this.body.setLinvel({ x: f.x * speed, y: 0, z: f.z * speed }, true);
    this.lastVel.set(f.x * speed, 0, f.z * speed);
  }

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
    this.kickLeft = 0;
    this.airTime = 0;
    this.landedAfter = 0;
    this.steerInput = 0;
    this.drift.cancel();
    this.gearbox.reset();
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

/** Sudut roda depan terbesar yang masih sanggup ditahan ban di kecepatan ini. */
function steerLimit(speed: number, grip: number): number {
  return Math.min(CFG.maxSteer, Math.atan((WHEELBASE * CFG.cornerGrip * grip) / Math.max(1, speed * speed)));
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
