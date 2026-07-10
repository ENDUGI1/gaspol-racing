import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { InputState } from './input';
import type { TrackData } from './track';

// Preset mobil untuk garasi
export interface CarPreset {
  id: string;
  name: string;
  color: number;
  engineMul: number;
  gripMul: number;
}
export const CARS: CarPreset[] = [
  { id: 'merah', name: 'Garuda GT', color: 0xd42a2a, engineMul: 1.0, gripMul: 1.0 },
  { id: 'biru', name: 'Bandit Drift', color: 0x2a6bd4, engineMul: 1.12, gripMul: 0.85 },
  { id: 'kuning', name: 'Lebah Grip', color: 0xf2c14e, engineMul: 0.92, gripMul: 1.15 },
];

// Semua parameter handling mobil dikumpulkan di sini biar gampang di-tuning
const CFG = {
  chassisHalf: { x: 0.9, y: 0.35, z: 1.8 },
  density: 100,
  wheel: { radius: 0.35, width: 0.3, x: 0.8, y: -0.15, z: 1.25, restLength: 0.35 },
  // Damping dinaikkan dari versi awal untuk meredam osilasi mikro (bug getar)
  suspension: { stiffness: 32, compression: 3.2, relaxation: 4.2, maxTravel: 0.3, maxForce: 100000 },
  frictionSlip: 10.5,
  grassFrictionSlip: 4.5,
  grassEngineFactor: 0.35,
  grassDragBrake: 5,
  engineForce: 3200,
  reverseForce: 1800,
  maxSpeed: 33,        // m/s (~120 km/h)
  nitroMaxSpeed: 44,   // m/s saat nitro
  nitroBoost: 1.8,
  maxReverseSpeed: 9,
  brakeForce: 18,
  handbrakeForce: 40,
  maxSteer: 0.55,
  steerSpeed: 4.0,
};

// Batas gear (km/h) untuk fake gearbox 5-speed
const GEARS = [0, 25, 50, 75, 100, 132];

export interface Surface { onGrass: boolean; gripMul: number }

export class Car {
  body: RAPIER.RigidBody;
  controller: RAPIER.DynamicRayCastVehicleController;
  group = new THREE.Group();
  preset: CarPreset;

  throttleNow = 0;
  nitroCharge = 0;   // 0..1
  nitroActive = false;
  driftTime = 0;     // detik drift berkelanjutan
  flippedTime = 0;   // detik dalam keadaan terbalik

  private wheelHolders: THREE.Object3D[] = [];
  private wheelMeshes: THREE.Object3D[] = [];
  private cabinMesh!: THREE.Mesh;
  private bodyMesh!: THREE.Mesh;
  private bodyOrig!: Float32Array;
  private damageLevel = 0;
  private wingMeshes: THREE.Object3D[] = [];
  private cockpitGroup!: THREE.Group;
  private steeringWheel!: THREE.Object3D;
  private steer = 0;
  private track: TrackData;
  private prevPos = new THREE.Vector3();
  private currPos = new THREE.Vector3();
  private prevQuat = new THREE.Quaternion();
  private currQuat = new THREE.Quaternion();
  private lastSpeedVec = new THREE.Vector3();
  private crashIntensity = 0;

  constructor(world: RAPIER.World, scene: THREE.Scene, track: TrackData, preset: CarPreset, spawn?: { pos: THREE.Vector3; yaw: number }) {
    this.track = track;
    this.preset = preset;
    const start = spawn?.pos ?? track.startPos;
    const yaw = spawn?.yaw ?? track.startYaw;

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setLinearDamping(0.15)
      .setAngularDamping(0.6)
      .setCanSleep(false);
    this.body = world.createRigidBody(bodyDesc);

    const h = CFG.chassisHalf;
    // Collider digeser ke bawah dikit -> titik berat rendah, susah terguling
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setTranslation(0, -0.12, 0).setDensity(CFG.density).setFriction(0.4),
      this.body
    );

    this.controller = world.createVehicleController(this.body);
    // Sumbu maju mobil = +Z lokal, sumbu atas = +Y
    this.controller.setIndexForwardAxis = 2;
    this.controller.indexUpAxis = 1;

