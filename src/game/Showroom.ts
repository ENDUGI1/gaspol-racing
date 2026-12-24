import * as THREE from 'three';
import { CarVisual } from '../entities/CarVisual';
import type { CarPreset } from '../entities/carPresets';
import type { Dock } from '../ui/menu';
import { CAR_FLOOR_Y } from '../entities/carTuning';
import { buildStudio, STUDIO_LOOK, type MenuStage } from './studio';

const SPIN_SPEED = 0.32;
const FOV = 34;
const CAR_HALF_SPAN = 2.5;
const PLATFORM_RADIUS = 3.3;

/** Ruang pamer garasi: mobil di panggung berputar, lantai mengilap, lampu studio. Seret untuk memutar. */
export class Showroom implements MenuStage {
  readonly scene = buildStudio();
  readonly look = STUDIO_LOOK;

  private readonly stage = new THREE.Group();
  private car: CarVisual | null = null;
  /** Kembaran terbalik di bawah lantai tembus pandang: pantulan tanpa render tambahan. */
  private mirror: CarVisual | null = null;
  private shownId = '';
  private angle = 0.7;
  private entrance = 1;
  private dragX: number | null = null;

  constructor(canvas: HTMLElement, private camera: THREE.PerspectiveCamera) {
    this.scene.add(this.stage, glowRing());
    canvas.addEventListener('pointerdown', (e) => { this.dragX = e.clientX; });
    window.addEventListener('pointermove', (e) => {
      if (this.dragX === null) return;
      this.angle += (e.clientX - this.dragX) * 0.009;
      this.dragX = e.clientX;
    });
    window.addEventListener('pointerup', () => { this.dragX = null; });
  }

  show(preset: CarPreset): void {
    if (preset.id !== this.shownId) {
      this.shownId = preset.id;
      this.stage.remove(...[this.car?.group, this.mirror?.group].filter((g): g is THREE.Group => !!g));
      this.car = new CarVisual(preset);
      this.car.group.position.y = -CAR_FLOOR_Y;
      this.mirror = new CarVisual(preset);
      this.mirror.group.position.y = CAR_FLOOR_Y;
      this.mirror.group.scale.y = -1;
      for (const visual of [this.car, this.mirror]) visual.setNight(true);
      this.stage.add(this.car.group, this.mirror.group);
      this.entrance = 0;
    }
    this.car?.setPaint(preset.color);
    this.mirror?.setPaint(preset.color);
  }

  update(dt: number, panel: Dock): void {
    if (this.dragX === null) this.angle += dt * SPIN_SPEED;
    this.entrance = Math.min(1, this.entrance + dt * 1.6);
    const ease = 1 - Math.pow(1 - this.entrance, 3);
    this.stage.rotation.y = this.angle - (1 - ease) * 1.4;

    // Mundur secukupnya supaya mobil muat di area kosong, di rasio layar apa pun
    const portrait = window.innerHeight > window.innerWidth;
    const freeWidth = window.innerWidth - (portrait ? 0 : panel.width);
    const halfFov = THREE.MathUtils.degToRad(FOV / 2);
    const fit = CAR_HALF_SPAN / (Math.tan(halfFov) * (freeWidth / window.innerHeight));
    const dist = Math.max(7.2, fit) + (1 - ease) * 2.2;
    // Di layar tegak kameranya mundur jauh; kabut ikut mundur supaya mobil tidak tenggelam
    const fog = this.scene.fog as THREE.Fog;
    fog.near = dist + 2;
    fog.far = dist + 17;
    this.camera.fov = FOV;
    this.camera.position.set(0, dist * 0.2 + (1 - ease) * 0.7, dist);
    this.camera.lookAt(0, 0.55, 0);
  }

  leave(): void {
    this.dragX = null;
  }
}

function glowRing(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.RingGeometry(PLATFORM_RADIUS, PLATFORM_RADIUS + 0.05, 96).rotateX(-Math.PI / 2).translate(0, 0.012, 0),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc21a).multiplyScalar(2.6) })
  );
}
