import * as THREE from 'three';
import type { TrackData } from './TrackData';

const MAX_MARKS = 700;
const HIDDEN_Y = -1000;
const LIFT = 0.026; // m di atas aspal

/** Bekas ban: ring buffer quad hitam di aspal */
export class SkidMarks {
  private geo: THREE.BufferGeometry;
  private positions: Float32Array;
  private cursor = 0;

  constructor(scene: THREE.Scene, private readonly track: TrackData) {
    this.positions = new Float32Array(MAX_MARKS * 4 * 3);
    for (let i = 0; i < MAX_MARKS * 4; i++) this.positions[i * 3 + 1] = HIDDEN_Y;

    const indices: number[] = [];
    for (let q = 0; q < MAX_MARKS; q++) {
      const a = q * 4;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setIndex(indices);

    const mesh = new THREE.Mesh(
      this.geo,
      new THREE.MeshBasicMaterial({ color: 0x0d0d0f, transparent: true, opacity: 0.42, depthWrite: false })
    );
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  /** Cap satu quad bekas ban di posisi roda, searah gerak mobil */
  stamp(pos: THREE.Vector3, dir: THREE.Vector3) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_MARKS;
    const right = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(0.13);
    const fwd = dir.clone().setY(0).normalize().multiplyScalar(0.45);
    const verts = [
      pos.clone().sub(right).sub(fwd),
      pos.clone().add(right).sub(fwd),
      pos.clone().sub(right).add(fwd),
      pos.clone().add(right).add(fwd),
    ];
    for (let v = 0; v < 4; v++) {
      this.positions[(i * 4 + v) * 3] = verts[v].x;
      this.positions[(i * 4 + v) * 3 + 1] = this.track.roadHeightAt(verts[v].x, verts[v].z) + LIFT;
      this.positions[(i * 4 + v) * 3 + 2] = verts[v].z;
    }
    this.geo.getAttribute('position').needsUpdate = true;
  }
}
