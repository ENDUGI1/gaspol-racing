import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TrackData } from './TrackData';
import type { Terrain } from './terrain';
import { mulberry32 } from './rng';
import { pointBeside } from './edge';
import { tint } from './ribbon';
import { worldTime } from './worldClock';

type Rng = () => number;

/** Gelapkan bagian bawah: ambient occlusion palsu yang bikin tajuk terasa bervolume. */
function shadeByHeight(geo: THREE.BufferGeometry, bottom: number, top: number, dark = 0.45): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const col = geo.getAttribute('color');
  for (let i = 0; i < pos.count; i++) {
    const k = dark + (1 - dark) * THREE.MathUtils.smoothstep(pos.getY(i), bottom, top);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  return geo;
}

function part(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  flat.deleteAttribute('uv');
  flat.computeVertexNormals();
  return tint(flat, color);
}

function jitter(geo: THREE.BufferGeometry, amount: number, rng: Rng): THREE.BufferGeometry {
  // Vertex yang berimpit harus bergeser bersama, kalau tidak permukaannya sobek
  const moved = new Map<string, [number, number, number]>();
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = moved.get(key);
    if (!d) {
      d = [(rng() - 0.5) * amount, (rng() - 0.5) * amount, (rng() - 0.5) * amount];
      moved.set(key, d);
    }
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  return geo;
}

function broadleaf(rng: Rng): THREE.BufferGeometry {
  const parts = [part(new THREE.CylinderGeometry(0.16, 0.3, 2.6, 6).translate(0, 1.3, 0), 0x6d5138)];
  const blobs: [number, number, number, number][] = [[0, 4.3, 0, 1.9], [1.1, 3.6, 0.5, 1.3], [-1.0, 3.7, -0.5, 1.4], [0.2, 3.5, -1.1, 1.2]];
  for (const [x, y, z, r] of blobs) {
    parts.push(part(jitter(new THREE.IcosahedronGeometry(r, 1), r * 0.32, rng).translate(x, y, z), 0x6f9a3c));
  }
  return shadeByHeight(mergeGeometries(parts), 1.8, 5.6);
}

function pine(rng: Rng): THREE.BufferGeometry {
  const parts = [part(new THREE.CylinderGeometry(0.14, 0.26, 1.6, 6).translate(0, 0.8, 0), 0x5b4431)];
  for (let k = 0; k < 5; k++) {
    const r = 1.75 - k * 0.3;
    const cone = jitter(new THREE.ConeGeometry(r, 2.1, 8, 1), 0.22, rng).rotateY(k * 0.7).translate(0, 1.9 + k * 1.15, 0);
    parts.push(part(cone, k > 3 ? 0x7fa565 : 0x6b935a));
  }
  return shadeByHeight(mergeGeometries(parts), 0.8, 7.5, 0.5);
}

function palm(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bend = (y: number) => Math.pow(y / 7, 1.8) * 1.5;
  for (let k = 0; k < 6; k++) {
    const y = k * 1.2;
    const seg = new THREE.CylinderGeometry(0.17 - k * 0.012, 0.21 - k * 0.012, 1.25, 7).rotateZ(-0.05 * k);
    parts.push(part(seg.translate(bend(y + 0.6), y + 0.6, 0), k % 2 ? 0x8f7350 : 0x7d6344));
  }
  const crown = new THREE.Vector3(bend(7.2), 7.2, 0);
  for (let f = 0; f < 10; f++) {
    // Pelepah: pita melengkung ke bawah, dilipat di tulang tengah
    const yaw = (f / 10) * Math.PI * 2;
    const pos: number[] = [];
    const rows = 6;
    for (let r = 0; r < rows; r++) {
      const at = (k: number) => {
        const t = k / rows;
        return { d: t * 3.4, y: 0.75 * Math.sin(t * 2.2) - t * t * 2.3, w: 0.5 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12)) };
      };
      const a = at(r);
      const b = at(r + 1);
      for (const s of [1, -1]) {
        pos.push(a.d, a.y, 0, b.d, b.y, 0, a.d, a.y - 0.22, s * a.w);
        pos.push(b.d, b.y, 0, b.d, b.y - 0.22, s * b.w, a.d, a.y - 0.22, s * a.w);
      }
    }
    const frond = new THREE.BufferGeometry();
    frond.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    frond.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    frond.rotateY(yaw).translate(crown.x, crown.y, crown.z);
    parts.push(part(frond, f % 2 ? 0x6d9440 : 0x5b8238));
  }
  return mergeGeometries(parts);
}

function rock(rng: Rng): THREE.BufferGeometry {
  return shadeByHeight(part(jitter(new THREE.IcosahedronGeometry(1, 1), 0.5, rng).scale(1.2, 0.75, 1), 0x8b8880), -0.6, 0.7, 0.5);
}

