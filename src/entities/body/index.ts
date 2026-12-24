import * as THREE from 'three';
import { CAR_TUNING } from '../carTuning';
import { buildFormulaCar } from './formula';
import { buildRoadCar, type RoadCarSpec } from './roadCar';
import { angkot, badak, bandit, garuda, lebah, patroli, rajawali } from './specs';
import type { Role } from './surface';
import { buildWheel, type RimStyle } from './wheel';

export type { Role } from './surface';
export type BodyId = 'garuda' | 'bandit' | 'lebah' | 'hyper' | 'rajawali' | 'patroli' | 'angkot' | 'badak';

type Parts = Map<Role, THREE.BufferGeometry>;

/** Satu mobil siap pasang: bodi (tinggi dari aspal) dan rodanya. */
export interface CarBody {
  parts: Parts;
  frontWheel: Parts;
  rearWheel: Parts;
  wheelRadius: number;
  /** Ujung knalpot kiri; yang kanan cerminnya. Tinggi dari aspal. */
  exhaust: THREE.Vector3;
}

const ROAD_CARS: Record<Exclude<BodyId, 'hyper'>, { spec: RoadCarSpec; rim: RimStyle; exhaust: [x: number, y: number, z: number] }> = {
  garuda: { spec: garuda, rim: 'split', exhaust: [0.2, 0.52, -2.05] },
  bandit: { spec: bandit, rim: 'dish', exhaust: [0.5, 0.32, -2.05] },
  lebah: { spec: lebah, rim: 'mesh', exhaust: [0.09, 0.32, -1.88] },
  rajawali: { spec: rajawali, rim: 'steel', exhaust: [0.5, 0.4, -1.95] },
  patroli: { spec: patroli, rim: 'steel', exhaust: [0.5, 0.3, -2.08] },
  angkot: { spec: angkot, rim: 'mesh', exhaust: [0.45, 0.3, -1.92] },
  badak: { spec: badak, rim: 'split', exhaust: [0.59, 0.28, -2.04] },
};

const cache = new Map<BodyId, CarBody>();

/** Bodi dibangun sekali per jenis lalu dipakai bersama. */
export function carBody(id: BodyId): CarBody {
  let body = cache.get(id);
  if (!body) cache.set(id, (body = create(id)));
  return body;
}

function create(id: BodyId): CarBody {
  const { radius, width } = CAR_TUNING.wheel;
  if (id === 'hyper') {
    return {
      parts: buildFormulaCar(),
      frontWheel: buildWheel({ radius, width: 0.3, rim: 'aero' }),
      rearWheel: buildWheel({ radius, width: 0.38, rim: 'aero' }),
      wheelRadius: radius,
      exhaust: new THREE.Vector3(0.08, 0.56, -1.95),
    };
  }
  const { spec, rim, exhaust } = ROAD_CARS[id];
  const wheel = buildWheel({ radius: spec.wheelRadius, width: spec.wheelRadius > radius ? 0.32 : width * 0.86, rim });
  return { parts: buildRoadCar(spec), frontWheel: wheel, rearWheel: wheel, wheelRadius: spec.wheelRadius, exhaust: new THREE.Vector3(...exhaust) };
}
