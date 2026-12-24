import * as THREE from 'three';
import type { Terrain } from './terrain';
import type { TrackData } from './TrackData';
import { mulberry32 } from './rng';
import { adAtlasTexture, AD_ROWS, SPONSOR_ROWS } from './textures';

/** Gedung menancap sedalam ini supaya tidak menggantung di lereng. */
const FOUNDATION = 6;

interface Building { x: number; z: number; w: number; d: number; h: number; ground: number }

const NEON = [0x25e6ff, 0xff2bd0, 0xffa726, 0x7c5cff];

/** Fasad gedung: grid jendela dihitung di shader, jadi 300 gedung = satu draw call. */
function facadeMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a2d3a, roughness: 0.55, metalness: 0.2 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBox; varying vec3 vFace; varying float vSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vBox = position * size;
        vFace = normal;
        vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.071);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBox; varying vec3 vFace; varying float vSeed;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (abs(vFace.y) < 0.5) {
          vec2 grid = (abs(vFace.x) > 0.5 ? vBox.zy : vBox.xy) / vec2(1.9, 2.9);
          vec2 cell = floor(grid);
          vec2 f = fract(grid);
          float pane = step(0.16, f.x) * step(f.x, 0.84) * step(0.22, f.y) * step(f.y, 0.8);
          float r = h21(cell + vSeed * 91.0);
          float lit = step(0.58, r) * (0.35 + h21(cell + 5.0) * 0.9);
          vec3 tone = mix(vec3(1.0, 0.72, 0.38), vec3(0.55, 0.78, 1.0), step(0.6, fract(r * 7.3 + vSeed)));
          // Di kejauhan jendela lebih kecil dari piksel: ganti dengan rata-ratanya supaya tidak berkedip
          float blur = smoothstep(0.35, 1.1, max(fwidth(grid.x), fwidth(grid.y)));
          totalEmissiveRadiance += tone * mix(pane * lit, 0.13, blur) * 1.15;
        }`);
  };
  mat.customProgramCacheKey = () => 'facade';
  return mat;
}

/** Kota di sekeliling sirkuit malam: gedung berjendela, garis neon, dan papan iklan menyala. */
export function buildCity(track: TrackData, terrain: Terrain, density: number): THREE.Object3D[] {
  const rng = mulberry32(77);
  const cell = 21;
  const reach = 15;
  const probe = new THREE.Vector3();
  const buildings: Building[] = [];
  for (let gx = -reach; gx <= reach; gx++) {
    for (let gz = -reach; gz <= reach; gz++) {
      const w = 11 + rng() * 6;
      const d = 11 + rng() * 6;
      const x = gx * cell + (rng() - 0.5) * 3;
      const z = gz * cell + (rng() - 0.5) * 3;
      const skip = rng() < 0.1;
      const clearance = track.distToCenter(probe.set(x, 0, z)) - track.halfWidth - Math.hypot(w, d) / 2;
      if (skip || clearance < 5 || track.isOccupied(x, z, Math.hypot(w, d) / 2) || rng() > 0.35 + density) continue;
      // Rendah di dekat trek supaya tidak menutup pandangan, menjulang di belakang
      const h = 7 + rng() * 9 + THREE.MathUtils.smoothstep(clearance, 8, 90) * (14 + Math.pow(rng(), 2.2) * 85);
      buildings.push({ x, z, w, d, h, ground: terrain.heightAt(x, z) });
    }
  }

  const box = new THREE.BoxGeometry(1, 1, 1);
  const towers = new THREE.InstancedMesh(box, facadeMaterial(), buildings.length);
  const neonCount = Math.ceil(buildings.length * 0.45) * 2;
  const neon = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0xffffff }), neonCount);
  const m = new THREE.Matrix4();
  const color = new THREE.Color();
  let n = 0;
  buildings.forEach((b, i) => {
    m.makeScale(b.w, b.h + FOUNDATION, b.d).setPosition(b.x, b.ground + (b.h - FOUNDATION) / 2, b.z);
    towers.setMatrixAt(i, m);
    towers.setColorAt(i, color.setHSL(0.62 + rng() * 0.12, 0.2, 0.35 + rng() * 0.4));
    if (rng() < 0.45 && n + 2 <= neonCount) {
      color.set(NEON[Math.floor(rng() * NEON.length)]).multiplyScalar(2.4);
      // Bingkai atap menyala
      neon.setMatrixAt(n, m.makeScale(b.w + 0.3, 0.28, b.d + 0.3).setPosition(b.x, b.ground + b.h - 0.6, b.z));
      neon.setColorAt(n++, color);
      const corner = rng() < 0.5 ? 1 : -1;
      neon.setMatrixAt(n, m.makeScale(0.3, b.h * 0.8, 0.3).setPosition(b.x + corner * b.w / 2, b.ground + b.h * 0.55, b.z + b.d / 2));
      neon.setColorAt(n++, color);
    }
  });
  neon.count = n;
  return [towers, neon, ...buildSigns(track, buildings, rng)];
}

/** Papan iklan LED di gedung yang dekat dengan trek, menghadap ke jalan. */
function buildSigns(track: TrackData, buildings: Building[], rng: () => number): THREE.Object3D[] {
  const near = buildings.filter((b) => track.distToCenter(new THREE.Vector3(b.x, 0, b.z)) < track.halfWidth + 34);
  const mat = new THREE.MeshBasicMaterial({ map: adAtlasTexture(), color: new THREE.Color(1.5, 1.5, 1.5) });
  const group = new THREE.Group();
  near.filter((_, i) => i % 2 === 0).slice(0, 18).forEach((b) => {
    const road = track.samples[track.nearestIndex(new THREE.Vector3(b.x, 0, b.z))];
    const dx = road.x - b.x;
    const dz = road.z - b.z;
    const alongX = Math.abs(dx) > Math.abs(dz);
    const width = Math.min(alongX ? b.d : b.w, 13) * 0.92;
    const geo = new THREE.PlaneGeometry(width, width / 5);
    const row = Math.floor(rng() * SPONSOR_ROWS);
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / AD_ROWS);
    const sign = new THREE.Mesh(geo, mat);
    const height = b.ground + Math.min(b.h - 2, 7.5);
    if (alongX) {
      sign.position.set(b.x + Math.sign(dx) * (b.w / 2 + 0.12), height, b.z);
      sign.rotation.y = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      sign.position.set(b.x, height, b.z + Math.sign(dz) * (b.d / 2 + 0.12));
      sign.rotation.y = dz > 0 ? 0 : Math.PI;
    }
    group.add(sign);
  });
  return [group];
}
