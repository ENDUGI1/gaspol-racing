import * as THREE from 'three';
import type { CarPreset } from './carPresets';
import { CAR_FLOOR_Y, CAR_TUNING } from './carTuning';
import { contactShadowTexture, liveryTexture } from '../world/textures';
import { carBody, type CarBody } from './body';
import { Cockpit } from './Cockpit';
import { createFinish, type CarFinish } from './carPaint';

const W = CAR_TUNING.wheel;
// Seberapa condong bodi per m/s² (rad)
const ROLL = 0.0024;
const PITCH = 0.0022;
const MAX_LEAN = 0.075;

/** Data per-frame yang dibutuhkan tampilan dari sisi fisika. */
const CONTACT_SHADOW = 0.62;

export interface CarPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  steer: number;
  forwardSpeed: number;
  suspensionLength: (wheel: number) => number;
  braking: boolean;
  /** Lama melayang (detik); 0 = menapak. */
  airTime: number;
  /** Percepatan (m/s²) ke kiri & ke depan: membuat bodi oleng dan mengangguk. */
  accelLeft: number;
  accelForward: number;
}

/**
 * Semua yang terlihat dari sebuah mobil: bodi yang condong mengikuti gaya,
 * roda yang berputar & belok, interior kokpit, lampu rem, dan penyok.
 * Tidak tahu apa-apa soal fisika — hanya menerima pose tiap frame.
 */
export class CarVisual {
  readonly group = new THREE.Group();

  /** Pose terakhir yang ditampilkan, untuk direkam tayangan ulang. */
  readonly shown = { steer: 0, forwardSpeed: 0, suspension: W.restLength as number, braking: false, airTime: 0, accelLeft: 0, accelForward: 0 };

  private wheelHolders: THREE.Object3D[] = [];
  private wheelSpinners: THREE.Object3D[] = [];
  /** Bodi di atas suspensi; disembunyikan di kamera kokpit. */
  private readonly shell = new THREE.Group();
  private hubLift = 0;
  private readonly cockpit: Cockpit;
  private readonly finish: CarFinish;
  private readonly exhaust: THREE.Vector3;
  private brakeGlow = 0;
  private readonly contactShadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  private bodyMesh: THREE.Mesh | null = null;
  private bodyOrig: Float32Array | null = null;
  private damageLevel = 0;

  constructor(preset: CarPreset) {
    this.finish = createFinish(preset.color, preset.accent, liveryTexture(preset.livery, preset.accent));
    const body = carBody(preset.body);
    this.exhaust = body.exhaust;
    this.buildBody(body);
    this.buildWheels(body);
    this.cockpit = new Cockpit(preset.color);
    this.cockpit.group.visible = false;
    this.group.add(this.cockpit.group);
    this.contactShadow = this.buildContactShadow();
  }

  /** Ujung knalpot di dunia; side = 1 kiri, -1 kanan. */
  exhaustWorld(side: 1 | -1): THREE.Vector3 {
    const { x, y, z } = this.exhaust;
    return this.group.localToWorld(new THREE.Vector3(x * side, y + CAR_FLOOR_Y, z));
  }

  setPaint(color: number): void { this.finish.setPaint(color); }
  setMirror(view: THREE.Texture | null): void { this.cockpit.setMirror(view); }
  setNight(on: boolean): void { this.finish.setNight(on); }

  /** Terapkan pose hasil interpolasi fisika + animasi roda. */
  sync(pose: CarPose, dt: number): void {
    this.group.position.copy(pose.position);
    this.group.quaternion.copy(pose.quaternion);
    const { steer, forwardSpeed, braking, airTime, accelLeft, accelForward } = pose;
    const suspension = [0, 1, 2, 3].reduce((sum, i) => sum + pose.suspensionLength(i), 0) / 4;
    Object.assign(this.shown, { steer, forwardSpeed, suspension, braking, airTime, accelLeft, accelForward });

    const spin = (pose.forwardSpeed / W.radius) * dt;
    for (let i = 0; i < this.wheelHolders.length; i++) {
      const targetY = W.y - pose.suspensionLength(i) + this.hubLift;
      // Redam gerak visual roda biar nggak ikut bergetar
      this.wheelHolders[i].position.y += (targetY - this.wheelHolders[i].position.y) * Math.min(1, dt * 20);
      if (i < 2) this.wheelHolders[i].rotation.y = pose.steer;
      this.wheelSpinners[i].rotation.x += spin;
    }
    const lean = 1 - Math.exp(-9 * dt);
    const limit = (v: number) => THREE.MathUtils.clamp(v, -MAX_LEAN, MAX_LEAN);
    this.shell.rotation.z += (limit(pose.accelLeft * ROLL) - this.shell.rotation.z) * lean;
    this.shell.rotation.x += (limit(-pose.accelForward * PITCH) - this.shell.rotation.x) * lean;
    if (this.cockpit.group.visible) this.cockpit.update(pose.steer, pose.forwardSpeed);

    this.brakeGlow += ((pose.braking ? 1 : 0) - this.brakeGlow) * Math.min(1, dt * 18);
    this.finish.setBrake(this.brakeGlow);
    // Bayangan kolong ikut badan mobil, jadi harus hilang begitu roda lepas dari aspal
    this.contactShadow.material.opacity = CONTACT_SHADOW * Math.max(0, 1 - pose.airTime * 9);
  }

