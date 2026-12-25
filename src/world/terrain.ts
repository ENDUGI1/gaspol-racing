import * as THREE from 'three';
import { DRAW_ORDER } from './drawOrder';
import type { TrackData } from './TrackData';
import type { Biome } from './tracks';
import { groundTexture } from './textures';
import { worldTime } from './worldClock';

export const SEA_LEVEL = -1.1;
const SIZE = 1500;
/** Perbukitan alami baru mulai sejauh ini dari tepi jalan; di dalamnya tanah hanya mengikuti tinggi jalan. */
const FLAT_MARGIN = 9;
/** Tanah setinggi jalan persis sampai di sini dari tepinya (dinding pembatas berdiri di 2,5 m). */
const VERGE = 3.4;
/** Tanah di kolong jalan diturunkan supaya petaknya yang besar tidak menembus aspal di tanjakan. */
const UNDER_ROAD = 0.8;
const WALL_LINE = 2.6;
/** Di tempat lain cukup sedikit di bawah, supaya tidak berebut dengan bahu jalan. */
const SINK = 0.05;

const smooth = THREE.MathUtils.smoothstep;

function hash2(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy) * (1 - fx) + hash2(ix + 1, iy) * fx;
  const b = hash2(ix, iy + 1) * (1 - fx) + hash2(ix + 1, iy + 1) * fx;
  return a * (1 - fy) + b * fy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  for (let o = 0; o < octaves; o++) {
    sum += noise2(x, y) * amp;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 7.1;
    amp *= 0.5;
  }
  return sum;
}

/** Punggung gunung: puncak tajam, lembah landai. */
const ridge = (x: number, y: number) => Math.pow(1 - Math.abs(fbm(x, y, 5) * 2 - 0.97), 2.2);

/** d = jarak (m) dari batas area rata; r = jarak dari pusat sirkuit. */
const HEIGHT: Record<Biome, (x: number, z: number, d: number, r: number) => number> = {
  park: (x, z, d, r) =>
    smooth(d, 0, 45) * fbm(x * 0.018, z * 0.018) * 4.5 +
    smooth(r, 190, 520) * (18 + fbm(x * 0.006, z * 0.006) * 85),
  mountain: (x, z, d, r) =>
    smooth(d, 0, 40) * fbm(x * 0.03, z * 0.03) * 7 +
    smooth(r, 120, 380) * (25 + ridge(x * 0.0055, z * 0.0055) * 190),
  beach: (x, z, d) =>
    smooth(d, 0, 14) * fbm(x * 0.05, z * 0.05) * 1.6 - smooth(d, 12, 46) * 7,
  city: () => 0,
};

/** Seberapa jauh (m dari jalan) ketinggian sirkuit masih mengangkat tanah: pulau & kota kembali ke nol. */
const LIFT_FADE: Record<Biome, [from: number, to: number] | null> = {
  park: null, mountain: null, beach: [10, 40], city: [40, 200],
};

/** Bentuk tanah di sekitar sirkuit: setinggi jalan sampai di luar dinding, lalu berbukit bebas. */
export class Terrain {
  constructor(private track: TrackData) {}

  private get biome(): Biome { return this.track.def.theme.biome; }

  heightAt(x: number, z: number): number {
    if (this.biome === 'city' && !this.track.hilly) return 0;
    const near = this.track.nearestIndex(new THREE.Vector3(x, 0, z));
    return this.heightNear(x, z, near, this.edgeFrom(x, z, near));
  }

  /** Jarak ke tepi jalan (m, negatif = di atas aspal), diukur dari sampel terdekatnya. */
  private edgeFrom(x: number, z: number, near: number): number {
    const s = this.track.samples[near];
    return Math.hypot(x - s.x, z - s.z) - this.track.halfWidth;
  }

  private heightNear(x: number, z: number, near: number, edge: number): number {
    const d = edge - FLAT_MARGIN;
    const wild = d <= 0 ? 0 : HEIGHT[this.biome](x, z, d, Math.hypot(x, z));
    return this.track.hilly ? wild + this.lift(x, z, near, edge) : wild;
  }

