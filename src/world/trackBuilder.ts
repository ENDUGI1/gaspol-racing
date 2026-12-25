import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildCity } from './city';
import { DRAW_ORDER } from './drawOrder';
import { edgePoint } from './edge';
import { buildCones, buildRamps, type Cone } from './obstacles';
import { partitionScenery } from './partition';
import { roadRibbon, tint } from './ribbon';
import { buildStructures } from './structures';
import { Terrain } from './terrain';
import { asphaltTexture, rubberTexture, wetRoughnessTexture } from './textures';
import { TrackData, TRACK_SAMPLES as N, UP } from './TrackData';
import { buildBarriers, buildCatchFence, buildCrowd, buildGantry, NightLights, WALL_GAP } from './trackside';
import type { TrackDef, TrackTheme } from './tracks';
import { buildVegetation } from './vegetation';
import { roadWetness } from './worldClock';

export type { Cone } from './obstacles';

export interface BuiltTrack {
  track: TrackData;
  cones: Cone[];
  nightLights: NightLights | null;
}

/** Bangun satu sirkuit lengkap: fisika, permukaan jalan, sisi trek, dan dunia di sekitarnya. */
export function createTrack(world: RAPIER.World, scene: THREE.Scene, def: TrackDef, detailed: boolean): BuiltTrack {
  const track = new TrackData(def);
  buildGroundCollider(track, world);
  buildWallColliders(track, world);

  buildRoad(track, scene);
  buildFinishLine(track, scene);
  buildBarriers(track, scene);
  buildCatchFence(track, scene);
  buildGantry(track, scene);
  buildStructures(track, scene); // dulu, supaya vegetasi & kota tahu tempat yang sudah terpakai
  buildCrowd(track, scene, detailed ? 260 : 90);

  const terrain = new Terrain(track);
  scene.add(terrain.buildMesh(detailed));
  const ocean = terrain.buildOcean(detailed);
  if (ocean) scene.add(ocean);
  const density = detailed ? 1 : 0.4;
  scene.add(...(def.theme.biome === 'city' ? buildCity(track, terrain, density) : buildVegetation(track, terrain, density)));
  const nightLights = def.theme.night ? new NightLights(track, scene, detailed ? 4 : 0) : null;

  buildRamps(track, world, scene);
  const cones = buildCones(track, world, scene);
  partitionScenery(scene);
  return { track, cones, nightLights };
}

// ---------- Fisika ----------

/** Aspal bertanjakan = jaring segitiga selebar jalan sampai lewat dinding; di bawahnya ada lantai pengaman. */
function buildGroundCollider(track: TrackData, world: RAPIER.World): void {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const floor = track.hilly ? -0.8 : -0.5;
  world.createCollider(RAPIER.ColliderDesc.cuboid(400, 0.5, 400).setTranslation(0, floor, 0).setFriction(1.0), body);
  if (!track.hilly) return;
  const surface = roadRibbon(track, { halfWidth: track.halfWidth + WALL_GAP + 1, y: 0 });
  world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      surface.getAttribute('position').array as Float32Array,
      new Uint32Array(surface.index!.array),
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES
    ).setFriction(1.0),
    body
  );
}

const WALL_COLLIDER_HEIGHT = 9;
/** Dinding ditanam sedalam ini supaya tidak ada celah di bawahnya saat jalan miring. */
const WALL_COLLIDER_SUNK = 1;

function buildWallColliders(track: TrackData, world: RAPIER.World): void {
  const STEP = 4;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  for (const side of [1, -1]) {
    for (let i = 0; i < N; i += STEP) {
      const a = edgePoint(track, i, side * (track.halfWidth + WALL_GAP));
      const b = edgePoint(track, i + STEP, side * (track.halfWidth + WALL_GAP));
      if (Math.hypot(b.x - a.x, b.z - a.z) < 0.05) continue; // menciut di sudut hairpin
      const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(b.x - a.x, b.z - a.z));
      world.createCollider(
        // Collider sengaja saling tumpang tindih sedikit supaya tidak ada celah
        // & jauh lebih tinggi dari dindingnya: mobil yang terbang dari ramp tidak lolos ke luar sirkuit
        RAPIER.ColliderDesc.cuboid(0.3, WALL_COLLIDER_HEIGHT / 2, Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.4)
          .setTranslation((a.x + b.x) / 2, (a.y + b.y) / 2 + WALL_COLLIDER_HEIGHT / 2 - WALL_COLLIDER_SUNK, (a.z + b.z) / 2)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.1),
        body
      );
    }
  }
}

// ---------- Permukaan jalan ----------

/**
 * Lapisan jalan nyaris berimpit; polygonOffset bertingkat mencegah z-fighting di kejauhan.
 * @param level makin besar makin di atas
 */
function layered<T extends THREE.Material>(mat: T, level: number): T {
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -level;
  mat.polygonOffsetUnits = -level * 4;
  return mat;
}

function addSurface(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material): void {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  if (!mat.transparent) mesh.renderOrder = DRAW_ORDER.road;
  scene.add(mesh);
}