function grassTuft(rng: Rng): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const dark = new THREE.Color(0x3c5a22);
  const light = new THREE.Color(0xa9c25a);
  for (let b = 0; b < 6; b++) {
    const a = rng() * Math.PI * 2;
    const ox = (rng() - 0.5) * 0.7;
    const oz = (rng() - 0.5) * 0.7;
    const w = 0.05;
    const h = 0.35 + rng() * 0.35;
    const lean = 0.18;
    pos.push(ox - Math.cos(a) * w, 0, oz - Math.sin(a) * w, ox + Math.cos(a) * w, 0, oz + Math.sin(a) * w,
      ox - Math.sin(a) * lean, h, oz + Math.cos(a) * lean);
    col.push(...dark.toArray(), ...dark.toArray(), ...light.toArray());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // Normal ke atas: rumput diterangi seperti tanah di bawahnya, tidak belang
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return geo;
}

/** Material vegetasi: warna vertex + goyangan angin yang makin kuat ke pucuk. */
function foliageMaterial(sway: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.7 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = worldTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
          float bendAmount = transformed.y * transformed.y * ${sway.toFixed(4)};
          transformed.x += (sin(uTime * 1.6 + phase) + 0.4 * sin(uTime * 3.7 + phase * 2.0)) * bendAmount;
        #endif`);
  };
  mat.customProgramCacheKey = () => `foliage${sway}`;
  return mat;
}

interface Species { geometry: THREE.BufferGeometry; sway: number; scale: [number, number]; tints: number[]; shadow: boolean }

interface Placement { near: number; spread: number; count: number }

/** Tebarkan satu spesies di sepanjang lintasan: rapat di dekat jalan, menipis ke luar. */
function scatter(track: TrackData, terrain: Terrain, rng: Rng, s: Species, p: Placement): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(s.geometry, foliageMaterial(s.sway), p.count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  let placed = 0;
  for (let guard = 0; placed < p.count && guard < p.count * 6; guard++) {
    const i = Math.floor(rng() * track.samples.length);
    const side = rng() < 0.5 ? 1 : -1;
    const spot = pointBeside(track, i, side * (track.halfWidth + p.near - Math.log(1 - rng() * 0.985) * p.spread));
    if (track.distToCenter(spot) < track.halfWidth + p.near || track.isOccupied(spot.x, spot.z)) continue;
    const y = terrain.heightAt(spot.x, spot.z);
    if (y < -0.45) continue; // jangan tumbuh di laut
    const k = s.scale[0] + rng() * (s.scale[1] - s.scale[0]);
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    mesh.setMatrixAt(placed, m.compose(new THREE.Vector3(spot.x, y - 0.08, spot.z), q, new THREE.Vector3(k, k * (0.9 + rng() * 0.25), k)));
    color.set(s.tints[Math.floor(rng() * s.tints.length)]);
    mesh.setColorAt(placed, color);
    placed++;
  }
  mesh.count = placed;
  mesh.castShadow = s.shadow;
  mesh.receiveShadow = !s.shadow;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Vegetasi sesuai biome. `density` 0..1 mengikuti kualitas grafis. */
export function buildVegetation(track: TrackData, terrain: Terrain, density: number): THREE.Object3D[] {
  const rng = mulberry32(42);
  const n = (count: number) => Math.round(count * density);
  const out: THREE.Object3D[] = [];
  const add = (s: Species, p: Placement) => { if (p.count > 0) out.push(scatter(track, terrain, rng, s, p)); };
  const greens = [0xffffff, 0xe6f0c8, 0xcfe0b0, 0xfff0c0];
  const biome = track.def.theme.biome;

  if (biome === 'park') {
    add({ geometry: broadleaf(rng), sway: 0.0022, scale: [0.9, 1.7], tints: [...greens, 0xffd890], shadow: true }, { near: 8, spread: 40, count: n(260) });
    add({ geometry: pine(rng), sway: 0.0012, scale: [0.9, 1.6], tints: greens, shadow: true }, { near: 12, spread: 70, count: n(240) });
    add({ geometry: rock(rng), sway: 0, scale: [0.3, 1.1], tints: [0xffffff, 0xd8d2c4], shadow: true }, { near: 6, spread: 30, count: n(60) });
  } else if (biome === 'mountain') {
    add({ geometry: pine(rng), sway: 0.0012, scale: [0.9, 2.0], tints: [0xffffff, 0xd4e4d0, 0xb9cfc0], shadow: true }, { near: 7, spread: 45, count: n(720) });
    add({ geometry: rock(rng), sway: 0, scale: [0.5, 2.4], tints: [0xffffff, 0xc8ccd4], shadow: true }, { near: 6, spread: 28, count: n(150) });
  } else if (biome === 'beach') {
    add({ geometry: palm(), sway: 0.0032, scale: [0.85, 1.35], tints: greens, shadow: true }, { near: 6.5, spread: 11, count: n(260) });
    add({ geometry: rock(rng), sway: 0, scale: [0.3, 1.0], tints: [0xf2d9b8, 0xd8b890], shadow: true }, { near: 7, spread: 14, count: n(70) });
  }

  if (density > 0.6 && biome !== 'city') {
    const tints = biome === 'beach' ? [0xffe7a0, 0xf0d890] : [0xffffff, 0xe8f0b8, 0xfff2b0];
    add({ geometry: grassTuft(rng), sway: 0.16, scale: [0.8, 1.9], tints, shadow: false },
      { near: 3.4, spread: biome === 'beach' ? 9 : 13, count: biome === 'beach' ? 1400 : 5200 });
  }
  return out;
}
