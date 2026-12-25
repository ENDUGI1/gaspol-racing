import * as THREE from 'three';
import { buildSky, blendSky } from './sky';
import type { TrackTheme } from './tracks';

/** Langit, kabut, dan matahari sebuah sesi; bisa bergeser mulus dari cerah ke hujan. */
export class Atmosphere {
  readonly sun: THREE.DirectionalLight;
  private readonly sky: THREE.Mesh;
  private readonly fog: THREE.Fog;
  private readonly sunOffset: THREE.Vector3;
  private readonly shadowAxes: THREE.Vector3[];
  private readonly colors: { fog: Pair; sun: Pair };

  constructor(private readonly scene: THREE.Scene, private readonly dry: TrackTheme, private readonly wet: TrackTheme, castShadow: boolean) {
    this.fog = new THREE.Fog(dry.sky.horizon, ...dry.fog);
    scene.fog = this.fog;
    scene.background = new THREE.Color(dry.sky.horizon); // tertutup kubah langit; cadangan saja
    this.sun = createSun(dry, castShadow);
    this.sunOffset = new THREE.Vector3(...dry.sun.dir).normalize().multiplyScalar(90);
    this.shadowAxes = shadowAxesFor(this.sunOffset);
    this.sky = buildSky(dry);
    this.colors = { fog: pair(dry.sky.horizon, wet.sky.horizon), sun: pair(dry.sun.color, wet.sun.color) };
    scene.add(this.sun, this.sun.target, this.sky);
  }

  /** @param k 0 = cerah, 1 = hujan */
  setOvercast(k: number): void {
    const { dry, wet } = this;
    const mix = (a: number, b: number) => a + (b - a) * k;
    blendSky(this.sky, dry, wet, k);
    this.fog.color.lerpColors(...this.colors.fog, k);
    this.fog.near = mix(dry.fog[0], wet.fog[0]);
    this.fog.far = mix(dry.fog[1], wet.fog[1]);
    this.sun.color.lerpColors(...this.colors.sun, k);
    this.sun.intensity = mix(dry.sun.intensity, wet.sun.intensity);
    this.scene.environmentIntensity = mix(dry.ambient, wet.ambient);
  }

  /**
   * Bayangan hanya tajam di sekitar fokus, jadi matahari ikut bergeser. Gesernya per petak penuh
   * peta bayangan, supaya tepi bayangan benda diam tidak berkerlip saat mobil melaju.
   */
  follow(focus: THREE.Vector3): void {
    const { position, target } = this.sun;
    target.position.copy(focus);
    for (const axis of this.shadowAxes) {
      const along = focus.dot(axis);
      target.position.addScaledVector(axis, Math.round(along / SHADOW_TEXEL) * SHADOW_TEXEL - along);
    }
    position.copy(target.position).add(this.sunOffset);
  }
}

/** Sumbu kanan & atas peta bayangan, dilihat dari matahari. */
function shadowAxesFor(sunDirection: THREE.Vector3): THREE.Vector3[] {
  const right = new THREE.Vector3(0, 1, 0).cross(sunDirection).normalize();
  return [right, sunDirection.clone().normalize().cross(right)];
}

const SHADOW_REACH = 48;
const SHADOW_SIZE = 2048;
const SHADOW_TEXEL = (SHADOW_REACH * 2) / SHADOW_SIZE;

type Pair = [THREE.Color, THREE.Color];
const pair = (a: number, b: number): Pair => [new THREE.Color(a), new THREE.Color(b)];

function createSun(theme: TrackTheme, castShadow: boolean): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
  sun.castShadow = castShadow;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.08;
  sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
  Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 10, far: 240 });
  return sun;
}
