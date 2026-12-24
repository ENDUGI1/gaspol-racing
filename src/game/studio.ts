import * as THREE from 'three';
import { glowTexture } from '../world/textures';
import type { Dock } from '../ui/menu';
import type { SceneLook } from './RenderPipeline';

/** Pemandangan di balik panel menu yang bukan balapan (garasi, podium). */
export interface MenuStage {
  readonly scene: THREE.Scene;
  readonly look: SceneLook;
  /** @param panel area yang ditutup panel UI: di kiri, atau di bawah saat layar tegak */
  update(dt: number, panel: Dock): void;
  leave(): void;
}

export const STUDIO_LOOK: SceneLook = { exposure: 0.95, ambient: 0.7, buildEnvironment: studioEnvironment };

const NIGHT_INDIGO = 0x120e2c;

/** Lantai mengilap, tabung lampu di dinding belakang, dan dua lampu sorot. */
export function buildStudio(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT_INDIGO);
  scene.fog = new THREE.Fog(NIGHT_INDIGO, 9, 24);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(26, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x15112f, roughness: 0.28, metalness: 0.5, transparent: true, opacity: 0.86 })
  );
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2).translate(0, 0.006, 0),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x3a3478, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(floor, pool);

  // Tabung lampu studio di dinding belakang
  const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbfe0ff).multiplyScalar(1.5) });
  for (let i = -5; i <= 5; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 4.4, 0.06), tube);
    const a = i * 0.24;
    bar.position.set(Math.sin(a) * 12, 2.2, -Math.cos(a) * 12);
    bar.rotation.z = -0.14;
    scene.add(bar);
  }

  const key = new THREE.SpotLight(0xfff0dc, 95, 22, 0.55, 0.8, 1.8);
  key.position.set(4.5, 6, 5);
  const rim = new THREE.SpotLight(0x7fc4ff, 170, 22, 0.6, 0.8, 1.8);
  rim.position.set(-6, 4.5, -5);
  scene.add(key, key.target, rim, rim.target);
  return scene;
}

/** Softbox di atas & samping: yang membuat lekuk bodi terbaca lewat pantulan. */
function studioEnvironment(): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10151d);
  const boxes: [size: [number, number], pos: [number, number, number], power: number, color: number][] = [
    [[9, 2.2], [0, 7, 0], 7, 0xffffff],
    [[7, 1.4], [0, 3, 8], 3.5, 0xfff2e2],
    [[5, 2], [8, 2.6, 0], 4, 0xffe2c4],
    [[5, 2], [-8, 2.6, 0], 4, 0x9fd0ff],
  ];
  for (const [[w, h], pos, power, color] of boxes) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    );
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  }
  return scene;
}
