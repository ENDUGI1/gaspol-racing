import * as THREE from 'three';
import { CarVisual } from '../entities/CarVisual';
import type { CarPreset } from '../entities/carPresets';
import { CAR_FLOOR_Y } from '../world/models';
import { glowTexture } from '../world/textures';
import type { SceneLook } from './RenderPipeline';

const SPIN_SPEED = 0.32;
const FOV = 34;
const CAR_HALF_SPAN = 2.5;
const PLATFORM_RADIUS = 3.3;

/** Ruang pamer garasi: mobil di panggung berputar, lantai mengilap, lampu studio. Seret untuk memutar. */
export class Showroom {
  readonly scene = new THREE.Scene();
  readonly look: SceneLook = { exposure: 1.05, ambient: 0.9, buildEnvironment: studioEnvironment };

  private readonly stage = new THREE.Group();
  private car: CarVisual | null = null;
  /** Kembaran terbalik di bawah lantai tembus pandang: pantulan tanpa render tambahan. */
  private mirror: CarVisual | null = null;
  private shownId = '';
  private angle = 0.7;
  private entrance = 1;
  private dragX: number | null = null;

  constructor(canvas: HTMLElement, private camera: THREE.PerspectiveCamera) {
    this.scene.background = new THREE.Color(0x090d14);
    this.scene.fog = new THREE.Fog(0x090d14, 9, 24);
    this.scene.add(this.stage);
    this.buildSet();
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

  /** @param panelWidth lebar panel UI di kiri (px); mobil digeser ke ruang kosong di sebelahnya */
  update(dt: number, panelWidth: number): void {
    if (this.dragX === null) this.angle += dt * SPIN_SPEED;
    this.entrance = Math.min(1, this.entrance + dt * 1.6);
    const ease = 1 - Math.pow(1 - this.entrance, 3);
    this.stage.rotation.y = this.angle - (1 - ease) * 1.4;

    // Mundur secukupnya supaya mobil muat di area kosong, di rasio layar apa pun
    const portrait = window.innerHeight > window.innerWidth;
    const freeWidth = window.innerWidth - (portrait ? 0 : panelWidth);
    const halfFov = THREE.MathUtils.degToRad(FOV / 2);
    const fit = CAR_HALF_SPAN / (Math.tan(halfFov) * (freeWidth / window.innerHeight));
    const dist = Math.max(7.2, fit) + (1 - ease) * 2.2;
    this.camera.fov = FOV;
    this.camera.position.set(0, dist * 0.2 + (1 - ease) * 0.7, dist);
    this.camera.lookAt(0, 0.55, 0);
  }

  leave(): void {
    this.dragX = null;
  }

  private buildSet(): void {
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(26, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x0c1119, roughness: 0.28, metalness: 0.5, transparent: true, opacity: 0.86 })
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(PLATFORM_RADIUS, PLATFORM_RADIUS + 0.05, 96).rotateX(-Math.PI / 2).translate(0, 0.012, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4438).multiplyScalar(2.6) })
    );
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2).translate(0, 0.006, 0),
      new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x27394f, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.scene.add(floor, ring, pool);

    // Tabung lampu studio di dinding belakang
    const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbfe0ff).multiplyScalar(1.5) });
    for (let i = -5; i <= 5; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 4.4, 0.06), tube);
      const a = i * 0.24;
      bar.position.set(Math.sin(a) * 12, 2.2, -Math.cos(a) * 12);
      bar.rotation.z = -0.14;
      this.scene.add(bar);
    }

    const key = new THREE.SpotLight(0xfff0dc, 210, 22, 0.55, 0.8, 1.8);
    key.position.set(4.5, 6, 5);
    const rim = new THREE.SpotLight(0x7fc4ff, 260, 22, 0.6, 0.8, 1.8);
    rim.position.set(-6, 4.5, -5);
    this.scene.add(key, key.target, rim, rim.target);
  }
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