  /** Kamera kokpit: sembunyikan bodi luar, tampilkan dashboard + setir. */
  setFirstPerson(on: boolean): void {
    this.shell.visible = !on;
    this.cockpit.group.visible = on;
  }

  /** Penyok saat tabrakan keras (kumulatif, maksimal 1.0): bodi di sekitar satu titik terdorong ke dalam. */
  applyDamage(intensity: number): void {
    if (!this.bodyMesh || this.damageLevel >= 1) return;
    this.damageLevel = Math.min(1, this.damageLevel + intensity * 0.45);
    const geometry = this.bodyMesh.geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const center = box.getCenter(new THREE.Vector3());
    const length = box.getSize(new THREE.Vector3()).length();
    const attr = geometry.getAttribute('position');
    const dent = new THREE.Vector3().fromBufferAttribute(attr, Math.floor(Math.random() * attr.count));
    const radius = length * 0.24;
    const depth = length * 0.05 * intensity;

    // Pergeseran hanya bergantung pada posisi, jadi segitiga yang bersebelahan tidak pernah sobek
    const v = new THREE.Vector3();
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i);
      const falloff = 1 - v.distanceTo(dent) / radius;
      if (falloff <= 0) continue;
      const crumple = 0.65 + 0.35 * Math.sin(v.x * 23 + v.y * 31 + v.z * 17);
      v.addScaledVector(center.clone().sub(v).normalize(), depth * falloff * crumple);
      attr.setXYZ(i, v.x, v.y, v.z);
    }
    attr.needsUpdate = true;
    geometry.computeVertexNormals();
  }

  repair(): void {
    if (this.damageLevel === 0 || !this.bodyMesh || !this.bodyOrig) return;
    this.damageLevel = 0;
    const attr = this.bodyMesh.geometry.getAttribute('position');
    (attr.array as Float32Array).set(this.bodyOrig);
    attr.needsUpdate = true;
    this.bodyMesh.geometry.computeVertexNormals();
  }

  // ---------- Pembangun ----------

  private buildBody({ parts }: CarBody): void {
    for (const [role, geometry] of parts) {
      const mesh = new THREE.Mesh(role === 'paint' ? geometry.clone() : geometry, this.finish.material(role));
      mesh.castShadow = role !== 'livery';
      this.shell.add(mesh);
      if (role !== 'paint') continue;
      // Bodi cat punya geometri sendiri: penyok satu mobil tidak menular ke kembarannya
      this.bodyMesh = mesh;
      this.bodyOrig = new Float32Array(mesh.geometry.getAttribute('position').array);
    }
    this.shell.position.y = CAR_FLOOR_Y;
    this.group.add(this.shell);
  }

  private buildWheels({ frontWheel, rearWheel, wheelRadius }: CarBody): void {
    this.hubLift = wheelRadius - W.radius;
    for (const [x, z] of [[-W.x, W.z], [W.x, W.z], [-W.x, -W.z], [W.x, -W.z]]) {
      const holder = new THREE.Object3D();
      holder.position.set(x, CAR_FLOOR_Y + wheelRadius, z);
      const spinner = new THREE.Object3D();
      const face = new THREE.Object3D();
      face.rotation.y = x < 0 ? Math.PI : 0; // sisi velg selalu menghadap keluar
      for (const [role, geometry] of z > 0 ? frontWheel : rearWheel) {
        const mesh = new THREE.Mesh(geometry, this.finish.material(role));
        mesh.castShadow = role === 'rubber';
        face.add(mesh);
      }
      spinner.add(face);
      holder.add(spinner);
      this.group.add(holder);
      this.wheelHolders.push(holder);
      this.wheelSpinners.push(spinner);
    }
  }

  /** Bayangan lembut di kolong: membuat mobil terasa menapak walau shadow map mati. */
  private buildContactShadow(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 5.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: contactShadowTexture(), color: 0x000000, transparent: true, opacity: CONTACT_SHADOW, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24,
      })
    );
    shadow.position.y = CAR_FLOOR_Y + 0.03;
    this.group.add(shadow);
    return shadow;
  }
}
