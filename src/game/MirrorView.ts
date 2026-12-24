import * as THREE from 'three';
import type { RaceSession } from './RaceSession';

const WIDTH = 384;
const HEIGHT = 90;

/** Spion kokpit sungguhan: pemandangan ke belakang dirender ke tekstur kaca spion. */
export class MirrorView {
  private readonly target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, { type: THREE.HalfFloatType });
  private readonly camera = new THREE.PerspectiveCamera(17, WIDTH / HEIGHT, 0.2, 700);
  private skip = false;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    // Cermin membalik kiri-kanan
    this.target.texture.wrapS = THREE.RepeatWrapping;
    this.target.texture.repeat.x = -1;
  }

  get texture(): THREE.Texture { return this.target.texture; }

  /** Dipanggil tiap frame selama kamera kokpit; cukup digambar selang satu frame. */
  render(session: RaceSession): void {
    this.skip = !this.skip;
    if (this.skip) return;
    const { group } = session.car;
    // Di belakang bodi: mobil sendiri otomatis tidak ikut terlihat
    this.camera.position.set(0, 0.95, -2.1).applyQuaternion(group.quaternion).add(group.position);
    this.camera.lookAt(new THREE.Vector3(0, 0.55, -40).applyQuaternion(group.quaternion).add(group.position));

    session.setNameplatesVisible(false); // tulisannya akan terbaca terbalik
    const { shadowMap } = this.renderer;
    shadowMap.autoUpdate = false; // pakai ulang bayangan frame utama
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear();
    this.renderer.render(session.scene, this.camera);
    this.renderer.setRenderTarget(null);
    shadowMap.autoUpdate = true;
    session.setNameplatesVisible(true);
  }
}
