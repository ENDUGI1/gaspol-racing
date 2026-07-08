import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ROAD_HALF_WIDTH = 7;
const WALL_OFFSET = ROAD_HALF_WIDTH + 2.5; // jarak dinding dari tengah lintasan
const N = 512; // jumlah titik sampel sepanjang lintasan

// Bentuk sirkuit ala GP: kombinasi trek lurus, tikungan cepat, dan hairpin.
// Titik kontrol (x, z) dihubungkan dengan kurva Catmull-Rom tertutup.
const CONTROL_POINTS: [number, number][] = [
  [0, -75], [55, -75], [85, -55], [92, -20], [75, 5], [85, 35],
  [65, 65], [25, 75], [-15, 60], [-45, 80], [-80, 65], [-95, 30],
  [-80, -5], [-50, -20], [-65, -50], [-40, -75],
];

const UP = new THREE.Vector3(0, 1, 0);

export class TrackData {
  samples: THREE.Vector3[] = [];
  tangents: THREE.Vector3[] = [];
  startPos: THREE.Vector3;
  startYaw: number;

  constructor() {
    const curve = new THREE.CatmullRomCurve3(
      CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal'
    );
    const pts = curve.getSpacedPoints(N);
    pts.pop(); // titik terakhir == titik pertama
    this.samples = pts;
    for (let i = 0; i < N; i++) {
      const prev = this.samples[(i - 1 + N) % N];
      const next = this.samples[(i + 1) % N];
      this.tangents.push(next.clone().sub(prev).normalize());
    }
    // Start beberapa sampel sebelum garis finish (indeks 0)
    const si = N - 6;
    const t = this.tangents[si];
    this.startPos = this.samples[si].clone().add(new THREE.Vector3(0, 0.8, 0));
    this.startYaw = Math.atan2(t.x, t.z);
  }

  nearestIndex(pos: THREE.Vector3): number {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < N; i++) {
      const s = this.samples[i];
      const dx = pos.x - s.x;
      const dz = pos.z - s.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  distToCenter(pos: THREE.Vector3): number {
    const s = this.samples[this.nearestIndex(pos)];
    return Math.hypot(pos.x - s.x, pos.z - s.z);
  }

  /** Kemajuan sepanjang lintasan, 0..1 (garis finish di 0) */
  progressOf(pos: THREE.Vector3): number {
    return this.nearestIndex(pos) / N;
  }

  isOnRoad(pos: THREE.Vector3): boolean {
    return this.distToCenter(pos) <= ROAD_HALF_WIDTH + 0.3;
  }
}

/** Ribbon mengikuti lintasan: offset kiri-kanan dari garis tengah */
function buildRibbon(track: TrackData, halfWidth: number, y: number, centerOffset = 0): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const left = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const idx = i % N;
    const p = track.samples[idx];
    left.crossVectors(UP, track.tangents[idx]).normalize();
    const cx = p.x + left.x * centerOffset;
    const cz = p.z + left.z * centerOffset;
    positions.push(cx + left.x * halfWidth, y, cz + left.z * halfWidth);
    positions.push(cx - left.x * halfWidth, y, cz - left.z * halfWidth);
    if (i < N) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createTrack(world: RAPIER.World, scene: THREE.Scene): TrackData {
  const track = new TrackData();

  // Collider tanah datar (permukaan di y = 0)
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(300, 0.5, 300).setFriction(1.0), groundBody);

  // Rumput
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600),
    new THREE.MeshStandardMaterial({ color: 0x3d8b3d, roughness: 1 })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  // Aspal
  const road = new THREE.Mesh(
    buildRibbon(track, ROAD_HALF_WIDTH, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.9 })
  );
  road.receiveShadow = true;
  scene.add(road);

  // Garis tepi putih
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const side of [1, -1]) {
    scene.add(new THREE.Mesh(buildRibbon(track, 0.2, 0.035, side * (ROAD_HALF_WIDTH - 0.35)), lineMat));
  }

  // Garis tengah putus-putus
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xcccccc });
  const dashGeos: THREE.BufferGeometry[] = [];
  const left = new THREE.Vector3();
  for (let i = 0; i < N; i += 8) {
    const positions: number[] = [];
    for (let k = 0; k <= 3; k++) {
      const idx = (i + k) % N;
      const p = track.samples[idx];
      left.crossVectors(UP, track.tangents[idx]).normalize();
      positions.push(p.x + left.x * 0.15, 0.03, p.z + left.z * 0.15);
      positions.push(p.x - left.x * 0.15, 0.03, p.z - left.z * 0.15);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6, 5, 7, 6]);
    dashGeos.push(g);
  }
  const dashes = new THREE.Mesh(mergeGeometries(dashGeos), dashMat);
  scene.add(dashes);

  buildWalls(track, world, scene);
  buildFinishLine(track, scene);
  buildTrees(track, scene);

  return track;
}

