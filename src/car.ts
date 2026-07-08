import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { InputState } from './input';
import type { TrackData } from './track';

// Semua parameter handling mobil dikumpulkan di sini biar gampang di-tuning
const CFG = {
  chassisHalf: { x: 0.9, y: 0.35, z: 1.8 }, // setengah dimensi bodi (lebar, tinggi, panjang)
  density: 100,
  wheel: { radius: 0.35, width: 0.3, x: 0.8, y: -0.15, z: 1.25, restLength: 0.35 },
  suspension: { stiffness: 38, compression: 2.4, relaxation: 3.2, maxTravel: 0.3, maxForce: 100000 },
  frictionSlip: 10.5,
  grassFrictionSlip: 4.5,   // cengkeraman ban di rumput
  grassEngineFactor: 0.35,  // mesin melemah di rumput
  grassDragBrake: 5,        // hambatan gulir di rumput
  engineForce: 3200,
  reverseForce: 1800,
  maxSpeed: 33,        // m/s (~120 km/h)
  maxReverseSpeed: 9,  // m/s
  brakeForce: 18,
  handbrakeForce: 40,
  maxSteer: 0.55,
  steerSpeed: 4.0, // seberapa cepat setir merespons (per detik)
};

export class Car {
  body: RAPIER.RigidBody;
  controller: RAPIER.DynamicRayCastVehicleController;
  group = new THREE.Group();
  throttleNow = 0; // untuk suara mesin
  private wheelHolders: THREE.Object3D[] = [];
  private wheelMeshes: THREE.Object3D[] = [];
  private steer = 0;
  private track: TrackData;

