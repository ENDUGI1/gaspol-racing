import * as THREE from 'three';

const HIDDEN_Y = -1000;

/** Pool partikel sederhana berbasis THREE.Points (satu warna per pool) */
export class ParticlePool {
  private points: THREE.Points;
  private positions: Float32Array;
  private velocities: Float32Array;
  private life: Float32Array;
  private cursor = 0;
  private count: number;

  constructor(scene: THREE.Scene, color: number, size: number, count = 160) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    for (let i = 0; i < count; i++) this.positions[i * 3 + 1] = HIDDEN_Y;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color, size, transparent: true, opacity: 0.4, depthWrite: false, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(pos: THREE.Vector3, spread = 0.4, upVel = 1.2) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.positions[i * 3] = pos.x + (Math.random() - 0.5) * spread;
    this.positions[i * 3 + 1] = pos.y;
    this.positions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * spread;
    this.velocities[i * 3] = (Math.random() - 0.5) * 1.5;
    this.velocities[i * 3 + 1] = upVel * (0.6 + Math.random() * 0.8);
    this.velocities[i * 3 + 2] = (Math.random() - 0.5) * 1.5;
    this.life[i] = 0.7 + Math.random() * 0.5;
  }

  update(dt: number) {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = HIDDEN_Y;
        continue;
      }
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
  }
}

/** Hujan: tirai titik jatuh di sekitar kamera, wrap-around */
export class Rain {
  private points: THREE.Points;
  private positions: Float32Array;
  private count = 900;
  private box = { x: 60, y: 30, z: 60 };

  constructor(scene: THREE.Scene) {
    this.positions = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * this.box.x;
      this.positions[i * 3 + 1] = Math.random() * this.box.y;
      this.positions[i * 3 + 2] = (Math.random() - 0.5) * this.box.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xaac4dd, size: 0.14, transparent: true, opacity: 0.6, depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  update(dt: number, center: THREE.Vector3) {
    this.points.position.set(center.x, 0, center.z);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3 + 1] -= 28 * dt;
      if (this.positions[i * 3 + 1] < 0) {
        this.positions[i * 3 + 1] = this.box.y;
        this.positions[i * 3] = (Math.random() - 0.5) * this.box.x;
        this.positions[i * 3 + 2] = (Math.random() - 0.5) * this.box.z;
      }
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
  }
}