  /** Tinggi tanah yang dibawa sirkuit; di antara dua ruas jalan ia menjadi lereng yang mulus. */
  private lift(x: number, z: number, near: number, edge: number): number {
    if (edge <= VERGE) return this.track.surfaceHeight(x, z, near);
    // Rata-rata berbobot jarak: tepat di tepi jalan nilainya sama dengan jalan itu
    const { samples, halfWidth } = this.track;
    const step = edge > 40 ? 8 : 1; // jauh dari jalan tidak perlu teliti
    let sum = 0;
    let weights = 0;
    for (let i = 0; i < samples.length; i += step) {
      const s = samples[i];
      const gap = Math.sqrt((x - s.x) ** 2 + (z - s.z) ** 2) - halfWidth - VERGE + 0.05;
      const w = 1 / (gap * gap);
      sum += s.y * w;
      weights += w;
    }
    const fade = LIFT_FADE[this.biome];
    let height = (sum / weights) * (fade ? 1 - smooth(edge, ...fade) : 1);
    // Pelataran rata di bawah tiap bangunan
    for (const lot of this.track.occupied) {
      const inside = 1 - smooth(Math.hypot(x - lot.x, z - lot.z), lot.r, lot.r + 5);
      if (inside > 0) height = THREE.MathUtils.lerp(height, lot.y, inside * smooth(edge, VERGE, VERGE + 1.5));
    }
    return height;
  }

  buildMesh(detailed: boolean): THREE.Mesh {
    const flat = this.biome === 'city' && !this.track.hilly;
    const segments = flat ? 1 : detailed ? 220 : 120;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, segments, segments).rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    const probe = new THREE.Vector3();
    // Petak makin rapat ke tengah: detail di dekat jalan, hemat di kejauhan
    for (let i = 0; i < pos.count; i++) {
      const x = condense(pos.getX(i));
      const z = condense(pos.getZ(i));
      if (flat) {
        pos.setXYZ(i, x, -SINK, z);
        continue;
      }
      const near = this.track.nearestIndex(probe.set(x, 0, z));
      const edge = this.edgeFrom(x, z, near);
      const sink = this.track.hilly && edge < WALL_LINE ? UNDER_ROAD : SINK;
      pos.setXYZ(i, x, this.heightNear(x, z, near, edge) - sink, z);
    }
    geo.computeVertexNormals();
    this.paint(geo);

    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 14, pos.getZ(i) / 14);

    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      vertexColors: true, map: groundTexture(), roughness: 1, envMapIntensity: 0.6,
    }));
    mesh.receiveShadow = true;
    mesh.renderOrder = DRAW_ORDER.ground;
    return mesh;
  }

  /** Warna tanah dari ketinggian & kemiringan: rumput, tanah, batu, salju, pasir basah. */
  private paint(geo: THREE.BufferGeometry): void {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const base = new THREE.Color(this.track.def.theme.ground).multiplyScalar(1.7);
    const dry = new THREE.Color(0x9a9a4e).multiplyScalar(1.5);
    const rock = new THREE.Color(0x77736c).multiplyScalar(1.4);
    const snow = new THREE.Color(0xf4f8ff).multiplyScalar(1.5);
    const wetSand = new THREE.Color(0x8a6f4c).multiplyScalar(1.3);
    const c = new THREE.Color();
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      c.copy(base);
      if (this.biome === 'park') c.lerp(dry, smooth(fbm(x * 0.02 + 40, z * 0.02, 3), 0.4, 0.75) * 0.55);
      if (this.biome === 'mountain') {
        const slope = 1 - nor.getY(i);
        c.lerp(rock, Math.max(smooth(slope, 0.12, 0.3), smooth(y, 45, 95)));
        c.lerp(snow, smooth(y + (noise2(x * 0.05, z * 0.05) - 0.5) * 30, 95, 125) * (1 - smooth(slope, 0.5, 0.75)));
      }
      if (this.biome === 'beach') c.lerp(wetSand, smooth(-y, 0.2, 1.4));
      c.toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  /** Laut di sekeliling pulau: ombak, pantulan langit, kilau matahari, dan buih di bibir pantai. */
  buildOcean(detailed: boolean): THREE.Mesh | null {
    if (this.biome !== 'beach') return null;
    const theme = this.track.def.theme;
    const segments = detailed ? 160 : 90;
    const geo = new THREE.PlaneGeometry(2600, 2600, segments, segments).rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    const depth = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = condense(pos.getX(i), 1300);
      const z = condense(pos.getZ(i), 1300);
      pos.setXYZ(i, x, SEA_LEVEL, z);
      depth[i] = SEA_LEVEL - this.heightAt(x, z);
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX,
      fragmentShader: OCEAN_FRAGMENT,
      uniforms: {
        uTime: worldTime,
        uSunDir: { value: new THREE.Vector3(...theme.sun.dir).normalize() },
        uSunColor: { value: new THREE.Color(theme.sun.color) },
        uSkyTop: { value: new THREE.Color(theme.sky.top) },
        uHorizon: { value: new THREE.Color(theme.sky.horizon) },
        uFog: { value: new THREE.Vector2(...theme.fog) },
      },
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = DRAW_ORDER.ocean;
    return mesh;
  }
}

