import * as THREE from 'three';
import { CAR_FLOOR_Y } from './carTuning';
import { glowTexture } from '../world/textures';

const RED = new THREE.Color(1, 0.09, 0.06);
const BLUE = new THREE.Color(0.08, 0.3, 1);
const CYCLE_S = 0.72; // satu putaran merah-biru
const ROOF = { x: 0.28, y: 1.55 + CAR_FLOOR_Y, z: -0.3 };

/** Kilat sirene di atap patroli: halo merah-biru bergantian + sapuan cahayanya di aspal. */
export class SirenLights {
  private readonly halos: THREE.Sprite[];
  private readonly wash: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private phase = Math.random() * CYCLE_S;

  /** @param strength 1 = malam; siang butuh lebih sedikit supaya tidak terlihat seperti kabut warna */
  constructor(parent: THREE.Object3D, private readonly strength: number) {
    this.halos = [BLUE, RED].map((color, i) => {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture(), color: color.clone().multiplyScalar(2.6), blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
      }));
      halo.position.set(i === 0 ? ROOF.x : -ROOF.x, ROOF.y, ROOF.z);
      return halo;
    });
    this.wash = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: glowTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
        polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -30,
      })
    );
    this.wash.position.y = CAR_FLOOR_Y + 0.05;
    parent.add(...this.halos, this.wash);
  }

  update(dt: number, on: boolean): void {
    this.phase = (this.phase + dt) % CYCLE_S;
    const k = this.phase / CYCLE_S;
    const blueTurn = k < 0.5;
    // Dua kedipan cepat tiap giliran, seperti lampu strobo asli
    const beat = (k * 2) % 1;
    const flash = on ? (beat < 0.22 || (beat > 0.36 && beat < 0.62) ? 1 : 0.12) : 0;
    this.halos.forEach((halo, i) => {
      const lit = (i === 0) === blueTurn ? flash : flash * 0.08;
      halo.visible = lit > 0;
      halo.material.opacity = lit * (0.45 + 0.55 * this.strength);
      halo.scale.setScalar(1 + lit * 1.5);
    });
    this.wash.visible = on;
    this.wash.material.color.copy(blueTurn ? BLUE : RED);
    this.wash.material.opacity = flash * 0.42 * this.strength;
  }
}
