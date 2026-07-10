import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const N = 512; // jumlah titik sampel sepanjang lintasan
const UP = new THREE.Vector3(0, 1, 0);

export interface TrackTheme {
  sky: number;
  ground: number;
  road: number;
  tree: number;
  trunk: number;
  fogFar: number;
  sunColor: number;
  rain?: boolean;
  gripMul: number; // pengali cengkeraman ban di aspal (hujan < 1)
}

export interface TrackDef {
  id: string;
  name: string;
  points: [number, number][];
  halfWidth: number;
  theme: TrackTheme;
  rampsAt?: number[]; // fraksi 0..1 posisi ramp lompatan
  conesAt?: number[]; // fraksi 0..1 posisi cluster kerucut
}

export const TRACKS: TrackDef[] = [
  {
    id: 'gp',
    name: 'GP Nusantara',
    halfWidth: 7,
    points: [
      [0, -75], [55, -75], [85, -55], [92, -20], [75, 5], [85, 35],
      [65, 65], [25, 75], [-15, 60], [-45, 80], [-80, 65], [-95, 30],
      [-80, -5], [-50, -20], [-65, -50], [-40, -75],
    ],
    theme: { sky: 0x87ceeb, ground: 0x3d8b3d, road: 0x3a3a40, tree: 0x2e6b2e, trunk: 0x6b4226, fogFar: 320, sunColor: 0xffffff, gripMul: 1 },
    conesAt: [0.3, 0.62],
  },
  {
    id: 'pantai',
    name: 'Pantai Sunset',
    halfWidth: 9,
    points: [
      [0, -90], [70, -95], [120, -60], [130, 0], [110, 55], [60, 90],
      [0, 100], [-60, 88], [-110, 55], [-130, -5], [-110, -60], [-55, -92],
    ],
    theme: { sky: 0xffb37a, ground: 0xd9c27e, road: 0x44444a, tree: 0x3aa06b, trunk: 0x8a6a3c, fogFar: 380, sunColor: 0xffd9a0, gripMul: 1 },
    rampsAt: [0.3, 0.75],
  },
  {
    id: 'gunung',
    name: 'Pegunungan Hujan',
    halfWidth: 7,
    points: [
      [0, -60], [40, -65], [60, -40], [45, -15], [65, 10], [45, 35],
      [10, 30], [-15, 55], [5, 80], [-30, 90], [-60, 65], [-45, 40],
      [-70, 20], [-50, -5], [-75, -25], [-45, -50],
    ],
    theme: { sky: 0x9aa7b8, ground: 0x2f5d34, road: 0x33333a, tree: 0x1e4a28, trunk: 0x4a3520, fogFar: 180, sunColor: 0xcfd6e0, rain: true, gripMul: 0.72 },
    conesAt: [0.45],
  },
];

/** Target medali (ms) dihitung dari panjang lintasan — skala otomatis antar sirkuit */
export function medalTargets(track: TrackData): { gold: number; silver: number; bronze: number } {
  const len = track.lapLength;
  return {
    gold: Math.round((len / 21) * 1000),
    silver: Math.round((len / 18) * 1000),
    bronze: Math.round((len / 15) * 1000),
  };
}

export class TrackData {
  samples: THREE.Vector3[] = [];
  tangents: THREE.Vector3[] = [];
  startPos: THREE.Vector3;
  startYaw: number;
  lapLength = 0;
  def: TrackDef;
  grandstandPos = new THREE.Vector3(); // untuk trigger sorak penonton

  constructor(def: TrackDef) {
    this.def = def;
    const curve = new THREE.CatmullRomCurve3(
      def.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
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
      this.lapLength += this.samples[i].distanceTo(this.samples[(i + 1) % N]);
    }
    const si = N - 6;
    const tan = this.tangents[si];
    this.startPos = this.samples[si].clone().add(new THREE.Vector3(0, 0.8, 0));
    this.startYaw = Math.atan2(tan.x, tan.z);
  }

