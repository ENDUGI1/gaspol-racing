import * as THREE from 'three';
import type { CarPreset } from './carPresets';
import { CAR_TUNING } from './carTuning';
import { CAR_FLOOR_Y, getCarModel, type CarModel } from '../world/models';
import { contactShadowTexture } from '../world/textures';
import { Cockpit } from './Cockpit';
import { dressCar, type CarFinish } from './carPaint';

const W = CAR_TUNING.wheel;

/** Data per-frame yang dibutuhkan tampilan dari sisi fisika. */
export interface CarPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  steer: number;
  forwardSpeed: number;
  suspensionLength: (wheel: number) => number;
  braking: boolean;
}

/**
 * Semua yang terlihat dari sebuah mobil: bodi (model 3D atau prosedural),
 * roda yang berputar & belok, interior kokpit, lampu rem, dan penyok.
 * Tidak tahu apa-apa soal fisika — hanya menerima pose tiap frame.
 */
export class CarVisual {
  readonly group = new THREE.Group();

  private wheelHolders: THREE.Object3D[] = [];
  private wheelSpinners: THREE.Object3D[] = [];
  private modelWheels: { pivot: THREE.Object3D; isFront: boolean }[] = [];
  private exteriorParts: THREE.Object3D[] = []; // disembunyikan di kamera kokpit
  private readonly cockpit: Cockpit;
  private finish!: CarFinish;
  private brakeGlow = 0;

  private bodyMesh: THREE.Mesh | null = null;
  private bodyOrig: Float32Array | null = null;
  private damageLevel = 0;

  constructor(preset: CarPreset) {
    const model = preset.modelUrl ? getCarModel(preset.modelUrl) : undefined;
    if (model) this.buildFromModel(model);
    else this.buildProcedural();
    this.finish = dressCar(this.group, preset.color);
    this.cockpit = new Cockpit(preset.color);
    this.cockpit.group.visible = false;
    this.group.add(this.cockpit.group);
    this.buildContactShadow();
  }

  setPaint(color: number): void { this.finish.setPaint(color); }
  setMirror(view: THREE.Texture | null): void { this.cockpit.setMirror(view); }
  setNight(on: boolean): void { this.finish.setNight(on); }

  /** Terapkan pose hasil interpolasi fisika + animasi roda. */
  sync(pose: CarPose, dt: number): void {
    this.group.position.copy(pose.position);
    this.group.quaternion.copy(pose.quaternion);

    const spin = (pose.forwardSpeed / W.radius) * dt;
    for (let i = 0; i < this.wheelHolders.length; i++) {
      const targetY = W.y - pose.suspensionLength(i);
      // Redam gerak visual roda biar nggak ikut bergetar
      this.wheelHolders[i].position.y += (targetY - this.wheelHolders[i].position.y) * Math.min(1, dt * 20);
      if (i < 2) this.wheelHolders[i].rotation.y = pose.steer;
      this.wheelSpinners[i].rotation.x += spin;
    }
    for (const w of this.modelWheels) {
      w.pivot.rotation.x += spin;
      if (w.isFront) w.pivot.rotation.y = pose.steer;
    }
    if (this.cockpit.group.visible) this.cockpit.update(pose.steer, pose.forwardSpeed);

    this.brakeGlow += ((pose.braking ? 1 : 0) - this.brakeGlow) * Math.min(1, dt * 18);
    this.finish.setBrake(this.brakeGlow);
  }

