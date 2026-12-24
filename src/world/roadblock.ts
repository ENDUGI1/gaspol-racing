import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CarVisual } from '../entities/CarVisual';
import { PATROL_PRESET } from '../entities/carPresets';
import { CAR_FLOOR_Y } from '../entities/carTuning';
import { SirenLights } from '../entities/SirenLights';
import { barricade } from './structures/plans';
import { leftAt, pointBeside } from './edge';
import type { TrackData } from './TrackData';
import { WALL_GAP } from './trackside';

const BARRICADES = 8;
const BARRICADE_SPACING = 2.15;
const CAR_LENGTH = 4;
const CAR_HEIGHT_OFFSET = -CAR_FLOOR_Y;
const HIDDEN = { x: 0, y: -50, z: 0 };

interface Prop { body: RAPIER.RigidBody; object: THREE.Object3D }

/**
 * Blokade jalan: mobil patroli melintang + palang belang, dengan satu celah untuk lolos.
 * Satu set benda dipakai berulang, jadi memasangnya di tengah balapan tidak membuat patah-patah.
 */
export class Roadblock {
  /** Sampel lintasan tempat blokade berdiri; null = sedang tidak dipasang. */
  index: number | null = null;
  /** Tengah celah relatif garis tengah (m, + = kiri). */
  gap = 0;

  private readonly car: Prop;
  private readonly barricades: Prop[];
  private readonly siren: SirenLights;

  constructor(world: RAPIER.World, scene: THREE.Scene, private readonly track: TrackData) {
    const visual = new CarVisual(PATROL_PRESET);
    const night = track.def.theme.night === true;
    visual.setNight(night);
    this.siren = new SirenLights(visual.group, night ? 1 : 0.45);
    this.car = {
      object: visual.group,
      body: addBody(world, RAPIER.ColliderDesc.cuboid(0.9, 0.55, 1.8).setTranslation(0, -0.2, 0).setDensity(110).setFriction(0.7), 0.6),
    };

    const plan = barricade();
    const solid = mergeGeometries(plan.layers.get('solid')!);
    const lamp = mergeGeometries(plan.layers.get('glow')!);
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1, 1, 1).multiplyScalar(night ? 3 : 1.6) });
    this.barricades = Array.from({ length: BARRICADES }, () => {
      const object = new THREE.Group();
      const boards = new THREE.Mesh(solid, paint);
      boards.castShadow = true;
      object.add(boards, new THREE.Mesh(lamp, glow));
      return {
        object,
        // Ringan: terpental saat ditabrak, hanya mencuri sedikit kecepatan
        body: addBody(world, RAPIER.ColliderDesc.cuboid(0.95, 0.5, 0.2).setDensity(28).setFriction(0.6), 0.9),
      };
    });
    scene.add(this.car.object, ...this.barricades.map((b) => b.object));
    this.remove();
  }

  /** @param gapWidth lebar celah (m) */
  place(index: number, gap: number, gapWidth: number): void {
    this.index = index;
    this.gap = gap;
    const edge = this.track.halfWidth + WALL_GAP - 0.4;
    const tan = this.track.tangents[index];
    const across = Math.atan2(tan.x, tan.z);
    const sides = [[-edge, gap - gapWidth / 2], [gap + gapWidth / 2, edge]] as const;
    // Mobil patroli berdiri di sisi yang lebih lebar, moncongnya menghadap celah
    const carSide = sides[0][1] - sides[0][0] > sides[1][1] - sides[1][0] ? 0 : 1;

    const spots: number[] = [];
    sides.forEach(([from, to], side) => {
      let start = from;
      let end = to;
      if (side === carSide) {
        const carAt = side === 0 ? to - CAR_LENGTH / 2 : from + CAR_LENGTH / 2;
        this.put(this.car, carAt, CAR_HEIGHT_OFFSET, across + (side === 0 ? Math.PI / 2 : -Math.PI / 2) + 0.22);
        if (side === 0) end = to - CAR_LENGTH - 0.3;
        else start = from + CAR_LENGTH + 0.3;
      }
      const count = Math.max(0, Math.floor((end - start) / BARRICADE_SPACING));
      const step = (end - start) / Math.max(1, count);
      for (let i = 0; i < count; i++) spots.push(start + step * (i + 0.5));
    });
    this.barricades.forEach((prop, i) => {
      if (i < spots.length) this.put(prop, spots[i], 0.52, across);
      else hide(prop);
    });
  }

  remove(): void {
    this.index = null;
    hide(this.car);
    this.barricades.forEach(hide);
  }

  /** Samakan gambar dengan fisika & kedipkan sirene. */
  update(dt: number): void {
    if (this.index === null) return;
    for (const { body, object } of [this.car, ...this.barricades]) {
      const p = body.translation();
      const q = body.rotation();
      object.position.set(p.x, p.y, p.z);
      object.quaternion.set(q.x, q.y, q.z, q.w);
    }
    this.siren.update(dt, true);
  }

  /** Titik tengah celah di dunia. */
  gapPoint(): THREE.Vector3 {
    return pointBeside(this.track, this.index ?? 0, this.gap);
  }

  private put(prop: Prop, offset: number, height: number, yaw: number): void {
    const at = this.track.samples[this.index!].clone().addScaledVector(leftAt(this.track, this.index!), offset);
    const { body, object } = prop;
    body.setEnabled(true);
    body.setTranslation({ x: at.x, y: at.y + height, z: at.z }, true);
    body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    object.visible = true;
  }
}

function addBody(world: RAPIER.World, collider: RAPIER.ColliderDesc, damping: number): RAPIER.RigidBody {
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(HIDDEN.x, HIDDEN.y, HIDDEN.z).setLinearDamping(damping).setAngularDamping(1.4).setCcdEnabled(true)
  );
  world.createCollider(collider, body);
  return body;
}

function hide({ body, object }: Prop): void {
  body.setEnabled(false);
  body.setTranslation(HIDDEN, false);
  object.visible = false;
}