  get halfWidth() { return this.def.halfWidth; }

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
    return this.distToCenter(pos) <= this.halfWidth + 0.3;
  }

  /** Kelengkungan di sampel i (radian selisih arah dalam ±4 sampel) */
  curvatureAt(i: number): number {
    const a = this.tangents[(i - 4 + N) % N];
    const b = this.tangents[(i + 4) % N];
    const cross = a.z * b.x - a.x * b.z;
    const dot = a.x * b.x + a.z * b.z;
    return Math.atan2(cross, dot); // >0 belok kiri
  }

  /** Titik spawn grid balapan: slot 0 = terdepan */
  gridSlot(slot: number): { pos: THREE.Vector3; yaw: number } {
    const idx = (N - 8 - slot * 5 + N) % N;
    const s = this.samples[idx];
    const tan = this.tangents[idx];
    const left = new THREE.Vector3().crossVectors(UP, tan).normalize();
    const side = slot % 2 === 0 ? 1 : -1;
    return {
      pos: s.clone().add(left.multiplyScalar(side * this.halfWidth * 0.4)).add(new THREE.Vector3(0, 0.8, 0)),
      yaw: Math.atan2(tan.x, tan.z),
    };
  }
}

export interface Cone { body: RAPIER.RigidBody; mesh: THREE.Object3D }
export interface BuiltTrack { track: TrackData; cones: Cone[] }

/** Ribbon mengikuti lintasan: offset kiri-kanan dari garis tengah */
function buildRibbon(track: TrackData, halfWidth: number, y: number, centerOffset = 0, from = 0, to = N): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const left = new THREE.Vector3();
  let v = 0;
  for (let i = from; i <= to; i++) {
    const idx = ((i % N) + N) % N;
    const p = track.samples[idx];
    left.crossVectors(UP, track.tangents[idx]).normalize();
    const cx = p.x + left.x * centerOffset;
    const cz = p.z + left.z * centerOffset;
    positions.push(cx + left.x * halfWidth, y, cz + left.z * halfWidth);
    positions.push(cx - left.x * halfWidth, y, cz - left.z * halfWidth);
    if (i < to) {
      const a = v * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    v++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createTrack(world: RAPIER.World, scene: THREE.Scene, def: TrackDef): BuiltTrack {
  const track = new TrackData(def);
  const th = def.theme;
  const hw = def.halfWidth;

  // Collider tanah datar (permukaan di y = 0)
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.5, 400).setFriction(1.0), groundBody);

  // Tanah (rumput / pasir)
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(800, 800),
    new THREE.MeshStandardMaterial({ color: th.ground, roughness: 1 })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  // Aspal
  const road = new THREE.Mesh(
    buildRibbon(track, hw, 0.02),
    new THREE.MeshStandardMaterial({ color: th.road, roughness: th.rain ? 0.4 : 0.9, metalness: th.rain ? 0.3 : 0 })
  );
  road.receiveShadow = true;
  scene.add(road);

  // Garis tepi putih
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const side of [1, -1]) {
    scene.add(new THREE.Mesh(buildRibbon(track, 0.2, 0.035, side * (hw - 0.35)), lineMat));
  }

  // Garis tengah putus-putus
  const dashGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < N; i += 8) {
    dashGeos.push(buildRibbon(track, 0.15, 0.03, 0, i, i + 3));
  }
  scene.add(new THREE.Mesh(mergeGeometries(dashGeos), new THREE.MeshBasicMaterial({ color: 0xcccccc })));

  buildKerbs(track, scene);
  buildWalls(track, world, scene);
  buildFinishLine(track, scene);
  buildTrees(track, scene);
  buildGrandstand(track, scene);
  buildRamps(track, world, scene);
  const cones = buildCones(track, world, scene);

  return { track, cones };
}

/** Kerbs merah-putih di sisi dalam tikungan tajam */
function buildKerbs(track: TrackData, scene: THREE.Scene) {
  const redGeos: THREE.BufferGeometry[] = [];
  const whiteGeos: THREE.BufferGeometry[] = [];
  const hw = track.halfWidth;
  let stripe = 0;
  for (let i = 0; i < N; i += 2) {
    const curv = track.curvatureAt(i);
    if (Math.abs(curv) < 0.06) continue; // hanya tikungan cukup tajam
    const side = curv > 0 ? 1 : -1;      // sisi dalam tikungan
    const geo = buildRibbon(track, 0.55, 0.045, side * (hw - 0.9), i, i + 2);
    (stripe++ % 2 === 0 ? redGeos : whiteGeos).push(geo);
  }
  if (redGeos.length) scene.add(new THREE.Mesh(mergeGeometries(redGeos), new THREE.MeshBasicMaterial({ color: 0xd23b3b })));
  if (whiteGeos.length) scene.add(new THREE.Mesh(mergeGeometries(whiteGeos), new THREE.MeshBasicMaterial({ color: 0xf5f5f5 })));
}

