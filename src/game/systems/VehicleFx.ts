import * as THREE from 'three';
import type { Car } from '../../entities/Car';
import { ParticlePool, Rain } from '../../world/particles';
import { SkidMarks } from '../../world/skidmarks';

/** Efek visual dari ban & cuaca: asap drift, debu rumput, bekas ban, hujan. */
export class VehicleFx {
  private smoke: ParticlePool;
  private dust: ParticlePool;
  private skids: SkidMarks;
  private rain: Rain | null;

  constructor(scene: THREE.Scene, rainy: boolean) {
    this.smoke = new ParticlePool(scene, 0xdddddd, 0.9);
    this.dust = new ParticlePool(scene, 0xa5885c, 0.8);
    this.skids = new SkidMarks(scene);
    this.rain = rainy ? new Rain(scene) : null;
  }

  update(dt: number, car: Car, state: { drifting: boolean; onGrass: boolean; speedKmh: number }, cameraPos: THREE.Vector3): void {
    if (state.drifting && !state.onGrass) {
      const v = car.body.linvel();
      const velDir = new THREE.Vector3(v.x, 0, v.z);
      for (const side of [0, 1] as const) {
        const wheel = car.rearWheelWorld(side);
        if (Math.random() < dt * 45) this.smoke.emit(wheel, 0.35, 1.4);
        this.skids.stamp(wheel, velDir);
      }
    }
    if (state.onGrass && state.speedKmh > 25) {
      for (const side of [0, 1] as const) {
        if (Math.random() < dt * 30) this.dust.emit(car.rearWheelWorld(side), 0.5, 1.0);
      }
    }
    this.smoke.update(dt);
    this.dust.update(dt);
    this.rain?.update(dt, cameraPos);
  }
}
