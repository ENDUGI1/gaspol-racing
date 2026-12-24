import * as THREE from 'three';
import { CarVisual } from '../entities/CarVisual';
import type { CarPreset } from '../entities/carPresets';
import { Confetti } from '../world/confetti';
import type { Dock } from '../ui/menu';
import { CAR_FLOOR_Y } from '../entities/carTuning';
import { nameplateTexture } from '../world/textures';
import { disposeGeometries } from './RenderPipeline';
import { buildStudio, STUDIO_LOOK, type MenuStage } from './studio';

export interface PodiumEntry { name: string; preset: CarPreset }

/** Posisi x dan tinggi panggung untuk juara 1, 2, 3. */
const STEPS: [x: number, height: number, color: number][] = [
  [0, 1.15, 0xffc21a],
  [-3.9, 0.75, 0xc8d0da],
  [3.9, 0.45, 0xc98850],
];
const FOV = 38;
const HALF_SPAN = 6.2;

/** Panggung juara di akhir musim: tiga mobil teratas dan hujan konfeti. */
export class Podium implements MenuStage {
  readonly scene = buildStudio();
  readonly look = STUDIO_LOOK;
  private readonly confetti: Confetti;
  private time = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera, top: PodiumEntry[]) {
    this.scene.fog = null; // kameranya jauh lebih mundur daripada di garasi
    top.slice(0, STEPS.length).forEach((entry, i) => this.addStep(entry, i));
    this.confetti = new Confetti(this.scene, 420);
  }

  update(dt: number, panel: Dock): void {
    this.time += dt;
    this.confetti.update(dt, new THREE.Vector3());
    const portrait = window.innerHeight > window.innerWidth;
    const freeAspect = (window.innerWidth - (portrait ? 0 : panel.width)) / window.innerHeight;
    const dist = Math.max(9, HALF_SPAN / (Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * freeAspect));
    const sway = Math.sin(this.time * 0.25) * 0.28;
    this.camera.fov = FOV;
    this.camera.position.set(Math.sin(sway) * dist, 2.3 + dist * 0.06, Math.cos(sway) * dist);
    this.camera.lookAt(0, 1.1, 0);
  }

  leave(): void {
    disposeGeometries(this.scene);
  }

  private addStep({ name, preset }: PodiumEntry, place: number): void {
    const [x, height, color] = STEPS[place];
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, height, 4.4).translate(x, height / 2, 0),
      new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.35, metalness: 0.4 })
    );
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(3.64, 0.05, 4.44).translate(x, height, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6) })
    );
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 0.4).translate(x, height * 0.5, 2.23),
      new THREE.MeshBasicMaterial({ map: nameplateTexture(`${place + 1}  ${name}`, `#${color.toString(16)}`), transparent: true })
    );
    const car = new CarVisual(preset);
    car.group.position.set(x, height - CAR_FLOOR_Y + 0.02, 0);
    car.group.rotation.y = 0.42;
    car.group.scale.setScalar(0.86);
    car.setNight(true);
    const spot = new THREE.SpotLight(place === 0 ? 0xffe6b8 : 0xf4f6ff, place === 0 ? 420 : 260, 24, 0.42, 0.7, 1.8);
    spot.position.set(x * 0.8 + 1.2, 7.5, 6);
    spot.target.position.set(x, height + 0.4, 0);
    this.scene.add(block, edge, plate, car.group, spot, spot.target);
  }
}