  /** Kamera kokpit: sembunyikan bodi luar, tampilkan dashboard + setir. */
  setFirstPerson(on: boolean): void {
    for (const part of this.exteriorParts) part.visible = !on;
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

  private buildFromModel(model: CarModel): void {
    const inst = model.template.clone();
    this.group.add(inst);
    this.exteriorParts.push(inst);

    // Pivot roda sudah di pusat roda; order YXZ = belok (Y) lalu putar (X)
    for (const w of model.wheelNames) {
      const pivot = inst.getObjectByName(w.name);
      if (!pivot) continue;
      pivot.rotation.order = 'YXZ';
      this.modelWheels.push({ pivot, isFront: w.isFront });
    }

    // Mesh terbesar selain roda = bodi; clone geometrinya supaya penyok per-mobil
    let biggest: THREE.Mesh | null = null;
    let bestCount = -1;
    inst.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || /wheel/i.test(m.name)) return;
      const count = m.geometry.getAttribute('position').count;
      if (count > bestCount) { bestCount = count; biggest = m; }
    });
    if (biggest) {
      const body = biggest as THREE.Mesh;
      body.geometry = body.geometry.clone();
      this.bodyMesh = body;
      this.bodyOrig = new Float32Array(body.geometry.getAttribute('position').array);
    }

    if (!hasTailLights(inst)) this.addRainLight(inst);
    if (!model.hasWheels) this.buildProceduralWheels();
  }

  /** Mobil formula tidak punya lampu belakang di modelnya: pasang satu lampu hujan di buritan. */
  private addRainLight(model: THREE.Object3D): void {
    const box = new THREE.Box3().setFromObject(model);
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.05), namedMaterial('TailLights'));
    light.position.set(0, box.min.y + (box.max.y - box.min.y) * 0.42, box.min.z - 0.01);
    this.group.add(light);
    this.exteriorParts.push(light);
  }

  /** Bayangan lembut di kolong: membuat mobil terasa menapak walau shadow map mati. */
  private buildContactShadow(): void {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 5.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: contactShadowTexture(), color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24,
      })
    );
    shadow.position.y = CAR_FLOOR_Y + 0.03;
    this.group.add(shadow);
  }

  private buildProcedural(): void {
    const bodyMat = namedMaterial('Orange');
    const glassMat = namedMaterial('Windows');
    const darkMat = namedMaterial('Black');
    const headMat = namedMaterial('Headlights');
    const tailMat = namedMaterial('TailLights');

    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.5, 3.8, 3, 2, 4), bodyMat);
    lower.position.y = -0.1;
    lower.castShadow = true;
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

    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.45), darkMat);
    wing.position.set(0, 0.42, -1.72);
    wing.castShadow = true;
    const posts = [-0.6, 0.6].map((sx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), darkMat);
      post.position.set(sx, 0.25, -1.72);
      return post;
    });
    const bumpers = [1.85, -1.85].map((sz) => {
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.2, 0.3), darkMat);
      bumper.position.set(0, -0.28, sz);
      return bumper;
    });
    const lights = [-0.55, 0.55].flatMap((sx) => {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.06), headMat);
      head.position.set(sx, 0.02, 1.91);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.06), tailMat);
      tail.position.set(sx, 0.05, -1.91);
      return [head, tail];
    });

    // Bodi bawah tetap terlihat dari kokpit (lantai mobil); sisanya "eksterior"
    this.group.add(lower, cabin, wing, ...posts, ...bumpers, ...lights);
    this.exteriorParts.push(cabin, wing, ...posts);
    this.buildProceduralWheels();
  }

  private buildProceduralWheels(): void {
    const darkMat = namedMaterial('Black');
    const silverMat = namedMaterial('Grey');
    const tireGeo = new THREE.CylinderGeometry(W.radius, W.radius, W.width, 20).rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, W.width + 0.03, 12).rotateZ(Math.PI / 2);
    const positions = [[-W.x, W.z], [W.x, W.z], [-W.x, -W.z], [W.x, -W.z]];
    for (const [x, z] of positions) {
      const holder = new THREE.Object3D();
      holder.position.set(x, W.y, z);
      const spinner = new THREE.Object3D();
      const tire = new THREE.Mesh(tireGeo, darkMat);
      tire.castShadow = true;
      spinner.add(tire, new THREE.Mesh(hubGeo, silverMat));
      holder.add(spinner);
      this.group.add(holder);
      this.wheelHolders.push(holder);
      this.wheelSpinners.push(spinner);
    }
  }
}

/** Penanda peran material; dressCar menggantinya dengan material PBR sesuai namanya. */
function namedMaterial(name: string): THREE.Material {
  const mat = new THREE.MeshBasicMaterial();
  mat.name = name;
  return mat;
}

function hasTailLights(model: THREE.Object3D): boolean {
  let found = false;
  model.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m && (Array.isArray(m) ? m : [m]).some((x) => x.name === 'TailLights')) found = true;
  });
  return found;
}