/** Dinding pembatas merah-putih di kedua sisi lintasan (fisik + visual) */
function buildWalls(track: TrackData, world: RAPIER.World, scene: THREE.Scene) {
  const STEP = 4;
  const wallOffset = track.halfWidth + 2.5;
  const wallGeosRed: THREE.BufferGeometry[] = [];
  const wallGeosWhite: THREE.BufferGeometry[] = [];
  const left = new THREE.Vector3();
  const wallBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  let alt = 0;

  for (const side of [1, -1]) {
    for (let i = 0; i < N; i += STEP) {
      const a = track.samples[i];
      const b = track.samples[(i + STEP) % N];
      left.crossVectors(UP, track.tangents[i]).normalize();
      const ax = a.x + left.x * side * wallOffset;
      const az = a.z + left.z * side * wallOffset;
      left.crossVectors(UP, track.tangents[(i + STEP) % N]).normalize();
      const bx = b.x + left.x * side * wallOffset;
      const bz = b.z + left.z * side * wallOffset;

      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      const halfLen = len / 2 + 0.4;

      const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.3, 0.7, halfLen)
          .setTranslation(mx, 0.7, mz)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.1),
        wallBody
      );

      // Visual pakai panjang PAS (collider saja yang overlap) — kalau visual ikut
      // memanjang, segmen bertumpuk dan z-fighting (kelihatan bergetar/kedip)
      const g = new THREE.BoxGeometry(0.6, 1.0, Math.max(0.3, len - 0.04));
      g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(mx, 0.5, mz), q, new THREE.Vector3(1, 1, 1)));
      (alt++ % 2 === 0 ? wallGeosRed : wallGeosWhite).push(g);
    }
  }

  for (const [geos, color] of [[wallGeosRed, 0xd23b3b], [wallGeosWhite, 0xf2f2f2]] as const) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

/** Garis start/finish papan catur + gapura */
function buildFinishLine(track: TrackData, scene: THREE.Scene) {
  const group = new THREE.Group();
  const cellB = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const cellW = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cols = 12;
  const hw = track.halfWidth;
  const cellSize = (hw * 2) / cols;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = new THREE.Mesh(new THREE.PlaneGeometry(cellSize, 0.7), (r + c) % 2 === 0 ? cellW : cellB);
      cell.rotation.x = -Math.PI / 2;
      cell.position.set(-hw + cellSize * (c + 0.5), 0.04, (r - 0.5) * 0.7);
      group.add(cell);
    }
  }
  // Gapura start
  const postMat = new THREE.MeshStandardMaterial({ color: 0xdddddd });
  for (const sx of [-hw - 1, hw + 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 6, 8), postMat);
    post.position.set(sx, 3, 0);
    group.add(post);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(hw * 2 + 2.5, 1.2, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xd23b3b })
  );
  banner.position.set(0, 5.9, 0);
  group.add(banner);

  const p = track.samples[0];
  group.position.set(p.x, 0, p.z);
  group.rotation.y = Math.atan2(track.tangents[0].x, track.tangents[0].z);
  scene.add(group);
}

/** Tribun penonton dekat garis start */
function buildGrandstand(track: TrackData, scene: THREE.Scene) {
  const idx = 10;
  const p = track.samples[idx];
  const tan = track.tangents[idx];
  const left = new THREE.Vector3().crossVectors(UP, tan).normalize();
  const base = p.clone().add(left.multiplyScalar(track.halfWidth + 9));
  const yaw = Math.atan2(tan.x, tan.z);

  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 26), new THREE.MeshStandardMaterial({ color: 0x8a8f98 }));
  frame.position.y = 1.5;
  frame.castShadow = true;
  g.add(frame);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 27), new THREE.MeshStandardMaterial({ color: 0xd23b3b }));
  roof.position.y = 3.6;
  g.add(roof);
  // "Penonton": strip warna-warni
  const colors = [0xffd166, 0x06d6a0, 0x118ab2, 0xef476f];
  for (let r = 0; r < 3; r++) {
    const crowd = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.5, 25),
      new THREE.MeshBasicMaterial({ color: colors[r % colors.length] })
    );
    crowd.position.set(-2 + r * 1.6, 1.2 + r * 0.7, 0);
    g.add(crowd);
  }
  g.position.copy(base);
  g.rotation.y = yaw;
  scene.add(g);
  track.grandstandPos.copy(base);
}