function buildRoad(track: TrackData, scene: THREE.Scene): void {
  const { theme } = track.def;
  const hw = track.halfWidth;
  const asphalt = asphaltTexture();

  // Bahu jalan hanya di luar aspal (sedikit menyelip di bawahnya), bukan lapisan penuh yang bisa menembus
  const verge = (WALL_GAP + 0.4) / 2;
  const verges = [1, -1].map((side) => roadRibbon(track, { halfWidth: verge, y: 0.008, offset: side * (hw + WALL_GAP - verge), tiled: true }));
  addSurface(scene, mergeGeometries(verges),
    layered(new THREE.MeshStandardMaterial({ color: theme.shoulder, map: asphalt, roughness: 1 }), 1));

  addSurface(scene, roadRibbon(track, { halfWidth: hw, y: 0.02, tiled: true }), layered(roadMaterial(theme), 2));

  addSurface(scene, roadRibbon(track, { halfWidth: 2.3, y: 0.024, offset: racingLine(track) }), layered(new THREE.MeshStandardMaterial({
    map: rubberTexture(), color: 0x08080a, transparent: true, opacity: theme.rain ? 0.2 : 0.42, depthWrite: false, roughness: 0.75,
  }), 3));

  const lines: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < N; i += 2) {
      if (kerbSide(track, i) === side) continue; // di bawah kerb garisnya cuma jadi serpihan
      lines.push(tint(roadRibbon(track, { halfWidth: 0.13, y: 0.03, offset: side * (hw - 0.35), from: i, to: i + 2 }), 0xe4e4e0));
    }
  }
  for (let i = 0; i < N; i += 8) {
    lines.push(tint(roadRibbon(track, { halfWidth: 0.09, y: 0.03, from: i, to: i + 3 }), 0xc4c4bd));
  }
  lines.push(...kerbStripes(track));
  addSurface(scene, mergeGeometries(lines),
    layered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: theme.rain ? 0.35 : 0.7 }), 4));
}

/** Aspal yang bisa basah: makin basah makin gelap, dan genangannya mengilap memantulkan langit. */
function roadMaterial(theme: TrackTheme): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({
    color: theme.road, map: asphaltTexture(), roughness: 0.88, roughnessMap: wetRoughnessTexture(),
  });
  const darken = theme.rain ? 0 : 0.42; // sirkuit hujan sudah memakai warna aspal gelap
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = roadWetness;
    shader.uniforms.uDarken = { value: darken };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uWet, uDarken;\nvoid main() {')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1.0 - uWet * uDarken;')
      .replace('#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(roughness, texture2D(roughnessMap, vRoughnessMapUv).g, uWet);');
  };
  return mat;
}

/** Offset garis balap: bergeser ke sisi dalam tikungan, dihaluskan sepanjang lintasan. */
function racingLine(track: TrackData): (i: number) => number {
  const WINDOW = 14;
  const offsets = Array.from({ length: N }, (_, i) => {
    let sum = 0;
    for (let k = -WINDOW; k <= WINDOW; k++) sum += track.curvatureAt((i + k + N) % N);
    const lean = THREE.MathUtils.clamp((sum / (WINDOW * 2 + 1)) * 7, -1, 1);
    return lean * (track.halfWidth - 3.6);
  });
  return (i) => offsets[i];
}

/** Sisi yang diberi kerb di ruas i..i+2: 1 = kiri, -1 = kanan, 0 = tidak ada. */
function kerbSide(track: TrackData, i: number): number {
  if (i < 4 || i >= N - 4) return 0; // sisakan garis finish tetap bersih
  const bend = track.curvatureAt(i);
  return Math.abs(bend) < 0.06 ? 0 : Math.sign(bend);
}

/** Kerb merah-putih di sisi dalam tikungan tajam. */
function kerbStripes(track: TrackData): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < N; i += 2) {
    const side = kerbSide(track, i);
    if (side === 0) continue;
    const offset = side * (track.halfWidth - 0.45);
    out.push(tint(roadRibbon(track, { halfWidth: 0.55, y: 0.07, offset, from: i, to: i + 2 }), (i / 2) % 2 ? 0xe9e9e6 : 0xc92f2a));
  }
  return out;
}

function buildFinishLine(track: TrackData, scene: THREE.Scene): void {
  const cols = 14;
  const rows = 3;
  const hw = track.halfWidth;
  const cell = (hw * 2) / cols;
  const cells: THREE.BufferGeometry[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const g = new THREE.PlaneGeometry(cell, 0.6).rotateX(-Math.PI / 2).translate(-hw + cell * (c + 0.5), 0.034, (r - 1) * 0.6);
      cells.push(tint(g, (r + c) % 2 === 0 ? 0xf0f0ee : 0x141416));
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(cells), layered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }), 5));
  mesh.receiveShadow = true;
  mesh.position.copy(track.samples[0]);
  mesh.rotation.y = Math.atan2(track.tangents[0].x, track.tangents[0].z);
  scene.add(mesh);
}
