import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fitScale, kitModel, placeStatic, type StaticTransform } from './models';
import { mulberry32 } from './rng';
import { pointBeside, tint, wallStrip } from './ribbon';
import { AD_ROWS, adAtlasTexture, CHEVRON_ROW, fenceTexture, gantryTexture, glowTexture } from './textures';
import { TrackData, TRACK_SAMPLES as N, UP } from './TrackData';
import { worldTime } from './worldClock';

/** Jarak dinding pembatas dari tepi jalan (m). */
export const WALL_GAP = 2.5;
const WALL_THICKNESS = 0.6;
const WALL_HEIGHT = 1;
/** Panel dinding & papan dibuat per kelipatan sampel ini (512 habis dibagi 4). */
const PANEL = 4;
const CORNER_CURVATURE = 0.06;

/** Yaw supaya objek di posisi p menghadap ke titik target */
function yawToward(p: THREE.Vector3, target: THREE.Vector3): number {
  return Math.atan2(target.x - p.x, target.z - p.z);
}

/**
 * Aman menaruh prop di posisi ini? Titik harus "milik" bagian lintasan ownIdx —
 * kalau sampel terdekat ternyata bagian lintasan LAIN (trek memutar balik ke sini),
 * prop bakal nongkrong di tengah jalan. Margin ekstra untuk footprint bangunan.
 */
function propSpotSafe(track: TrackData, pos: THREE.Vector3, ownIdx: number, extraMargin = 0): boolean {
  const ni = track.nearestIndex(pos);
  let di = Math.abs(ni - ((ownIdx % N) + N) % N);
  di = Math.min(di, N - di);
  if (di > 14) return false; // dekat bagian lintasan lain -> jangan
  return track.distToCenter(pos) >= track.halfWidth + 1.5 + extraMargin;
}

/** Dinding pembatas: beton di lurusan, merah-putih di tikungan, papan sponsor menempel di mukanya. */
export function buildBarriers(track: TrackData, scene: THREE.Scene): void {
  const night = !!track.def.theme.night;
  const inner = track.halfWidth + WALL_GAP - WALL_THICKNESS / 2;
  const outer = inner + WALL_THICKNESS;
  const solids: THREE.BufferGeometry[] = [];
  const boards: THREE.BufferGeometry[] = [];
  const rng = mulberry32(5);

  for (const side of [1, -1]) {
    for (let i = 0; i < N; i += PANEL) {
      const to = i + PANEL;
      const bend = track.curvatureAt(i + PANEL / 2);
      const corner = Math.abs(bend) > CORNER_CURVATURE;
      const stripe = (i / PANEL) % 2 === 0;
      const color = corner ? (stripe ? 0xc92f2a : 0xe9e9e6) : night ? 0x5a5e6c : 0xb9b9b4;
      solids.push(
        tint(wallStrip(track, { offset: side * inner, y0: 0, y1: WALL_HEIGHT, from: i, to }), color),
        tint(wallStrip(track, { offset: side * outer, y0: 0, y1: WALL_HEIGHT, from: i, to }), color),
        tint(wallCap(track, side * inner, side * outer, i, to), color)
      );
      // Chevron di sisi luar tikungan, sponsor di lurusan
      const outside = corner && Math.sign(bend) !== side;
      const row = outside ? CHEVRON_ROW : !corner && (i / PANEL) % 3 !== 0 ? Math.floor(rng() * (AD_ROWS - 1)) : -1;
      if (row < 0) continue;
      boards.push(wallStrip(track, {
        offset: side * (inner - 0.03), y0: 0.14, y1: 0.92, from: i, to,
        v: [1 - (row + 1) / AD_ROWS, 1 - row / AD_ROWS],
        alongTravel: outside,
      }));
    }
  }

  const wall = new THREE.Mesh(
    mergeGeometries(solids),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })
  );
  wall.castShadow = true;
  wall.receiveShadow = true;
  scene.add(wall);

  const ads = adAtlasTexture();
  scene.add(new THREE.Mesh(mergeGeometries(boards), new THREE.MeshStandardMaterial({
    map: ads, roughness: 0.5,
    // Malam: papan LED menyala sendiri
    ...(night ? { emissiveMap: ads, emissive: 0xffffff, emissiveIntensity: 0.9 } : {}),
  })));
  if (night) buildNeonRail(track, scene, inner);
}

