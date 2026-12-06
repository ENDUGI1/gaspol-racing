import * as THREE from 'three';
import type { TrackData } from './TrackData';

/** Gerbang Checkpoint Rush: dua pilar + palang menyala. Dipindah-pindah, tidak dibuat ulang. */
export class RushGate {
  private readonly group = new THREE.Group();
  /** Posisi gerbang sebagai fraksi lintasan 0..1. */
  progress = 0;

  constructor(scene: THREE.Scene, private track: TrackData) {
    const hw = track.halfWidth;
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x222831 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x58e0ff });
    for (const sx of [-hw + 0.6, hw - 0.6]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.6, 8), pillarMat);
      pillar.position.set(sx, 2.3, 0);
      this.group.add(pillar);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 - 1, 0.5, 0.25), glowMat);
    beam.position.y = 4.4;
    this.group.add(beam);
    scene.add(this.group);
  }

  moveTo(progress: number): void {
    this.progress = ((progress % 1) + 1) % 1;
    const idx = Math.floor(this.progress * this.track.samples.length);
    const p = this.track.samples[idx];
    const tan = this.track.tangents[idx];
    this.group.position.set(p.x, 0, p.z);
    this.group.rotation.y = Math.atan2(tan.x, tan.z);
  }

  /** Apakah posisi lintasan `carProgress` sedang melintasi gerbang? */
  isPassedBy(carProgress: number): boolean {
    let d = carProgress - this.progress;
    if (d > 0.5) d -= 1;
    if (d < -0.5) d += 1;
    return Math.abs(d) < 0.012;
  }
}
