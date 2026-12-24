import * as THREE from 'three';

const COLORS = [0xe8352a, 0xffc21a, 0x4cc3ff, 0x0f8f55, 0xffffff, 0xe0457b];
const BOX = new THREE.Vector3(18, 9, 18);

/** Hujan konfeti di sekitar satu titik; potongan yang sampai ke tanah muncul lagi dari atas. */
export class Confetti {
  private readonly mesh: THREE.InstancedMesh;
  private readonly seeds: { x: number; y: number; z: number; spin: number; fall: number }[];
  private readonly total: number;
  private time = 0;
  private secondsLeft = Infinity;

  constructor(scene: THREE.Scene, count = 320) {
    this.total = count;
    const rand = Math.random;
    this.seeds = Array.from({ length: count }, () => ({ x: rand(), y: rand(), z: rand(), spin: 2 + rand() * 5, fall: 1.1 + rand() * 1.3 }));
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.17), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), count);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) this.mesh.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length]));
    scene.add(this.mesh);
  }

  /** Mulai (lagi) selama sekian detik. */
  play(seconds: number): void {
    this.secondsLeft = seconds;
  }

  update(dt: number, center: THREE.Vector3): void {
    if (this.secondsLeft <= 0) return;
    this.secondsLeft -= dt;
    // Menipis di detik-detik terakhir, bukan hilang serentak
    this.mesh.count = Math.floor(this.total * Math.min(1, Math.max(0, this.secondsLeft / 2)));
    this.time += dt;
    const piece = new THREE.Object3D();
    // Kotak menempel di dunia (modulo), bukan ikut mobil: konfeti tidak terseret saat fokus bergerak
    const wrap = (v: number, size: number, c: number) => c + ((((v - c) % size) + size) % size) - size / 2;
    this.seeds.forEach((s, i) => {
      const drop = (((s.y * BOX.y - this.time * s.fall) % BOX.y) + BOX.y) % BOX.y;
      piece.position.set(
        wrap(s.x * BOX.x, BOX.x, center.x) + Math.sin(this.time * 1.7 + s.spin * 9) * 0.35,
        center.y - 0.78 + drop,
        wrap(s.z * BOX.z, BOX.z, center.z)
      );
      piece.rotation.set(this.time * s.spin, s.x * 6, this.time * s.spin * 0.6);
      piece.updateMatrix();
      this.mesh.setMatrixAt(i, piece.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
