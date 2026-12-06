import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { kitModel, placeStatic, fitScale, modelHeight, StaticTransform } from './models';
import { TrackData, TRACK_SAMPLES, UP } from './TrackData';
import type { TrackDef } from './tracks';
import { mulberry32 } from './rng';

const N = TRACK_SAMPLES;

export interface Cone { body: RAPIER.RigidBody; mesh: THREE.Object3D; home: THREE.Vector3 }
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

  buildSky(track, scene);
  buildKerbs(track, scene);
  buildWalls(track, world, scene);
  buildFinishLine(track, scene);
  buildTrees(track, scene);
  buildKitProps(track, scene);
  if (def.theme.night) buildNightLights(track, scene);
  buildRamps(track, world, scene);
  const cones = buildCones(track, world, scene);

  return { track, cones };
}

/** Kubah langit gradient + awan (siang) / bintang & bulan (malam) */
function buildSky(track: TrackData, scene: THREE.Scene) {
  const th = track.def.theme;
  const geo = new THREE.SphereGeometry(700, 24, 14);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const zenith = new THREE.Color(th.sky).multiplyScalar(th.night ? 0.3 : 0.55);
  const horizon = new THREE.Color(th.sky).lerp(new THREE.Color(0xffffff), th.night ? 0.05 : 0.3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.pow(THREE.MathUtils.clamp(pos.getY(i) / 700, 0, 1), 0.65);
    c.copy(horizon).lerp(zenith, t);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true, fog: false })));

  const rng = mulberry32(7);
  if (th.night) {
    // Bintang
    const starPos = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++) {
      const a = rng() * Math.PI * 2;
      const elev = 0.08 + rng() * 0.85; // hindari horizon
      const r = 640;
      starPos[i * 3] = Math.cos(a) * Math.cos(elev * Math.PI / 2) * r;
      starPos[i * 3 + 1] = Math.sin(elev * Math.PI / 2) * r;
      starPos[i * 3 + 2] = Math.sin(a) * Math.cos(elev * Math.PI / 2) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xd8e4ff, size: 1.8, sizeAttenuation: false, fog: false })));
    // Bulan
    const moon = new THREE.Mesh(new THREE.CircleGeometry(26, 24), new THREE.MeshBasicMaterial({ color: 0xf5f1dd, fog: false }));
    moon.position.set(-320, 300, -480);
    moon.lookAt(0, 0, 0);
    scene.add(moon);
  } else {
    // Awan low-poly: kumpulan bola gepeng digabung jadi 1 mesh
    const cloudGeos: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 14; k++) {
      const a = rng() * Math.PI * 2;
      const dist = 130 + rng() * 320;
      const cx = Math.cos(a) * dist;
      const cz = Math.sin(a) * dist;
      const cy = 48 + rng() * 40;
      const blobs = 3 + Math.floor(rng() * 3);
      for (let b = 0; b < blobs; b++) {
        const s = new THREE.SphereGeometry(7 + rng() * 9, 7, 5);
        s.scale(1, 0.38, 1);
        s.translate(cx + (rng() - 0.5) * 22, cy + (rng() - 0.5) * 4, cz + (rng() - 0.5) * 22);
        cloudGeos.push(s);
      }
    }
    const cloudMat = new THREE.MeshBasicMaterial({ color: th.cloudTint ?? 0xffffff, transparent: true, opacity: 0.85 });
    scene.add(new THREE.Mesh(mergeGeometries(cloudGeos), cloudMat));
  }
}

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

/** Titik di sisi lintasan pada indeks tertentu */
function sidePoint(track: TrackData, idx: number, side: 1 | -1, dist: number): THREE.Vector3 {
  const p = track.samples[idx % N];
  const tan = track.tangents[idx % N];
  const left = new THREE.Vector3().crossVectors(UP, tan).normalize();
  return p.clone().addScaledVector(left, side * dist);
}

