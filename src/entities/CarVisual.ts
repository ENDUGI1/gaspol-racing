import * as THREE from 'three';
import type { CarPreset } from './carPresets';
import { CAR_TUNING } from './carTuning';
import { getCarModel, type CarModel } from '../world/models';

const W = CAR_TUNING.wheel;
const BRAKE_ON = 2.4;   // intensitas emissive saat ngerem (ditangkap bloom)
const BRAKE_OFF = 0.35;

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
  private cockpit!: THREE.Group;
  private steeringWheel!: THREE.Object3D;
  private brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2a1a, emissive: 0xff1a08, emissiveIntensity: BRAKE_OFF,
  });

  private bodyMesh: THREE.Mesh | null = null;
  private bodyOrig: Float32Array | null = null;
  private damageLevel = 0;

  constructor(private preset: CarPreset) {
    const model = preset.modelUrl ? getCarModel(preset.modelUrl) : undefined;
    if (model) this.buildFromModel(model);
    else this.buildProcedural();
    this.buildCockpit();
  }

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
    this.steeringWheel.rotation.z = -pose.steer * 2.5;

    const targetGlow = pose.braking ? BRAKE_ON : BRAKE_OFF;
    this.brakeLightMat.emissiveIntensity += (targetGlow - this.brakeLightMat.emissiveIntensity) * Math.min(1, dt * 18);
  }

  /** Kamera kokpit: sembunyikan bodi luar, tampilkan dashboard + setir. */
  setFirstPerson(on: boolean): void {
    for (const part of this.exteriorParts) part.visible = !on;
    this.cockpit.visible = on;
  }

  /** Penyok acak saat tabrakan keras (kumulatif, maksimal 1.0). */
  applyDamage(intensity: number): void {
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

    this.addBrakeLightsTo(inst);
    if (!model.hasWheels) this.buildProceduralWheels();
  }

  /** Lampu rem di buritan model, tingginya ~40% dari tinggi bodi. */
  private addBrakeLightsTo(model: THREE.Object3D): void {
    const box = new THREE.Box3().setFromObject(model);
    const y = box.min.y + (box.max.y - box.min.y) * 0.4;
    const halfWidth = (box.max.x - box.min.x) / 2;
    const geo = new THREE.BoxGeometry(0.3, 0.1, 0.05);
    for (const side of [-1, 1]) {
      const light = new THREE.Mesh(geo, this.brakeLightMat);
      light.position.set(side * halfWidth * 0.62, y, box.min.z - 0.01);
      this.group.add(light);
      this.exteriorParts.push(light);
    }
  }

  private buildProcedural(): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: this.preset.color, metalness: 0.55, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x14181f, metalness: 0.7, roughness: 0.15 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.8 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0b0, emissiveIntensity: 0.9 });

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
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.06), this.brakeLightMat);
      tail.position.set(sx, 0.05, -1.91);
      return [head, tail];
    });

    // Bodi bawah tetap terlihat dari kokpit (lantai mobil); sisanya "eksterior"
    this.group.add(lower, cabin, wing, ...posts, ...bumpers, ...lights);
    this.exteriorParts.push(cabin, wing, ...posts);
    this.buildProceduralWheels();
  }

  private buildCockpit(): void {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.8 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xb8b8c0, metalness: 0.8, roughness: 0.3 });
    this.cockpit = new THREE.Group();
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.35), darkMat);
    dash.position.set(0, 0.62, 0.55);

    this.steeringWheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.03, 8, 20), darkMat);
    const spokeGeo = new THREE.BoxGeometry(0.34, 0.03, 0.03);
    const spokeH = new THREE.Mesh(spokeGeo, silverMat);
    const spokeV = new THREE.Mesh(spokeGeo, silverMat);
    spokeV.rotation.z = Math.PI / 2;
    this.steeringWheel.add(rim, spokeH, spokeV);
    this.steeringWheel.position.set(-0.35, 0.62, 0.3); // setir kanan ala Indonesia
    this.steeringWheel.rotation.x = -0.35;

    this.cockpit.add(dash, this.steeringWheel);
    this.cockpit.visible = false;
    this.group.add(this.cockpit);
  }

  private buildProceduralWheels(): void {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.8 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xb8b8c0, metalness: 0.8, roughness: 0.3 });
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