/** Rapatkan vertex ke pusat; tepi tetap di tempatnya. */
function condense(v: number, half = SIZE / 2): number {
  const t = v / half;
  return half * (0.42 * t + 0.58 * t * t * t);
}

const OCEAN_VERTEX = /* glsl */ `
  attribute float aDepth;
  varying vec3 vWorld;
  varying float vDepth;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    vDepth = aDepth;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

const OCEAN_FRAGMENT = /* glsl */ `
  varying vec3 vWorld;
  varying float vDepth;
  uniform float uTime;
  uniform vec3 uSunDir, uSunColor, uSkyTop, uHorizon;
  uniform vec2 uFog;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float waves(vec2 p) {
    return noise(p * 0.22 + uTime * 0.35) + noise(p * 0.5 - uTime * vec2(0.5, 0.3)) * 0.5
         + noise(p * 1.3 + uTime * vec2(-0.7, 0.9)) * 0.22;
  }

  void main() {
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 v = toCam / dist;
    float e = 0.35;
    float h = waves(vWorld.xz);
    float calm = 1.0 / (1.0 + dist * 0.012);
    vec3 n = normalize(vec3((h - waves(vWorld.xz + vec2(e, 0))) * 0.9 * calm, 1.0, (h - waves(vWorld.xz + vec2(0, e))) * 0.9 * calm));

    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
    vec3 r = reflect(-v, n);
    vec3 sky = mix(uHorizon, uSkyTop, 1.0 - pow(1.0 - max(r.y, 0.0), 3.2));
    vec3 deep = vec3(0.004, 0.07, 0.11);
    vec3 shallow = vec3(0.05, 0.38, 0.36);
    vec3 water = mix(shallow, deep, smoothstep(0.2, 5.0, vDepth));
    vec3 col = mix(water, sky, clamp(fresnel, 0.0, 0.92));
    float s = max(dot(r, uSunDir), 0.0);
    col += uSunColor * (pow(s, 420.0) * 9.0 + pow(s, 40.0) * 0.35);

    // Buih: dua garis ombak yang maju-mundur di air dangkal
    float swash = sin(uTime * 0.7 + noise(vWorld.xz * 0.08) * 6.0) * 0.25;
    float edge = smoothstep(0.75, 0.1, abs(vDepth - 0.35 - swash)) * noise(vWorld.xz * 1.6 + uTime * 0.3);
    col = mix(col, vec3(1.0, 0.95, 0.9), clamp(edge * 1.3, 0.0, 0.85));

    col = mix(col, uHorizon, smoothstep(uFog.x, uFog.y, dist));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