/** Dinding pembatas merah-putih di kedua sisi lintasan (fisik + visual) */
function buildWalls(track: TrackData, world: RAPIER.World, scene: THREE.Scene) {
  const STEP = 4;
  const wallGeosRed: THREE.BufferGeometry[] = [];
  const wallGeosWhite: THREE.BufferGeometry[] = [];
  const left = new THREE.Vector3();
  const wallBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  let alt = 0;

  for (const side of [1, -1]) {
    for (let i = 0; i < N; i += STEP) {
      const a = track.samples[i];
      const b = track.samples[(i + STEP) % N];
      const ta = track.tangents[i];
      const tb = track.tangents[(i + STEP) % N];
      left.set(0, 1, 0).crossVectors(UP, ta).normalize();
      const ax = a.x + left.x * side * WALL_OFFSET;
      const az = a.z + left.z * side * WALL_OFFSET;
      left.crossVectors(UP, tb).normalize();
      const bx = b.x + left.x * side * WALL_OFFSET;
      const bz = b.z + left.z * side * WALL_OFFSET;

      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      const halfLen = len / 2 + 0.4; // sedikit lebih panjang biar tidak ada celah

      // Collider
      const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.3, 0.7, halfLen)
          .setTranslation(mx, 0.7, mz)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.1),
        wallBody
      );

      // Visual (digabung jadi 2 mesh: merah & putih selang-seling)
      const g = new THREE.BoxGeometry(0.6, 1.0, halfLen * 2);
      g.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(mx, 0.5, mz), q, new THREE.Vector3(1, 1, 1)
      ));
      (alt++ % 2 === 0 ? wallGeosRed : wallGeosWhite).push(g);
    }
  }

  const redMat = new THREE.MeshStandardMaterial({ color: 0xd23b3b, roughness: 0.7 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 });
  for (const [geos, mat] of [[wallGeosRed, redMat], [wallGeosWhite, whiteMat]] as const) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

/** Garis start/finish papan catur, tegak lurus lintasan di sampel 0 */
function buildFinishLine(track: TrackData, scene: THREE.Scene) {
  const group = new THREE.Group();
  const cellB = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const cellW = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cols = 12;
  const cellSize = (ROAD_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = new THREE.Mesh(
        new THREE.PlaneGeometry(cellSize, 0.7),
        (r + c) % 2 === 0 ? cellW : cellB
      );
      cell.rotation.x = -Math.PI / 2;
      cell.position.set(-ROAD_HALF_WIDTH + cellSize * (c + 0.5), 0.04, (r - 0.5) * 0.7);
      group.add(cell);
    }
  }
  const p = track.samples[0];
  group.position.set(p.x, 0, p.z);
  group.rotation.y = Math.atan2(track.tangents[0].x, track.tangents[0].z);
  scene.add(group);
}

/** Pepohonan (digabung jadi 2 mesh biar hemat draw call) */
function buildTrees(track: TrackData, scene: THREE.Scene) {
  const trunkGeos: THREE.BufferGeometry[] = [];
  const leafGeos: THREE.BufferGeometry[] = [];
  const rng = mulberry32(42);
  const probe = new THREE.Vector3();
  let placed = 0;
  while (placed < 110) {
    const x = (rng() - 0.5) * 460;
    const z = (rng() - 0.5) * 460;
    probe.set(x, 0, z);
    if (track.distToCenter(probe) < WALL_OFFSET + 5) continue; // jangan di lintasan
    const s = 0.8 + rng() * 0.8;
    const trunk = new THREE.CylinderGeometry(0.25 * s, 0.35 * s, 2 * s, 6);
    trunk.translate(x, s, z);
    trunkGeos.push(trunk);
    const leaf = new THREE.ConeGeometry(1.6 * s, 3.5 * s, 7);
    leaf.translate(x, 3.5 * s, z);
    leafGeos.push(leaf);
    placed++;
  }
  const trunks = new THREE.Mesh(
    mergeGeometries(trunkGeos),
    new THREE.MeshStandardMaterial({ color: 0x6b4226 })
  );
  const leaves = new THREE.Mesh(
    mergeGeometries(leafGeos),
    new THREE.MeshStandardMaterial({ color: 0x2e6b2e })
  );
  leaves.castShadow = true;
  scene.add(trunks, leaves);
}

// PRNG sederhana biar posisi pohon konsisten
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