/** Props dari Kenney Racing Kit: tribun, pit, billboard, bendera, tenda */
function buildKitProps(track: TrackData, scene: THREE.Scene) {
  const hw = track.halfWidth;

  // Tribun (2-3 buah di sisi kiri trek awal) — hanya di titik yang aman
  const standA = kitModel('grandStandCovered');
  const standB = kitModel('grandStand');
  if (standA && standB) {
    const mk = (idx: number, m: THREE.Group, w: number): StaticTransform | null => {
      const p = sidePoint(track, idx, 1, hw + 11);
      if (!propSpotSafe(track, p, idx, 7)) return null;
      return { pos: p, yaw: yawToward(p, track.samples[idx % N]), scale: fitScale(m, w, 'x') };
    };
    const a = mk(10, standA, 13);
    if (a) {
      placeStatic(scene, standA, [a]);
      track.grandstandPos.copy(a.pos);
    }
    const bs = [mk(24, standB, 12), mk(38, standB, 12)].filter((x): x is StaticTransform => !!x);
    if (bs.length) placeStatic(scene, standB, bs);
  } else {
    buildGrandstandFallback(track, scene);
  }

  // Deretan pit di sisi kanan dekat start
  const pits = [kitModel('pitsGarage'), kitModel('pitsGarageClosed'), kitModel('pitsOffice')];
  pits.forEach((m, i) => {
    if (!m) return;
    const idx = (N - 20 + i * 9) % N;
    const p = sidePoint(track, idx, -1, hw + 12);
    if (!propSpotSafe(track, p, idx, 6)) return;
    placeStatic(scene, m, [{ pos: p, yaw: yawToward(p, track.samples[idx]), scale: fitScale(m, 9, 'x') }]);
  });

  // Billboard & tenda di beberapa tikungan
  const billboard = kitModel('billboard');
  if (billboard) {
    const trs: StaticTransform[] = [];
    for (const f of [0.25, 0.55, 0.8]) {
      const idx = Math.floor(f * N);
      const p = sidePoint(track, idx, -1, hw + 8);
      if (!propSpotSafe(track, p, idx, 3)) continue;
      trs.push({ pos: p, yaw: yawToward(p, track.samples[idx]), scale: fitScale(billboard, 6, 'y') });
    }
    if (trs.length) placeStatic(scene, billboard, trs);
  }
  const tent = kitModel('tentClosed');
  if (tent) {
    const idx = Math.floor(0.45 * N);
    const p = sidePoint(track, idx, 1, hw + 9);
    if (propSpotSafe(track, p, idx, 4)) {
      placeStatic(scene, tent, [{ pos: p, yaw: yawToward(p, track.samples[idx]), scale: fitScale(tent, 6, 'x') }]);
    }
  }

  // Bendera papan catur mengapit garis finish
  const flag = kitModel('flagCheckers');
  if (flag) {
    const s = fitScale(flag, 4.5, 'y');
    placeStatic(scene, flag, ([1, -1] as const).map((side) => ({
      pos: sidePoint(track, 0, side, hw + 2.2),
      yaw: track.startYaw,
      scale: s,
    })));
  }
}