/** Ramp lompatan (statis) melintang di aspal */
function buildRamps(track: TrackData, world: RAPIER.World, scene: THREE.Scene) {
  for (const frac of track.def.rampsAt ?? []) {
    const idx = Math.floor(frac * N);
    const p = track.samples[idx];
    const tan = track.tangents[idx];
    const yaw = Math.atan2(tan.x, tan.z);
    const tilt = 0.2; // ~11.5 derajat

    const q = new THREE.Quaternion()
      .setFromAxisAngle(UP, yaw)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(track.halfWidth * 0.5, 0.15, 3)
        .setTranslation(p.x, 0.35, p.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.8),
      body
    );
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(track.halfWidth, 0.3, 6),
      new THREE.MeshStandardMaterial({ color: 0xffb703, roughness: 0.6 })
    );
    mesh.position.set(p.x, 0.35, p.z);
    mesh.quaternion.copy(q);
    mesh.castShadow = true;
    scene.add(mesh);
  }
}

/** Kerucut lalu lintas — dynamic body, bisa terpental */
function buildCones(track: TrackData, world: RAPIER.World, scene: THREE.Scene): Cone[] {
  const cones: Cone[] = [];
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff7b00 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const left = new THREE.Vector3();
  for (const frac of track.def.conesAt ?? []) {
    const idx = Math.floor(frac * N);
    const p = track.samples[idx];
    left.crossVectors(UP, track.tangents[idx]).normalize();
    for (let k = -1; k <= 1; k++) {
      const pos = p.clone().add(left.clone().multiplyScalar(k * track.halfWidth * 0.5));
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, 0.4, pos.z).setLinearDamping(0.5).setAngularDamping(0.8)
      );
      world.createCollider(RAPIER.ColliderDesc.cone(0.4, 0.25).setDensity(30).setFriction(0.7), body);

      const g = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 10), coneMat);
      cone.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.15, 10), stripeMat);
      stripe.position.y = 0.05;
      g.add(cone, stripe);
      scene.add(g);
      cones.push({ body, mesh: g });
    }
  }
  return cones;
}

/** Pepohonan (digabung jadi 2 mesh biar hemat draw call) */
function buildTrees(track: TrackData, scene: THREE.Scene) {
  const trunkGeos: THREE.BufferGeometry[] = [];
  const leafGeos: THREE.BufferGeometry[] = [];
  const rng = mulberry32(42);
  const probe = new THREE.Vector3();
  let placed = 0;
  let guard = 0;
  while (placed < 110 && guard++ < 2000) {
    const x = (rng() - 0.5) * 500;
    const z = (rng() - 0.5) * 500;
    probe.set(x, 0, z);
    if (track.distToCenter(probe) < track.halfWidth + 8) continue;
    const s = 0.8 + rng() * 0.8;
    const trunk = new THREE.CylinderGeometry(0.25 * s, 0.35 * s, 2 * s, 6);
    trunk.translate(x, s, z);
    trunkGeos.push(trunk);
    const leaf = new THREE.ConeGeometry(1.6 * s, 3.5 * s, 7);
    leaf.translate(x, 3.5 * s, z);
    leafGeos.push(leaf);
    placed++;
  }
  const th = track.def.theme;
  const trunks = new THREE.Mesh(mergeGeometries(trunkGeos), new THREE.MeshStandardMaterial({ color: th.trunk }));
  const leaves = new THREE.Mesh(mergeGeometries(leafGeos), new THREE.MeshStandardMaterial({ color: th.tree }));
  leaves.castShadow = true;
  scene.add(trunks, leaves);
}

// Cache TrackData per definisi (untuk menu/medali tanpa membangun scene)
const trackDataCache = new Map<string, TrackData>();
export function trackDataOf(def: TrackDef): TrackData {
  let td = trackDataCache.get(def.id);
  if (!td) {
    td = new TrackData(def);
    trackDataCache.set(def.id, td);
  }
  return td;
}

/** Daily challenge: sirkuit + target waktu deterministik dari tanggal */
export function getDailyChallenge(seed: number): { def: TrackDef; targetMs: number } {
  const def = TRACKS[seed % TRACKS.length];
  const targets = medalTargets(trackDataOf(def));
  return { def, targetMs: Math.round(targets.silver * 1.05) };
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
