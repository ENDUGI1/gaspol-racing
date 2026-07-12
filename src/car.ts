import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { InputState } from './input';
import type { TrackData } from './track';
import { getCarModel } from './models';

// Preset mobil untuk garasi
export interface CarPreset {
  id: string;
  name: string;
  color: number;
  engineMul: number;
  gripMul: number;
  modelUrl?: string;       // model 3D (fallback prosedural kalau gagal)
  pitch?: number;          // karakter suara mesin (1 = normal)
  grassImmune?: boolean;   // offroad: kebal penalti rumput
  unlock?: 'rookie' | 'pro'; // butuh lisensi karir
}
export const CARS: CarPreset[] = [
  { id: 'merah', name: 'Garuda GT', color: 0xd42a2a, engineMul: 1.0, gripMul: 1.0, modelUrl: '/models/cars/SportsCar.obj', pitch: 1.0 },
  { id: 'biru', name: 'Bandit Drift', color: 0x2a6bd4, engineMul: 1.12, gripMul: 0.85, modelUrl: '/models/cars/SportsCar2.obj', pitch: 1.05 },
  { id: 'kuning', name: 'Lebah Grip', color: 0xf2c14e, engineMul: 0.92, gripMul: 1.15, modelUrl: '/models/cars/Taxi.obj', pitch: 0.95 },
  { id: 'hyper', name: 'Hyper F1', color: 0xd42a2a, engineMul: 1.3, gripMul: 0.88, modelUrl: '/models/kit/raceCarRed.glb', pitch: 1.22, unlock: 'pro' },
  { id: 'offroad', name: 'Rajawali 4x4', color: 0x6b7f8a, engineMul: 0.95, gripMul: 1.05, modelUrl: '/models/cars/SUV.obj', pitch: 0.85, grassImmune: true, unlock: 'rookie' },
];
// Mobil khusus bot AI
export const BOT_PRESETS: CarPreset[] = [
  { id: 'bot-cop', name: 'Polisi', color: 0x2a3f5f, engineMul: 1, gripMul: 1, modelUrl: '/models/cars/Cop.obj' },
  { id: 'bot-n1', name: 'Warga 1', color: 0x9a5fd4, engineMul: 1, gripMul: 1, modelUrl: '/models/cars/NormalCar1.obj' },
  { id: 'bot-n2', name: 'Warga 2', color: 0x3fa66b, engineMul: 1, gripMul: 1, modelUrl: '/models/cars/NormalCar2.obj' },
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

export interface Surface { onGrass: boolean; gripMul: number; slipstream?: boolean }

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
  private cabinMesh: THREE.Mesh | null = null;
  private bodyMesh: THREE.Mesh | null = null;
  private bodyOrig: Float32Array | null = null;
  private damageLevel = 0;
  private wingMeshes: THREE.Object3D[] = [];
  private cockpitGroup!: THREE.Group;
  private steeringWheel!: THREE.Object3D;
  private visualBody: THREE.Object3D | null = null; // model 3D (kalau ada)
  private modelWheels: { pivot: THREE.Object3D; isFront: boolean }[] = [];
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

    const model = this.preset.modelUrl ? getCarModel(this.preset.modelUrl) : undefined;
    if (model) this.buildFromModel(model);
    else this.buildMeshes();
    this.buildCockpit();
    scene.add(this.group);
    this.snapTransforms();
  }

  /** Pakai model 3D dari aset (Kenney) sebagai visual */
  private buildFromModel(model: import('./models').CarModel) {
    const inst = model.template.clone();
    this.visualBody = inst;
    this.group.add(inst);

    // Roda model: pivot sudah di pusat roda; order YXZ = steer (Y) lalu spin (X)
    for (const w of model.wheelNames) {
      const pivot = inst.getObjectByName(w.name);
      if (pivot) {
        pivot.rotation.order = 'YXZ';
        this.modelWheels.push({ pivot, isFront: w.isFront });
      }
    }

    // Mesh terbesar (bukan roda) = bodi -> clone geometry biar penyok per-mobil
    let biggest: THREE.Mesh | null = null;
    inst.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !/wheel/i.test(m.name)) {
        const count = (m.geometry as THREE.BufferGeometry).getAttribute('position').count;
        const best = biggest ? (biggest.geometry as THREE.BufferGeometry).getAttribute('position').count : -1;
        if (count > best) biggest = m;
      }
    });
    if (biggest) {
      const b = biggest as THREE.Mesh;
      b.geometry = (b.geometry as THREE.BufferGeometry).clone();
      this.bodyMesh = b;
      this.bodyOrig = new Float32Array((b.geometry as THREE.BufferGeometry).getAttribute('position').array);
    }

    // Model tanpa roda terpisah -> pakai roda prosedural
    if (!model.hasWheels) this.buildProceduralWheels();
  }

  private buildMeshes() {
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

    this.buildProceduralWheels();
  }

  /** Interior kokpit: dashboard + setir (hanya tampil di kamera first-person) */
  private buildCockpit() {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.8 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xb8b8c0, metalness: 0.8, roughness: 0.3 });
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
  }

  /** Roda prosedural (dipakai mobil prosedural / model tanpa node roda) */
  private buildProceduralWheels() {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.8 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xb8b8c0, metalness: 0.8, roughness: 0.3 });
    const w = CFG.wheel;
    const positions = [
      { x: -w.x, y: w.y, z: w.z }, { x: w.x, y: w.y, z: w.z },
      { x: -w.x, y: w.y, z: -w.z }, { x: w.x, y: w.y, z: -w.z },
    ];
    const tireGeo = new THREE.CylinderGeometry(w.radius, w.radius, w.width, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, w.width + 0.03, 12);
    hubGeo.rotateZ(Math.PI / 2);
    for (const pos of positions) {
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

  private throttleSmooth = 0;

  update(dt: number, input: InputState, surface: Surface) {
    // Gas dengan ramp halus (hindari sentakan on/off keyboard);
    // rem langsung membatalkan sisa gas biar respons rem instan
    if (input.brake > 0) this.throttleSmooth = 0;
    this.throttleSmooth += (input.throttle - this.throttleSmooth) * Math.min(1, dt * 7);
    if (input.throttle === 0 && this.throttleSmooth < 0.03) this.throttleSmooth = 0;
    this.throttleNow = this.throttleSmooth;

    // Setir halus; makin kencang makin kecil sudut maksimal biar stabil.
    // Balik-ke-tengah 2.2x lebih cepat dari belok — rasanya jauh lebih responsif.
    const speed = Math.abs(this.forwardSpeed());
    const steerLimit = CFG.maxSteer / (1 + speed * 0.04);
    const target = input.steer * steerLimit;
    const centering = Math.abs(target) < Math.abs(this.steer);
    const delta = CFG.steerSpeed * dt * (centering ? 2.2 : 1);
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
    if (this.throttleSmooth > 0.01) {
      const falloff = THREE.MathUtils.clamp(1 - fwd / maxSpd, 0, 1);
      engine = CFG.engineForce * this.preset.engineMul * this.throttleSmooth * falloff;
      if (this.nitroActive) engine *= CFG.nitroBoost;
      if (surface.slipstream) engine *= 1.25; // drafting di belakang lawan
    } else if (input.brake > 0) {
      if (fwd > 0.5) {
        brake = CFG.brakeForce * input.brake;
      } else {
        const falloff = THREE.MathUtils.clamp(1 + fwd / CFG.maxReverseSpeed, 0, 1);
        engine = -CFG.reverseForce * input.brake * falloff;
      }
    }

    // Offroad (grassImmune) hanya kena penalti ringan di rumput
    const grassHit = surface.onGrass && !this.preset.grassImmune;
    if (surface.onGrass) {
      engine *= this.preset.grassImmune ? 0.85 : CFG.grassEngineFactor;
      brake += this.preset.grassImmune ? 1 : CFG.grassDragBrake;
    }
    const baseSlip = grassHit ? CFG.grassFrictionSlip : CFG.frictionSlip * surface.gripMul;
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

    // Stability assist ringan: redam putaran liar (spin-out) saat slip parah,
    // TAPI jangan ganggu drift yang disengaja (rem tangan)
    if (slip > 3.2 && !input.handbrake && speed > 8) {
      const av = this.body.angvel();
      this.body.setAngvel({ x: av.x, y: av.y * (1 - Math.min(0.35, dt * 4)), z: av.z }, true);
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
    for (let i = 0; i < this.wheelHolders.length; i++) {
      const suspLen = this.controller.wheelSuspensionLength(i) ?? CFG.wheel.restLength;
      const targetY = CFG.wheel.y - suspLen;
      // Redam pergerakan visual roda biar nggak ikut bergetar
      this.wheelHolders[i].position.y += (targetY - this.wheelHolders[i].position.y) * Math.min(1, dt * 20);
      if (i < 2) this.wheelHolders[i].rotation.y = this.steer;
      this.wheelMeshes[i].rotation.x += spin;
    }
    // Roda dari model 3D: spin semua, steer hanya roda depan (order YXZ)
    for (const w of this.modelWheels) {
      w.pivot.rotation.x += spin;
      if (w.isFront) w.pivot.rotation.y = this.steer;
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
    if (!this.bodyMesh || this.damageLevel >= 1) return;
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
    if (this.damageLevel === 0 || !this.bodyMesh || !this.bodyOrig) return;
    this.damageLevel = 0;
    const attr = this.bodyMesh.geometry.getAttribute('position');
    (attr.array as Float32Array).set(this.bodyOrig);
    attr.needsUpdate = true;
    this.bodyMesh.geometry.computeVertexNormals();
  }

  /** Mode kamera kokpit: sembunyikan bodi, tampilkan dashboard + setir */
  setFirstPerson(on: boolean) {
    if (this.visualBody) this.visualBody.visible = !on;
    if (this.cabinMesh) this.cabinMesh.visible = !on;
    for (const m of this.wingMeshes) m.visible = !on;
    this.cockpitGroup.visible = on;
  }
}
