import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint } from '../ribbon';
import { AD_ROWS } from '../textures';

type Triple = [number, number, number];
/** solid = cat/beton, glow = menyala sendiri, sign = potongan atlas papan nama, poster = reklame besar */
export type Layer = 'solid' | 'glow' | 'sign' | 'poster';

export interface Placement { pos: THREE.Vector3; yaw: number }

/**
 * Gambar rancang satu bangunan: kumpulan geometri per lapis material.
 * Muka bangunan menghadap +Z lokal, lantai di y = 0.
 */
export class Blueprint {
  readonly layers = new Map<Layer, THREE.BufferGeometry[]>();
  /** Titik duduk penonton (koordinat lokal). */
  readonly seats: THREE.Vector3[] = [];

  add(color: number, geometry: THREE.BufferGeometry, layer: 'solid' | 'glow' = 'solid'): this {
    return this.push(layer, tint(bare(geometry), color));
  }

  box(color: number, size: Triple, at: Triple, rotation: Triple = [0, 0, 0], layer: 'solid' | 'glow' = 'solid'): this {
    return this.add(color, new THREE.BoxGeometry(...size)
      .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
      .translate(...at), layer);
  }

  /** Batang bulat antara dua titik. */
  rod(color: number, from: Triple, to: Triple, radius = 0.06, sides = 6): this {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const axis = b.clone().sub(a);
    const spin = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
    return this.add(color, new THREE.CylinderGeometry(radius, radius, axis.length(), sides)
      .applyQuaternion(spin).translate(...a.add(b).multiplyScalar(0.5).toArray()));
  }

  /** Papan nama dari satu baris atlas (perbandingan 8:1). */
  sign(row: number, width: number, at: Triple, rotation: Triple = [0, 0, 0]): this {
    return this.push('sign', panel(width, width / 8, at, rotation, 1 - (row + 1) / AD_ROWS, 1 - row / AD_ROWS));
  }

  /** Reklame besar (2:1); `index` 0 = atas, 1 = bawah di tekstur poster. */
  poster(index: 0 | 1, width: number, at: Triple, rotation: Triple = [0, 0, 0]): this {
    return this.push('poster', panel(width, width / 2, at, rotation, index === 0 ? 0.5 : 0, index === 0 ? 1 : 0.5));
  }

  private push(layer: Layer, geometry: THREE.BufferGeometry): this {
    if (!this.layers.has(layer)) this.layers.set(layer, []);
    this.layers.get(layer)!.push(geometry);
    return this;
  }
}

/** Menampung semua bangunan di lokasi, lalu membangunnya jadi satu mesh per lapis. */
export class BuildSite {
  private readonly layers = new Map<Layer, THREE.BufferGeometry[]>();

  /** @returns titik duduk bangunan itu dalam koordinat dunia */
  place(plan: Blueprint, { pos, yaw }: Placement): THREE.Vector3[] {
    const world = new THREE.Matrix4().makeRotationY(yaw).setPosition(pos);
    for (const [layer, list] of plan.layers) {
      if (!this.layers.has(layer)) this.layers.set(layer, []);
      this.layers.get(layer)!.push(...list.map((geometry) => geometry.clone().applyMatrix4(world)));
    }
    return plan.seats.map((seat) => seat.clone().applyMatrix4(world));
  }

  finish(scene: THREE.Scene, materials: Record<Layer, THREE.Material>): void {
    for (const [layer, list] of this.layers) {
      const mesh = new THREE.Mesh(mergeGeometries(list), materials[layer]);
      mesh.castShadow = layer === 'solid';
      mesh.receiveShadow = layer === 'solid';
      scene.add(mesh);
    }
  }
}

function panel(width: number, height: number, at: Triple, rotation: Triple, v0: number, v1: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height)
    .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
    .translate(...at);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? v1 : v0);
  return geometry.toNonIndexed();
}

function bare(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  return flat;
}