/** Tutup atas dinding. */
function wallCap(track: TrackData, a: number, b: number, from: number, to: number): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = from; i <= to; i++) {
    const p = pointBeside(track, i, a);
    const q = pointBeside(track, i, b);
    position.push(p.x, WALL_HEIGHT, p.z, q.x, WALL_HEIGHT, q.z);
    normal.push(0, 1, 0, 0, 1, 0);
    uv.push(0, 0, 1, 0);
    if (i === to) break;
    const k = (i - from) * 2;
    // Urutan segitiga menghadap ke atas di kedua sisi trek
    if (a > b) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    else index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

/** Garis neon di bibir dinding: sian di kiri, magenta di kanan. */
function buildNeonRail(track: TrackData, scene: THREE.Scene, inner: number): void {
  for (const [side, color] of [[1, 0x18d8ff], [-1, 0xff2bb4]] as const) {
    const rail = wallStrip(track, { offset: side * (inner - 0.05), y0: 0.95, y1: 1.05, from: 0, to: N });
    scene.add(new THREE.Mesh(rail, new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(2.6), side: THREE.DoubleSide,
    })));
  }
}

/** Pagar jaring + tiang di balik dinding: sepanjang trek kota, atau hanya di area start. */
export function buildCatchFence(track: TrackData, scene: THREE.Scene): void {
  const city = track.def.theme.biome === 'city';
  const ranges: [number, number][] = city ? [[0, N]] : [[-48, 64]];
  const offset = track.halfWidth + WALL_GAP + 0.45;
  const top = 3.4;
  const nets: THREE.BufferGeometry[] = [];
  const posts: THREE.BufferGeometry[] = [];
  for (const [from, to] of ranges) {
    const repeats = Math.round(((to - from) / N) * track.lapLength / 0.9);
    for (const side of [1, -1]) {
      nets.push(wallStrip(track, { offset: side * offset, y0: 0.9, y1: top, from, to, u: [0, repeats], v: [0, (top - 0.9) / 0.9] }));
      for (let i = from; i < to; i += 6) {
        const p = pointBeside(track, i, side * offset);
        posts.push(new THREE.CylinderGeometry(0.05, 0.05, top, 5).translate(p.x, top / 2, p.z));
      }
    }
  }
  scene.add(new THREE.Mesh(mergeGeometries(nets), new THREE.MeshStandardMaterial({
    map: fenceTexture(), color: 0x9aa3ad, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide,
  })));
  scene.add(new THREE.Mesh(mergeGeometries(posts), new THREE.MeshStandardMaterial({ color: 0x6d7580, metalness: 0.5, roughness: 0.5 })));
}

/** Gapura start: rangka baja + spanduk dua sisi. */
export function buildGantry(track: TrackData, scene: THREE.Scene): void {
  const group = new THREE.Group();
  const span = track.halfWidth + WALL_GAP + 0.9;
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b3038, metalness: 0.6, roughness: 0.4 });
  const frame: THREE.BufferGeometry[] = [];
  for (const sx of [-span, span]) {
    for (const dz of [-0.45, 0.45]) frame.push(new THREE.BoxGeometry(0.22, 7.6, 0.22).translate(sx, 3.8, dz));
    for (let y = 0.8; y < 7.4; y += 1.1) frame.push(new THREE.BoxGeometry(0.12, 0.12, 0.9).translate(sx, y, 0));
  }
  for (const y of [5.9, 7.5]) for (const dz of [-0.45, 0.45]) frame.push(new THREE.BoxGeometry(span * 2, 0.16, 0.16).translate(0, y, dz));
  const steelMesh = new THREE.Mesh(mergeGeometries(frame), steel);
  steelMesh.castShadow = true;
  group.add(steelMesh);

  const tex = gantryTexture();
  const night = !!track.def.theme.night;
  const bannerMat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.6, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: night ? 0.9 : 0.12,
  });
  for (const face of [1, -1]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(span * 2, 1.45), bannerMat);
    banner.position.set(0, 6.7, face * 0.56);
    banner.rotation.y = face > 0 ? 0 : Math.PI;
    group.add(banner);
  }
  const p = track.samples[0];
  group.position.set(p.x, 0, p.z);
  group.rotation.y = Math.atan2(track.tangents[0].x, track.tangents[0].z);
  scene.add(group);
}