/** Lampu jalan malam: tiang dari kit + bohlam emissive (bloom bikin glow) */
function buildNightLights(track: TrackData, scene: THREE.Scene) {
  const post = kitModel('lightPostModern');
  const trs: StaticTransform[] = [];
  const bulbGeos: THREE.BufferGeometry[] = [];
  const postScale = post ? fitScale(post, 6.5, 'y') : 1;
  const bulbY = post ? modelHeight(post, postScale) - 0.6 : 5.6;

  for (let i = 0; i < N; i += 22) {
    const side = (Math.floor(i / 22) % 2 === 0 ? 1 : -1) as 1 | -1;
    const p = sidePoint(track, i, side, track.halfWidth + 2.4);
    // Kalau titik ini ternyata lebih dekat ke bagian lintasan LAIN, tiang bakal di tengah jalan
    const ni = track.nearestIndex(p);
    let di = Math.abs(ni - i);
    di = Math.min(di, N - di);
    if (di > 14) continue;
    trs.push({ pos: p, yaw: yawToward(p, track.samples[i]), scale: postScale });
    const bulb = new THREE.SphereGeometry(0.32, 8, 6);
    // bohlam sedikit menjorok ke arah jalan
    const toward = track.samples[i].clone().sub(p).normalize().multiplyScalar(1.4);
    bulb.translate(p.x + toward.x, bulbY, p.z + toward.z);
    bulbGeos.push(bulb);
  }

  if (post) {
    placeStatic(scene, post, trs, false);
  } else {
    const poleGeos = trs.map((t) => {
      const g = new THREE.CylinderGeometry(0.12, 0.16, 6, 6);
      g.translate(t.pos.x, 3, t.pos.z);
      return g;
    });
    scene.add(new THREE.Mesh(mergeGeometries(poleGeos), new THREE.MeshStandardMaterial({ color: 0x44505c })));
  }
  // Bohlam: warm white terang -> ditangkap bloom
  scene.add(new THREE.Mesh(mergeGeometries(bulbGeos), new THREE.MeshBasicMaterial({ color: 0xffe9b0 })));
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

/** Tribun penonton prosedural (fallback kalau model kit gagal termuat) */
function buildGrandstandFallback(track: TrackData, scene: THREE.Scene) {
  const idx = 10;
  const p = track.samples[idx];
  const tan = track.tangents[idx];
  const left = new THREE.Vector3().crossVectors(UP, tan).normalize();
  const base = p.clone().add(left.multiplyScalar(track.halfWidth + 9));
  if (!propSpotSafe(track, base, idx, 5)) return; // titik tidak aman, skip tribun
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
      // Silinder (bukan cone) + CCD: stabil ditabrak & tidak "tembus" saat mobil kencang
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pos.x, 0.4, pos.z)
          .setLinearDamping(1.2)
          .setAngularDamping(1.6)
          .setCcdEnabled(true)
      );
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(0.32, 0.18).setDensity(6).setFriction(0.8).setRestitution(0.1),
        body
      );

      const g = new THREE.Group();
      const pylon = kitModel('pylon');
      if (pylon) {
        const inst = pylon.clone();
        const s = fitScale(pylon, 0.85, 'y');
        inst.scale.setScalar(s);
        // pusat collider cone kira-kira setengah tinggi — turunkan visual
        inst.position.y = -0.4;
        g.add(inst);
      } else {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 10), coneMat);
        cone.castShadow = true;
        const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.15, 10), stripeMat);
        stripe.position.y = 0.05;
        g.add(cone, stripe);
      }
      scene.add(g);
      cones.push({ body, mesh: g, home: new THREE.Vector3(pos.x, 0.4, pos.z) });
    }
  }
  return cones;
}

/** Pepohonan: model kit (digabung per material) atau fallback prosedural */
function buildTrees(track: TrackData, scene: THREE.Scene) {
  const rng = mulberry32(42);
  const probe = new THREE.Vector3();
  const spots: { pos: THREE.Vector3; big: boolean; s: number }[] = [];
  let guard = 0;
  while (spots.length < 110 && guard++ < 2000) {
    const x = (rng() - 0.5) * 500;
    const z = (rng() - 0.5) * 500;
    probe.set(x, 0, z);
    if (track.distToCenter(probe) < track.halfWidth + 8) continue;
    spots.push({ pos: new THREE.Vector3(x, 0, z), big: rng() < 0.5, s: 0.8 + rng() * 0.8 });
  }

  const bigTree = kitModel('treeLarge');
  const smallTree = kitModel('treeSmall');
  if (bigTree && smallTree) {
    const bigScale = fitScale(bigTree, 8, 'y');
    const smallScale = fitScale(smallTree, 5, 'y');
    placeStatic(scene, bigTree,
      spots.filter((t) => t.big).map((t) => ({ pos: t.pos, yaw: t.s * 7, scale: bigScale * t.s })));
    placeStatic(scene, smallTree,
      spots.filter((t) => !t.big).map((t) => ({ pos: t.pos, yaw: t.s * 9, scale: smallScale * t.s })));
    return;
  }

  // Fallback prosedural
  const trunkGeos: THREE.BufferGeometry[] = [];
  const leafGeos: THREE.BufferGeometry[] = [];
  for (const t of spots) {
    const trunk = new THREE.CylinderGeometry(0.25 * t.s, 0.35 * t.s, 2 * t.s, 6);
    trunk.translate(t.pos.x, t.s, t.pos.z);
    trunkGeos.push(trunk);
    const leaf = new THREE.ConeGeometry(1.6 * t.s, 3.5 * t.s, 7);
    leaf.translate(t.pos.x, 3.5 * t.s, t.pos.z);
    leafGeos.push(leaf);
  }
  const th = track.def.theme;
  const trunks = new THREE.Mesh(mergeGeometries(trunkGeos), new THREE.MeshStandardMaterial({ color: th.trunk }));
  const leaves = new THREE.Mesh(mergeGeometries(leafGeos), new THREE.MeshStandardMaterial({ color: th.tree }));
  leaves.castShadow = true;
  scene.add(trunks, leaves);
}