  constructor(world: RAPIER.World, scene: THREE.Scene, track: TrackData) {
    this.track = track;
    const start = track.startPos;
    const yaw = track.startYaw;

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setLinearDamping(0.15)
      .setAngularDamping(0.6)
      .setCanSleep(false);
    this.body = world.createRigidBody(bodyDesc);

    const h = CFG.chassisHalf;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.x, h.y, h.z).setDensity(CFG.density).setFriction(0.4),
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
      new RAPIER.Vector3(-w.x, w.y, w.z),  // depan kiri
      new RAPIER.Vector3(w.x, w.y, w.z),   // depan kanan
      new RAPIER.Vector3(-w.x, w.y, -w.z), // belakang kiri
      new RAPIER.Vector3(w.x, w.y, -w.z),  // belakang kanan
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
  }

  private buildMeshes(wheelPositions: RAPIER.Vector3[]) {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd42a2a, metalness: 0.55, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.7, roughness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.8 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xb8b8c0, metalness: 0.8, roughness: 0.3 });

    // Bodi utama
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 3.8), bodyMat);
    lower.position.y = -0.1;
    lower.castShadow = true;
    this.group.add(lower);

    // Kabin meruncing ke atas (taper manual pada vertex atas)
    const cabinGeo = new THREE.BoxGeometry(1.5, 0.55, 1.9);
    const posAttr = cabinGeo.getAttribute('position');
    for (let i = 0; i < posAttr.count; i++) {
      if (posAttr.getY(i) > 0) {
        posAttr.setX(i, posAttr.getX(i) * 0.72);
        posAttr.setZ(i, posAttr.getZ(i) * 0.72 - 0.12); // condong ke belakang
      }
    }
    cabinGeo.computeVertexNormals();
    const cabin = new THREE.Mesh(cabinGeo, glassMat);
    cabin.position.set(0, 0.4, -0.25);
    cabin.castShadow = true;
    this.group.add(cabin);

    // Spoiler belakang
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.45), darkMat);
    wing.position.set(0, 0.42, -1.72);
    wing.castShadow = true;
    this.group.add(wing);
    for (const sx of [-0.6, 0.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), darkMat);
      post.position.set(sx, 0.25, -1.72);
      this.group.add(post);
    }

    // Bumper depan-belakang
    for (const sz of [1.85, -1.85]) {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.2, 0.3), darkMat);
      bumper.position.set(0, -0.28, sz);
      this.group.add(bumper);
    }

    // Lampu depan (putih) & belakang (merah), emissive biar "menyala"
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

    // Roda: ban + pelek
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

  forwardSpeed(): number {
    const v = this.body.linvel();
    const f = this.forwardDir();
    return v.x * f.x + v.y * f.y + v.z * f.z;
  }

  forwardDir(): THREE.Vector3 {
    const q = this.body.rotation();
    return new THREE.Vector3(0, 0, 1).applyQuaternion(
      new THREE.Quaternion(q.x, q.y, q.z, q.w)
    );
  }

  update(dt: number, input: InputState, onGrass: boolean) {
    this.throttleNow = input.throttle;

    // Setir halus, dan makin kencang makin kecil sudut maksimalnya biar stabil
    const speed = Math.abs(this.forwardSpeed());
    const steerLimit = CFG.maxSteer / (1 + speed * 0.04);
    const target = input.steer * steerLimit;
    const delta = CFG.steerSpeed * dt;
    this.steer = THREE.MathUtils.clamp(target, this.steer - delta, this.steer + delta);
    this.controller.setWheelSteering(0, this.steer);
    this.controller.setWheelSteering(1, this.steer);

    // Gas / rem / mundur
    let engine = 0;
    let brake = 0;
    const fwd = this.forwardSpeed();
    if (input.throttle > 0) {
      // Gaya mesin mengecil mendekati kecepatan maksimum (batas top speed)
      const falloff = THREE.MathUtils.clamp(1 - fwd / CFG.maxSpeed, 0, 1);
      engine = CFG.engineForce * input.throttle * falloff;
    } else if (input.brake > 0) {
      if (fwd > 0.5) {
        brake = CFG.brakeForce * input.brake;
      } else {
        const falloff = THREE.MathUtils.clamp(1 + fwd / CFG.maxReverseSpeed, 0, 1);
        engine = -CFG.reverseForce * input.brake * falloff; // sudah berhenti -> mundur
      }
    }

    // Rumput: mesin loyo, ban licin, dan ada hambatan gulir
    if (onGrass) {
      engine *= CFG.grassEngineFactor;
      brake += CFG.grassDragBrake;
    }
    const slip = onGrass ? CFG.grassFrictionSlip : CFG.frictionSlip;

    for (let i = 0; i < 4; i++) {
      this.controller.setWheelEngineForce(i, i >= 2 ? engine : 0); // penggerak roda belakang
      this.controller.setWheelBrake(i, brake);
      this.controller.setWheelFrictionSlip(i, slip);
    }
    if (input.handbrake) {
      this.controller.setWheelBrake(2, CFG.handbrakeForce);
      this.controller.setWheelBrake(3, CFG.handbrakeForce);
    }

    this.controller.updateVehicle(dt);
  }

  syncVisuals(dt: number) {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.group.position.set(t.x, t.y, t.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);

    const spin = (this.forwardSpeed() / CFG.wheel.radius) * dt;
    for (let i = 0; i < 4; i++) {
      const suspLen = this.controller.wheelSuspensionLength(i) ?? CFG.wheel.restLength;
      this.wheelHolders[i].position.y = CFG.wheel.y - suspLen;
      if (i < 2) this.wheelHolders[i].rotation.y = this.steer;
      this.wheelMeshes[i].rotation.x += spin;
    }
  }

  /** Kembalikan mobil ke titik lintasan terdekat, menghadap arah lintasan */
  reset() {
    const pos = this.group.position;
    const idx = this.track.nearestIndex(pos);
    const s = this.track.samples[idx];
    const tan = this.track.tangents[idx];
    const yaw = Math.atan2(tan.x, tan.z);
    this.body.setTranslation({ x: s.x, y: s.y + 1, z: s.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  speedKmh(): number {
    const v = this.body.linvel();
    return Math.hypot(v.x, v.y, v.z) * 3.6;
  }
}