/** Satu orang low-poly. Atribut aShirt = 1 pada baju (kena warna instance), 0 pada kulit & celana. */
function personGeometry(): THREE.BufferGeometry {
  const part = (geo: THREE.BufferGeometry, color: number, shirt: number) => {
    const flat = tint(geo.toNonIndexed(), color);
    flat.deleteAttribute('uv');
    flat.setAttribute('aShirt', new THREE.BufferAttribute(new Float32Array(flat.getAttribute('position').count).fill(shirt), 1));
    return flat;
  };
  const SKIN = 0xb9794f;
  return mergeGeometries([
    part(new THREE.BoxGeometry(0.13, 0.62, 0.16).translate(-0.09, 0.31, 0), 0x2b3242, 0),
    part(new THREE.BoxGeometry(0.13, 0.62, 0.16).translate(0.09, 0.31, 0), 0x2b3242, 0),
    part(new THREE.CylinderGeometry(0.21, 0.16, 0.58, 7).translate(0, 0.9, 0), 0xffffff, 1),
    // Dua tangan terangkat: bersorak
    part(new THREE.BoxGeometry(0.09, 0.5, 0.09).rotateZ(0.45).translate(-0.3, 1.34, 0), SKIN, 0),
    part(new THREE.BoxGeometry(0.09, 0.5, 0.09).rotateZ(-0.45).translate(0.3, 1.34, 0), SKIN, 0),
    part(new THREE.SphereGeometry(0.135, 7, 6).translate(0, 1.36, 0), SKIN, 0),
    part(new THREE.SphereGeometry(0.145, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 1.38, 0), 0x1d1712, 0),
  ]);
}

function crowdMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = worldTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aShirt;')
      .replace('#include <color_vertex>', 'vColor = color * mix(vec3(1.0), instanceColor, aShirt);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float beat = fract(instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 5.7);
        transformed.y += abs(sin(uTime * (3.0 + beat * 3.0) + beat * 20.0)) * 0.2 * step(0.35, beat);`);
  };
  mat.customProgramCacheKey = () => 'crowd';
  return mat;
}

/** Penonton di balik pagar & di undakan tribun: satu InstancedMesh, melompat-lompat lewat shader. */
export function buildCrowd(track: TrackData, scene: THREE.Scene, count: number): void {
  if (count <= 0) return;
  const rng = mulberry32(31);
  const spots: { pos: THREE.Vector3; yaw: number }[] = track.standSeats
    .filter(() => rng() < 0.75)
    .slice(0, count);

  const standing = spots.length + Math.round(count * 0.6);
  for (let guard = 0; spots.length < standing && guard < count * 4; guard++) {
    const i = Math.floor(-44 + rng() * 104);
    const side = rng() < 0.6 ? 1 : -1;
    const p = pointBeside(track, i, side * (track.halfWidth + WALL_GAP + 1.1 + rng() * 2.4));
    if (track.isOccupied(p.x, p.z) || track.distToCenter(p) < track.halfWidth + WALL_GAP + 0.9) continue;
    spots.push({ pos: p, yaw: yawToward(p, track.samples[track.nearestIndex(p)]) });
  }

  const shirts = [0xe8372b, 0xffd166, 0x2f7fe0, 0xf2f2f2, 0x24a36a, 0xff8a3c, 0x3a4150, 0xd35bb0];
  const mesh = new THREE.InstancedMesh(personGeometry(), crowdMaterial(), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const color = new THREE.Color();
  spots.forEach(({ pos, yaw }, i) => {
    const s = 0.95 + rng() * 0.2;
    q.setFromAxisAngle(UP, yaw + (rng() - 0.5) * 0.7);
    mesh.setMatrixAt(i, m.compose(pos, q, new THREE.Vector3(s, s, s)));
    mesh.setColorAt(i, color.set(shirts[Math.floor(rng() * shirts.length)]));
  });
  mesh.computeBoundingSphere();
  scene.add(mesh);
}

/** Cari tempat duduk di tribun dengan menembakkan sinar ke bawah: undakan mana pun yang datar bisa diisi. */
function findSeats(track: TrackData, model: THREE.Group, at: StaticTransform): void {
  const probe = model.clone();
  probe.position.copy(at.pos);
  probe.rotation.y = at.yaw;
  probe.scale.setScalar(at.scale ?? 1);
  probe.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(probe);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const normal = new THREE.Vector3();
  const roofless = box.max.y + 1;
  for (let x = box.min.x + 0.6; x < box.max.x; x += 0.85) {
    for (let z = box.min.z + 0.6; z < box.max.z; z += 0.85) {
      ray.set(new THREE.Vector3(x, roofless, z), down);
      const hits = ray.intersectObject(probe, true).filter((h) => {
        normal.copy(h.face!.normal).transformDirection(h.object.matrixWorld);
        return normal.y > 0.9;
      });
      // Di bawah atap, lantai duduk adalah permukaan datar terendah yang masih di atas tanah
      const seat = hits.filter((h) => h.point.y > 0.5 && h.point.y < box.max.y * 0.62).pop();
      if (seat) track.standSeats.push({ pos: seat.point.clone(), yaw: at.yaw });
    }
  }
}

/** Titik kepala lampu pada model tiang: rata-rata vertex teratas yang paling menjorok dari tiangnya. */
function findLampHead(post: THREE.Group): THREE.Vector3 {
  post.updateMatrixWorld(true);
  const top = new THREE.Box3().setFromObject(post).max.y;
  const points: THREE.Vector3[] = [];
  post.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.y > top * 0.85) points.push(v);
    }
  });
  const reach = (v: THREE.Vector3) => Math.hypot(v.x, v.z);
  const far = Math.max(...points.map(reach));
  const tip = points.filter((v) => reach(v) > far * 0.72);
  const head = tip.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(tip.length);
  return head.setY(Math.min(...tip.map((v) => v.y)) - 0.01);
}

/** Lampu sirkuit malam: yang jauh palsu (halo + kolam cahaya), yang dekat mobil lampu sungguhan. */
export class NightLights {
  private readonly heads: THREE.Vector3[] = [];
  private readonly pool: THREE.PointLight[] = [];

  constructor(track: TrackData, scene: THREE.Scene, realLights: number) {
    const post = kitModel('lightPostModern');
    const posts: StaticTransform[] = [];
    const scale = post ? fitScale(post, 7.5, 'y') : 1;
    const lampHead = post ? findLampHead(post).multiplyScalar(scale) : new THREE.Vector3(0, 7, 1.7);
    const bulbs: THREE.BufferGeometry[] = [];
    const pools: THREE.BufferGeometry[] = [];

    for (let i = 0; i < N; i += 20) {
      const side = (i / 20) % 2 === 0 ? 1 : -1;
      const p = pointBeside(track, i, side * (track.halfWidth + WALL_GAP + 1.1));
      if (!propSpotSafe(track, p, i)) continue;
      const yaw = yawToward(p, track.samples[i]);
      posts.push({ pos: p, yaw, scale });
      const head = lampHead.clone().applyAxisAngle(UP, yaw).add(p);
      this.heads.push(head);
      bulbs.push(new THREE.BoxGeometry(0.7, 0.1, 0.4).rotateY(yaw).translate(head.x, head.y, head.z));
      const reach = pointBeside(track, i, side * track.halfWidth * 0.35);
      pools.push(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2).translate(reach.x, 0.05, reach.z));
    }

    if (post) placeStatic(scene, post, posts, false);
    if (!this.heads.length) return;
    const warm = new THREE.Color(0xffd9a0);
    scene.add(new THREE.Mesh(mergeGeometries(bulbs), new THREE.MeshBasicMaterial({ color: warm.clone().multiplyScalar(6) })));
    scene.add(new THREE.Mesh(mergeGeometries(pools), new THREE.MeshBasicMaterial({
      map: glowTexture(), color: warm.clone().multiplyScalar(0.22), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8,
    })));
    const halo = new THREE.Points(
      new THREE.BufferGeometry().setFromPoints(this.heads),
      new THREE.PointsMaterial({
        map: glowTexture(), color: warm.clone().multiplyScalar(0.8), size: 4.5, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending,
      })
    );
    scene.add(halo);

    for (let k = 0; k < Math.min(realLights, this.heads.length); k++) {
      const light = new THREE.PointLight(warm, 110, 28, 1.7);
      this.pool.push(light);
      scene.add(light);
    }
  }

  /** Tempelkan lampu sungguhan ke tiang-tiang terdekat dari titik fokus. */
  update(focus: THREE.Vector3): void {
    if (!this.pool.length) return;
    const nearest = [...this.heads].sort((a, b) => a.distanceToSquared(focus) - b.distanceToSquared(focus));
    this.pool.forEach((light, k) => light.position.copy(nearest[k]).setY(nearest[k].y - 0.4));
  }
}

/** Props dari Kenney Racing Kit: tribun, pit, billboard, bendera, tenda */
export function buildKitProps(track: TrackData, scene: THREE.Scene) {
  const hw = track.halfWidth;

  // Tribun (2-3 buah di sisi kiri trek awal) — hanya di titik yang aman
  const standA = kitModel('grandStandCovered');
  const standB = kitModel('grandStand');
  if (standA && standB) {
    const mk = (idx: number, m: THREE.Group, w: number): StaticTransform | null => {
      const p = pointBeside(track, idx, hw + 11);
      if (!propSpotSafe(track, p, idx, 7)) return null;
      track.occupied.push({ x: p.x, z: p.z, r: 9 });
      return { pos: p, yaw: yawToward(p, track.samples[idx % N]), scale: fitScale(m, w, 'x') };
    };
    const a = mk(10, standA, 13);
    if (a) {
      placeStatic(scene, standA, [a]);
      findSeats(track, standA, a);
      track.grandstandPos.copy(a.pos);
    }
    const bs = [mk(24, standB, 12), mk(38, standB, 12)].filter((x): x is StaticTransform => !!x);
    if (bs.length) placeStatic(scene, standB, bs);
    bs.forEach((b) => findSeats(track, standB, b));
  } else {
    buildGrandstandFallback(track, scene);
  }

  // Deretan pit di sisi kanan dekat start
  const pits = [kitModel('pitsGarage'), kitModel('pitsGarageClosed'), kitModel('pitsOffice')];
  pits.forEach((m, i) => {
    if (!m) return;
    const idx = (N - 20 + i * 9) % N;
    const p = pointBeside(track, idx, -hw - 12);
    if (!propSpotSafe(track, p, idx, 6)) return;
    track.occupied.push({ x: p.x, z: p.z, r: 8 });
    placeStatic(scene, m, [{ pos: p, yaw: yawToward(p, track.samples[idx]), scale: fitScale(m, 9, 'x') }]);
  });

  // Billboard & tenda di beberapa tikungan
  const billboard = kitModel('billboard');
  if (billboard) {
    const trs: StaticTransform[] = [];
    for (const f of [0.25, 0.55, 0.8]) {
      const idx = Math.floor(f * N);
      const p = pointBeside(track, idx, -hw - 8);
      if (!propSpotSafe(track, p, idx, 3)) continue;
      track.occupied.push({ x: p.x, z: p.z, r: 6 });
      trs.push({ pos: p, yaw: yawToward(p, track.samples[idx]), scale: fitScale(billboard, 6, 'y') });
    }
    if (trs.length) placeStatic(scene, billboard, trs);
  }
  const tent = kitModel('tentClosed');
  if (tent) {
    const idx = Math.floor(0.45 * N);
    const p = pointBeside(track, idx, hw + 9);
    if (propSpotSafe(track, p, idx, 4)) {
      track.occupied.push({ x: p.x, z: p.z, r: 6 });
      placeStatic(scene, tent, [{ pos: p, yaw: yawToward(p, track.samples[idx]), scale: fitScale(tent, 6, 'x') }]);
    }
  }

  // Bendera papan catur mengapit garis finish
  const flag = kitModel('flagCheckers');
  if (flag) {
    const s = fitScale(flag, 4.5, 'y');
    placeStatic(scene, flag, ([1, -1] as const).map((side) => ({
      pos: pointBeside(track, 0, side * (hw + 3.4)),
      yaw: track.startYaw,
      scale: s,
    })));
  }
}

/** Tribun penonton prosedural (fallback kalau model kit gagal termuat) */
function buildGrandstandFallback(track: TrackData, scene: THREE.Scene) {
  const idx = 10;
  const p = track.samples[idx];
  const tan = track.tangents[idx];
  const left = new THREE.Vector3().crossVectors(UP, tan).normalize();
  const base = p.clone().add(left.multiplyScalar(track.halfWidth + 9));
  if (!propSpotSafe(track, base, idx, 5)) return; // titik tidak aman, skip tribun
  const yaw = Math.atan2(tan.x, tan.z);
  track.occupied.push({ x: base.x, z: base.z, r: 14 });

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
