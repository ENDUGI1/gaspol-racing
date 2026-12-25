import * as THREE from 'three';
import type { TrackTheme } from './tracks';
import { DRAW_ORDER } from './drawOrder';
import { worldTime } from './worldClock';

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    // Hanya rotasi kamera: kubah selalu "tak terhingga" jauhnya
    vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uTop, uHorizon, uGround, uSunDir, uSunColor, uCloudLight, uCloudShade;
  uniform float uClouds, uNight, uDisc, uTime;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
    return s;
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    float sun = max(dot(d, uSunDir), 0.0);
    vec3 col = mix(uHorizon, uTop, 1.0 - pow(1.0 - up, 3.2));

    // Pendar di sekitar matahari / bulan
    col += uSunColor * (pow(sun, 5.0) * 0.10 + pow(sun, 60.0) * 0.30) * (1.0 - uNight * 0.75);
    col += uSunColor * uDisc * smoothstep(0.99935, 0.9996, sun) * mix(14.0, 5.0, uNight);

    // Bintang
    if (uNight > 0.5 && d.y > 0.02) {
      vec2 g = vec2(atan(d.z, d.x) * 90.0, d.y * 130.0);
      vec2 cell = floor(g);
      float h = hash(cell);
      vec2 off = vec2(hash(cell + 3.1), hash(cell + 7.7)) * 0.6 + 0.2;
      float star = step(0.955, h) * smoothstep(0.16, 0.0, length(fract(g) - off));
      col += star * (0.6 + 0.4 * sin(uTime * 2.0 + h * 90.0)) * smoothstep(0.02, 0.3, d.y) * 1.6;
    }

    // Awan: fbm di bidang datar di atas kepala, diterangi dari arah matahari
    if (d.y > 0.005 && uClouds > 0.0) {
      vec2 uv = d.xz / (d.y + 0.14) * 1.15 + uTime * 0.008;
      float n = fbm(uv);
      float cover = smoothstep(1.0 - uClouds, 1.28 - uClouds, n + 0.12);
      cover *= 1.0 - 0.85 * smoothstep(0.994, 0.9995, sun); // awan menipis di depan matahari
      float lit = clamp(0.55 + (n - fbm(uv + uSunDir.xz * 0.22)) * 3.0, 0.0, 1.0);
      vec3 cloud = mix(uCloudShade, uCloudLight, lit) + uSunColor * pow(sun, 10.0) * 0.35 * (1.0 - uNight);
      col = mix(col, cloud, cover * smoothstep(0.005, 0.14, d.y) * 0.94);
    }

    col = mix(col, uGround, smoothstep(0.0, -0.06, d.y));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function skyMesh(theme: TrackTheme, ground: THREE.Color, disc: boolean): THREE.Mesh {
  const { sky, sun } = theme;
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(sky.top) },
      uHorizon: { value: new THREE.Color(sky.horizon) },
      uGround: { value: ground },
      uSunDir: { value: new THREE.Vector3(...sun.dir).normalize() },
      uSunColor: { value: new THREE.Color(sun.color) },
      uCloudLight: { value: new THREE.Color(sky.cloudLight) },
      uCloudShade: { value: new THREE.Color(sky.cloudShade) },
      uClouds: { value: sky.clouds },
      uNight: { value: theme.night ? 1 : 0 },
      uDisc: { value: disc ? 1 : 0 },
      uTime: worldTime,
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = DRAW_ORDER.sky;
  return mesh;
}

/** Geser warna & tutupan awan sebuah kubah langit di antara dua suasana (k = 0..1). */
export function blendSky(sky: THREE.Mesh, a: TrackTheme, b: TrackTheme, k: number): void {
  const { uniforms } = sky.material as THREE.ShaderMaterial;
  const mix = (name: string, from: number, to: number) =>
    (uniforms[name].value as THREE.Color).set(from).lerp(scratch.set(to), k);
  mix('uTop', a.sky.top, b.sky.top);
  mix('uHorizon', a.sky.horizon, b.sky.horizon);
  mix('uGround', a.sky.horizon, b.sky.horizon);
  mix('uCloudLight', a.sky.cloudLight, b.sky.cloudLight);
  mix('uCloudShade', a.sky.cloudShade, b.sky.cloudShade);
  mix('uSunColor', a.sun.color, b.sun.color);
  uniforms.uClouds.value = a.sky.clouds + (b.sky.clouds - a.sky.clouds) * k;
}
const scratch = new THREE.Color();

/** Langit yang terlihat pemain. Di bawah horizon warnanya sama dengan kabut. */
export function buildSky(theme: TrackTheme): THREE.Mesh {
  return skyMesh(theme, new THREE.Color(theme.sky.horizon), true);
}

/**
 * Scene kecil untuk dibakar jadi environment map: langit yang sama tanpa piringan
 * matahari (mencegah bintik terang) dan dengan warna tanah di bawah horizon.
 */
export function buildEnvironmentScene(theme: TrackTheme): THREE.Scene {
  const scene = new THREE.Scene();
  scene.add(skyMesh(theme, new THREE.Color(theme.ground), false));
  if (theme.night) addCityGlow(scene);
  return scene;
}

/** Pantulan kota di bodi mobil: deretan lampu & neon yang hanya ada di environment map. */
function addCityGlow(scene: THREE.Scene): void {
  const strips: [color: number, power: number, angle: number, y: number, w: number][] = [
    [0xffd9a0, 9, 0.3, 4.5, 2.5], [0xffd9a0, 9, 1.9, 4.8, 2.5], [0xffd9a0, 9, 3.6, 4.5, 2.5], [0xffd9a0, 9, 5.1, 4.8, 2.5],
    [0x18d8ff, 5, 1.1, 1.2, 5], [0xff2bb4, 5, 2.8, 1.2, 5], [0x7c5cff, 4, 4.4, 1.6, 5], [0xffa726, 4, 5.9, 1.0, 4],
  ];
  for (const [color, power, angle, y, w] of strips) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.5, 0.1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) })
    );
    mesh.position.set(Math.cos(angle) * 7, y, Math.sin(angle) * 7);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  }
}
