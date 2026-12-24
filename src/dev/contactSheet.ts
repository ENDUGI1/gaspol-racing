import * as THREE from 'three';
import { CarVisual } from '../entities/CarVisual';
import { BOT_PRESETS, CARS } from '../entities/carPresets';
import { BuildSite, type Blueprint } from '../world/structures/Blueprint';
import { adAtlasTexture, posterTexture } from '../world/textures';

interface SheetGame { pipeline: { renderer: THREE.WebGLRenderer; scene: THREE.Scene } }

function photograph(objects: THREE.Object3D[], view: { from: [number, number, number]; at: [number, number, number]; fov?: number }): void {
  const { renderer, scene: live } = (window as unknown as { __game: { instance: SheetGame } }).__game.instance.pipeline;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8f98a6);
  scene.environment = live.environment;
  scene.environmentIntensity = 1.4;
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.position.set(4, 7, 6);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5f636c }));
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2), sun, floor, ...objects);

  const camera = new THREE.PerspectiveCamera(view.fov ?? 30, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(...view.from);
  camera.lookAt(...view.at);
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);

  let shot = document.getElementById('shot') as HTMLCanvasElement | null;
  if (!shot) {
    shot = document.createElement('canvas');
    shot.id = 'shot';
    shot.style.cssText = 'position:fixed;inset:0;z-index:99999;width:100%;height:100%';
    shot.addEventListener('click', () => shot!.remove());
    document.body.append(shot);
  }
  shot.width = renderer.domElement.width;
  shot.height = renderer.domElement.height;
  shot.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
}

/** Foto mobil berjajar di studio terang. Klik gambar untuk menutup. */
export function carSheet(indices: number[], angle = 0.65, distance = 9, height = 2.4): void {
  const all = [...CARS, ...BOT_PRESETS];
  photograph(indices.map((i, k) => {
    const car = new CarVisual(all[i]);
    car.group.position.set((k - (indices.length - 1) / 2) * 4.4, 0.755, 0);
    car.group.rotation.y = angle;
    return car.group;
  }), { from: [0, height, distance], at: [0, 0.6, 0] });
}

/** Foto bangunan berjajar; nama lapis mengikuti Blueprint. */
export function planSheet(plans: Blueprint[], spacing = 14, distance = 34, height = 8, yaw = -0.5): void {
  const holder = new THREE.Scene();
  const site = new BuildSite();
  plans.forEach((plan, k) => site.place(plan, { pos: new THREE.Vector3((k - (plans.length - 1) / 2) * spacing, 0, 0), yaw }));
  site.finish(holder, {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    sign: new THREE.MeshStandardMaterial({ map: adAtlasTexture() }),
    poster: new THREE.MeshStandardMaterial({ map: posterTexture() }),
  });
  photograph([holder], { from: [0, height, distance], at: [0, 3, 0], fov: 38 });
}