    const w = CFG.wheel;
    const suspDir = new RAPIER.Vector3(0, -1, 0);
    const axle = new RAPIER.Vector3(-1, 0, 0);
    const positions = [
      new RAPIER.Vector3(-w.x, w.y, w.z),
      new RAPIER.Vector3(w.x, w.y, w.z),
      new RAPIER.Vector3(-w.x, w.y, -w.z),
      new RAPIER.Vector3(w.x, w.y, -w.z),
    ];
    for (const pos of positions) {
      this.controller.addWheel(pos, suspDir, axle, w.restLength, w.radius);
    }
    for (let i = 0; i < 4; i++) {
      this.controller.setWheelSuspensionStiffness(i, CFG.suspension.stiffness);
      this.controller.setWheelSuspensionCompression(i, CFG.suspension.compression);
      this.controller.setWheelSuspensionRelaxation(i, CFG.suspension.relaxation);
      this.controller.setWheelMaxSuspensionTravel(i, CFG.suspension.maxTravel);
      this.controller.setWheelMaxSuspensionForce(i, CFG.suspension.maxForce);
      this.controller.setWheelFrictionSlip(i, CFG.frictionSlip);
    }

    this.buildMeshes(positions);
    scene.add(this.group);
    this.snapTransforms();
  }

  private buildMeshes(wheelPositions: RAPIER.Vector3[]) {
    const bodyMat = new THREE.MeshStandardMaterial({ color: this.preset.color, metalness: 0.55, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.7, roughness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.8 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xb8b8c0, metalness: 0.8, roughness: 0.3 });

    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 3.8, 3, 2, 4), bodyMat);
    lower.position.y = -0.1;
    lower.castShadow = true;
    this.group.add(lower);
    this.bodyMesh = lower;
    this.bodyOrig = new Float32Array(lower.geometry.getAttribute('position').array);

    // Kabin meruncing ke atas (taper manual pada vertex atas)
    const cabinGeo = new THREE.BoxGeometry(1.5, 0.55, 1.9);
    const posAttr = cabinGeo.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      if (posAttr.getY(i) > 0) {
        posAttr.setX(i, posAttr.getX(i) * 0.72);
        posAttr.setZ(i, posAttr.getZ(i) * 0.72 - 0.12);
      }
    }
    cabinGeo.computeVertexNormals();
    const cabin = new THREE.Mesh(cabinGeo, glassMat);
    cabin.position.set(0, 0.4, -0.25);
    cabin.castShadow = true;
    this.group.add(cabin);
    this.cabinMesh = cabin;

    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.45), darkMat);
    wing.position.set(0, 0.42, -1.72);
    wing.castShadow = true;
    this.group.add(wing);
    this.wingMeshes.push(wing);
    for (const sx of [-0.6, 0.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), darkMat);
      post.position.set(sx, 0.25, -1.72);
      this.group.add(post);
      this.wingMeshes.push(post);
    }

    // Interior kokpit: dashboard + setir (hanya tampil di kamera first-person)
    this.cockpitGroup = new THREE.Group();
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.35), darkMat);
    dash.position.set(0, 0.62, 0.55);
    this.cockpitGroup.add(dash);
    this.steeringWheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 8, 20), darkMat);
    const spokeGeo = new THREE.BoxGeometry(0.34, 0.03, 0.03);
    const spoke1 = new THREE.Mesh(spokeGeo, silverMat);
    const spoke2 = new THREE.Mesh(spokeGeo, silverMat);
    spoke2.rotation.z = Math.PI / 2;
    this.steeringWheel.add(rim, spoke1, spoke2);
    this.steeringWheel.position.set(-0.35, 0.62, 0.3);
    this.steeringWheel.rotation.x = -0.35; // condong seperti setir betulan
    this.cockpitGroup.add(this.steeringWheel);
    this.cockpitGroup.visible = false;
    this.group.add(this.cockpitGroup);

    for (const sz of [1.85, -1.85]) {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.2, 0.3), darkMat);
      bumper.position.set(0, -0.28, sz);
      this.group.add(bumper);
    }

    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0b0, emissiveIntensity: 0.9 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xcc1408, emissiveIntensity: 0.9 });
    for (const sx of [-0.55, 0.55]) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.06), headMat);
      head.position.set(sx, 0.02, 1.91);
      this.group.add(head);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.06), tailMat);
      tail.position.set(sx, 0.05, -1.91);
      this.group.add(tail);
    }

    const tireGeo = new THREE.CylinderGeometry(CFG.wheel.radius, CFG.wheel.radius, CFG.wheel.width, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, CFG.wheel.width + 0.03, 12);
    hubGeo.rotateZ(Math.PI / 2);
    for (const pos of wheelPositions) {
      const holder = new THREE.Object3D();
      holder.position.set(pos.x, pos.y, pos.z);
      const spinner = new THREE.Object3D();
      const tire = new THREE.Mesh(tireGeo, darkMat);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, silverMat);
      spinner.add(tire, hub);
      holder.add(spinner);
      this.group.add(holder);
      this.wheelHolders.push(holder);
      this.wheelMeshes.push(spinner);
    }
  }

  forwardDir(): THREE.Vector3 {
    const q = this.body.rotation();
    return new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  }

  rightDir(): THREE.Vector3 {
    const q = this.body.rotation();
    return new THREE.Vector3(-1, 0, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  }

  forwardSpeed(): number {
    const v = this.body.linvel();
    const f = this.forwardDir();
    return v.x * f.x + v.y * f.y + v.z * f.z;
  }

  /** Kecepatan menyamping (m/s) — dasar deteksi drift */
  lateralSlip(): number {
    const v = this.body.linvel();
    const r = this.rightDir();
    return v.x * r.x + v.y * r.y + v.z * r.z;
  }

  gearInfo(): { gear: number; rpm: number } {
    const kmh = Math.max(0, this.forwardSpeed() * 3.6);
    for (let g = 1; g < GEARS.length; g++) {
      if (kmh < GEARS[g] || g === GEARS.length - 1) {
        const lo = GEARS[g - 1];
        const hi = GEARS[g];
        return { gear: g, rpm: THREE.MathUtils.clamp((kmh - lo) / (hi - lo), 0.12, 1) };
      }
    }
    return { gear: 1, rpm: 0.12 };
  }

  update(dt: number, input: InputState, surface: Surface) {
    this.throttleNow = input.throttle;

    // Setir halus; makin kencang makin kecil sudut maksimal biar stabil
    const speed = Math.abs(this.forwardSpeed());
    const steerLimit = CFG.maxSteer / (1 + speed * 0.04);
    const target = input.steer * steerLimit;
    const delta = CFG.steerSpeed * dt;
    this.steer = THREE.MathUtils.clamp(target, this.steer - delta, this.steer + delta);
    this.controller.setWheelSteering(0, this.steer);
    this.controller.setWheelSteering(1, this.steer);

    // Drift & nitro (ambang dikalibrasi dari pengukuran: menikung normal ~0.5-1 m/s slip)
    const slip = Math.abs(this.lateralSlip());
    const drifting = slip > 1.8 && speed > 7;
    if (drifting) {
      this.driftTime += dt;
      this.nitroCharge = Math.min(1, this.nitroCharge + dt * 0.3);
    } else {
      this.driftTime = 0;
    }
    this.nitroActive = input.nitro && this.nitroCharge > 0.05;
    if (this.nitroActive) this.nitroCharge = Math.max(0, this.nitroCharge - dt * 0.4);

    // Gas / rem / mundur
    let engine = 0;
    let brake = 0;
    const fwd = this.forwardSpeed();
    const maxSpd = this.nitroActive ? CFG.nitroMaxSpeed : CFG.maxSpeed;
    if (input.throttle > 0) {
      const falloff = THREE.MathUtils.clamp(1 - fwd / maxSpd, 0, 1);
      engine = CFG.engineForce * this.preset.engineMul * input.throttle * falloff;
      if (this.nitroActive) engine *= CFG.nitroBoost;
    } else if (input.brake > 0) {
      if (fwd > 0.5) {
        brake = CFG.brakeForce * input.brake;
      } else {
        const falloff = THREE.MathUtils.clamp(1 + fwd / CFG.maxReverseSpeed, 0, 1);
        engine = -CFG.reverseForce * input.brake * falloff;
      }
    }

    if (surface.onGrass) {
      engine *= CFG.grassEngineFactor;
      brake += CFG.grassDragBrake;
    }
    const baseSlip = surface.onGrass ? CFG.grassFrictionSlip : CFG.frictionSlip * surface.gripMul;
    const frictionSlip = baseSlip * this.preset.gripMul;

    for (let i = 0; i < 4; i++) {
      this.controller.setWheelEngineForce(i, i >= 2 ? engine : 0);
      this.controller.setWheelBrake(i, brake);
      this.controller.setWheelFrictionSlip(i, frictionSlip);
    }
    if (input.handbrake) {
      // Rem tangan ala drift: ban belakang melicin + rem sedang (bukan mengunci keras
      // yang bikin mobil terguling)
      this.controller.setWheelBrake(2, 8);
      this.controller.setWheelBrake(3, 8);
      this.controller.setWheelFrictionSlip(2, frictionSlip * 0.22);
      this.controller.setWheelFrictionSlip(3, frictionSlip * 0.22);
    }

    // Deteksi terbalik (untuk auto-reset)
    const q = this.body.rotation();
    const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
    if (upY < 0.25) this.flippedTime += dt;
    else this.flippedTime = 0;

    this.controller.updateVehicle(dt);
  }

  /** Panggil SETELAH world.step(): simpan transform untuk interpolasi + deteksi tabrakan */
  postPhysics() {
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);

    // Deteksi tabrakan: perubahan kecepatan mendadak
    const v = this.body.linvel();
    const dvx = v.x - this.lastSpeedVec.x;
    const dvy = v.y - this.lastSpeedVec.y;
    const dvz = v.z - this.lastSpeedVec.z;
    const dv = Math.hypot(dvx, dvy, dvz);
    if (dv > 6) this.crashIntensity = Math.min(1, dv / 20);
    this.lastSpeedVec.set(v.x, v.y, v.z);
  }

  /** Ambil intensitas tabrakan terakhir (sekali baca, lalu 0) */
  consumeCrash(): number {
    const c = this.crashIntensity;
    this.crashIntensity = 0;
    return c;
  }

  private snapTransforms() {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.currQuat.set(r.x, r.y, r.z, r.w);
    this.prevPos.copy(this.currPos);
    this.prevQuat.copy(this.currQuat);
    this.group.position.copy(this.currPos);
    this.group.quaternion.copy(this.currQuat);
    const v = this.body.linvel();
    this.lastSpeedVec.set(v.x, v.y, v.z);
  }

  /** Render pakai posisi interpolasi antara dua tick fisika — kunci fix getar */
  visualSync(alpha: number, dt: number) {
    this.group.position.lerpVectors(this.prevPos, this.currPos, alpha);
    this.group.quaternion.slerpQuaternions(this.prevQuat, this.currQuat, alpha);

    const spin = (this.forwardSpeed() / CFG.wheel.radius) * dt;
    for (let i = 0; i < 4; i++) {
      const suspLen = this.controller.wheelSuspensionLength(i) ?? CFG.wheel.restLength;
      const targetY = CFG.wheel.y - suspLen;
      // Redam pergerakan visual roda biar nggak ikut bergetar
      this.wheelHolders[i].position.y += (targetY - this.wheelHolders[i].position.y) * Math.min(1, dt * 20);
      if (i < 2) this.wheelHolders[i].rotation.y = this.steer;
      this.wheelMeshes[i].rotation.x += spin;
    }
    this.steeringWheel.rotation.z = -this.steer * 2.5;
  }

  /** Posisi roda belakang (dunia) untuk asap & skid marks */
  rearWheelWorld(side: 0 | 1): THREE.Vector3 {
    const local = new THREE.Vector3(side === 0 ? -CFG.wheel.x : CFG.wheel.x, -0.45, -CFG.wheel.z);
    return local.applyQuaternion(this.group.quaternion).add(this.group.position);
  }

  /** Kembalikan mobil ke titik lintasan terdekat, menghadap arah lintasan */
  reset() {
    const idx = this.track.nearestIndex(this.group.position);
    const s = this.track.samples[idx];
    const tan = this.track.tangents[idx];
    const yaw = Math.atan2(tan.x, tan.z);
    this.placeAt(new THREE.Vector3(s.x, s.y + 1, s.z), yaw);
  }

  placeAt(pos: THREE.Vector3, yaw: number) {
    this.repair();
    this.body.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.snapTransforms();
  }

  speedKmh(): number {
    const v = this.body.linvel();
    return Math.hypot(v.x, v.y, v.z) * 3.6;
  }

  get steerAngle(): number { return this.steer; }

  /** Kerusakan visual: bodi penyok acak saat tabrakan keras (kumulatif, maks 1.0) */
  applyDamage(intensity: number) {
    if (this.damageLevel >= 1) return;
    this.damageLevel = Math.min(1, this.damageLevel + intensity * 0.45);
    const attr = this.bodyMesh.geometry.getAttribute('position');
    for (let i = 0; i < attr.count; i++) {
      if (Math.random() > 0.18) continue;
      attr.setXYZ(
        i,
        attr.getX(i) + (Math.random() - 0.5) * 0.13 * intensity,
        attr.getY(i) + (Math.random() - 0.5) * 0.1 * intensity,
        attr.getZ(i) + (Math.random() - 0.5) * 0.13 * intensity
      );
    }
    attr.needsUpdate = true;
    this.bodyMesh.geometry.computeVertexNormals();
  }

  /** Perbaiki bodi (dipanggil saat reset) */
  repair() {
    if (this.damageLevel === 0) return;
    this.damageLevel = 0;
    const attr = this.bodyMesh.geometry.getAttribute('position');
    (attr.array as Float32Array).set(this.bodyOrig);
    attr.needsUpdate = true;
    this.bodyMesh.geometry.computeVertexNormals();
  }

  /** Mode kamera kokpit: sembunyikan kabin/spoiler, tampilkan dashboard + setir */
  setFirstPerson(on: boolean) {
    this.cabinMesh.visible = !on;
    for (const m of this.wingMeshes) m.visible = !on;
    this.cockpitGroup.visible = on;
  }
}
