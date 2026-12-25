import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Car } from '../entities/Car';
import { CARS } from '../entities/carPresets';
import type { TrackData } from '../world/TrackData';
import type { InputState } from '../ui/controls/Input';

const NEUTRAL: InputState = { steer: 0, throttle: 0, brake: 0, handbrake: false, nitro: false, lookBack: false };
const DT = 1 / 60;

/** Satu babak uji: tahan input ini selama sekian detik. */
export interface Phase extends Partial<InputState> { seconds: number }

/**
 * Lapangan datar tanpa grafis untuk mengukur handling dari konsol:
 *   __lab('merah', [{ seconds: 5, throttle: 1 }, { seconds: 2, throttle: 1, steer: 1, handbrake: true }])
 * Baris hasil: [detik, km/h, laju putar rad/s, percepatan samping m/s², slip m/s, sudut slip °, gigi]
 */
export function runLab(carId: string, phases: Phase[], every = 0.25, grip = 1): number[][] {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setTranslation(0, -1, 0).setFriction(1));
  const spawn = { pos: new THREE.Vector3(0, 0.8, 0), yaw: 0 };
  const preset = { ...(CARS.find((c) => c.id === carId) ?? CARS[0]) };
  const car = new Car(world, new THREE.Scene(), {} as TrackData, preset, spawn);
  const rows: number[][] = [];
  const stride = Math.round(every / DT);
  let tick = 0;
  let heading = 0;
  for (const { seconds, ...input } of phases) {
    for (let k = 0; k < Math.round(seconds / DT); k++, tick++) {
      car.update(DT, { ...NEUTRAL, ...input }, { onGrass: false, gripMul: grip });
      world.step();
      car.postPhysics();
      const v = car.body.linvel();
      const next = Math.atan2(v.x, v.z);
      const turn = Math.atan2(Math.sin(next - heading), Math.cos(next - heading)) / DT;
      heading = next;
      if (tick % stride) continue;
      const speed = Math.hypot(v.x, v.z);
      const f = car.forwardDir();
      const slip = Math.atan2(f.x, f.z) - next;
      const deg = (Math.atan2(Math.sin(slip), Math.cos(slip)) * 180) / Math.PI;
      rows.push([tick * DT, speed * 3.6, car.body.angvel().y, turn * speed, car.lateralSlip(), speed > 1 ? deg : 0, car.gearInfo().gear].map((n) => +n.toFixed(1)));
    }
  }
  world.free();
  return rows;
}
