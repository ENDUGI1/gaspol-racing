import * as THREE from 'three';

const MAX_TRIANGLES = 7000;    // potongan yang lebih kecil dari ini tidak sepadan dengan draw call tambahannya
const MIN_SPREAD_M = 45;       // potongan serapat ini toh terlihat atau tersembunyi bersama-sama
const SWAY_M = 1.6;            // pucuk pohon bergoyang & penonton melompat lewat shader, di luar batas yang terhitung

/**
 * Potong benda statis yang melingkari seluruh sirkuit jadi potongan per wilayah, supaya bagian
 * di belakang kamera dan di luar jangkauan bayangan tidak ikut digambar. Hasil gambarnya sama persis.
 */
export function partitionScenery(scene: THREE.Scene): void {
  for (const object of [...scene.children]) {
    if (!(object instanceof THREE.Mesh) || !object.frustumCulled || !isPlaced(object)) continue;
    const pieces = object instanceof THREE.InstancedMesh ? splitInstances(object) : splitSurface(object);
    if (pieces.length < 2) continue;
    scene.remove(object);
    scene.add(...pieces);
  }
}

/** Hanya benda yang sudah berkoordinat dunia. */
const isPlaced = ({ position: p, quaternion: q, scale: s }: THREE.Object3D): boolean =>
  p.lengthSq() === 0 && q.w === 1 && s.x === 1 && s.y === 1 && s.z === 1;

function splitInstances(source: THREE.InstancedMesh): THREE.InstancedMesh[] {
  const matrix = new THREE.Matrix4();
  const centers = new Float32Array(source.count * 2);
  for (let i = 0; i < source.count; i++) {
    source.getMatrixAt(i, matrix);
    centers.set([matrix.elements[12], matrix.elements[14]], i * 2);
  }
  const groups = cluster(centers, Math.max(1, Math.floor(MAX_TRIANGLES / trianglesIn(source.geometry))));
  if (groups.length < 2) return [];
  const color = new THREE.Color();
  return groups.map((members) => {
    const piece = like(source, new THREE.InstancedMesh(source.geometry, source.material, members.length));
    members.forEach((from, to) => {
      source.getMatrixAt(from, matrix);
      piece.setMatrixAt(to, matrix);
      if (!source.instanceColor) return;
      source.getColorAt(from, color);
      piece.setColorAt(to, color);
    });
    piece.computeBoundingSphere();
    piece.boundingSphere!.radius += SWAY_M;
    return piece;
  });
}

/** Tiap potongan memakai titik-titik yang sama di GPU, hanya daftar segitiganya yang berbeda. */
function splitSurface(source: THREE.Mesh): THREE.Mesh[] {
  const { geometry } = source;
  const count = trianglesIn(geometry);
  if (count <= MAX_TRIANGLES) return [];
  const position = geometry.getAttribute('position');
  const corner = (k: number) => (geometry.index ? geometry.index.getX(k) : k);
  const centers = new Float32Array(count * 2);
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)];
    centers[t * 2] = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    centers[t * 2 + 1] = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
  }
  const point = new THREE.Vector3();
  return cluster(centers, MAX_TRIANGLES).map((members) => {
    const index = new Uint32Array(members.length * 3);
    const box = new THREE.Box3();
    members.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        index[i * 3 + k] = corner(t * 3 + k);
        box.expandByPoint(point.fromBufferAttribute(position, index[i * 3 + k]));
      }
    });
    const piece = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) piece.setAttribute(name, attribute);
    piece.setIndex(new THREE.BufferAttribute(index, 1));
    piece.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    piece.boundingSphere.radius += SWAY_M;
    return like(source, new THREE.Mesh(piece, source.material));
  });
}

function like<T extends THREE.Mesh>(source: THREE.Mesh, piece: T): T {
  piece.castShadow = source.castShadow;
  piece.receiveShadow = source.receiveShadow;
  piece.renderOrder = source.renderOrder;
  return piece;
}

const trianglesIn = (geometry: THREE.BufferGeometry): number =>
  (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;

/** Belah dua terus di sisi terpanjang sampai tiap kelompok cukup kecil atau cukup rapat. */
function cluster(centers: Float32Array, limit: number): number[][] {
  const done: number[][] = [];
  const open = [Array.from({ length: centers.length / 2 }, (_, i) => i)];
  while (open.length > 0) {
    const group = open.pop()!;
    const [spanX, spanZ] = [0, 1].map((axis) => {
      let [min, max] = [Infinity, -Infinity];
      for (const i of group) {
        const v = centers[i * 2 + axis];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      return max - min;
    });
    if (group.length <= limit || Math.max(spanX, spanZ) < MIN_SPREAD_M) {
      if (group.length > 0) done.push(group);
      continue;
    }
    const axis = spanX > spanZ ? 0 : 1;
    group.sort((a, b) => centers[a * 2 + axis] - centers[b * 2 + axis]);
    const middle = group.length >> 1;
    open.push(group.slice(0, middle), group.slice(middle));
  }
  return done;
}
