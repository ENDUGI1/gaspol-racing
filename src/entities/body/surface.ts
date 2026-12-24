import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Peran material bagian mobil; carPaint memberi tampilannya. */
export type Role =
  | 'paint' | 'paintDark' | 'accent' | 'glass' | 'head' | 'tail' | 'alloy' | 'rubber'
  | 'trim' | 'carbon' | 'caliper' | 'sirenBlue' | 'sirenRed' | 'livery';

export type Knots = readonly (readonly [z: number, value: number])[];
export type Curve = (z: number) => number;
/** Permukaan parametrik: u = posisi memanjang (z), v = posisi melintang. */
export type Surface = (u: number, v: number) => THREE.Vector3;

/** Kurva mulus lewat titik-titik (kubik monoton: tidak pernah melampaui titiknya). */
export function curve(knots: Knots): Curve {
  const pts = [...knots].sort((a, b) => a[0] - b[0]);
  const n = pts.length;
  const slope = pts.slice(1).map(([x, y], i) => (y - pts[i][1]) / (x - pts[i][0]));
  const tangent = pts.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (z) => {
    if (z <= pts[0][0]) return pts[0][1];
    if (z >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (z > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0];
    const t = (z - pts[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * tangent[i]
      + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * tangent[i + 1];
  };
}

export function steps(from: number, to: number, count: number): number[] {
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

/** Jaring segitiga dari permukaan parametrik; normal halus di dalam jaring, tajam di tepinya. */
export function sheet(surface: Surface, us: number[], vs: number[], flip = false): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  us.forEach((u, i) => vs.forEach((v, j) => {
    const p = surface(u, v);
    position.push(p.x, p.y, p.z);
    uv.push(i / (us.length - 1), 1 - j / (vs.length - 1));
  }));
  const row = vs.length;
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < row - 1; j++) {
      const a = i * row + j;
      const [b, c, d] = [a + row, a + 1, a + row + 1];
      if (flip) index.push(a, c, b, b, c, d);
      else index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Permukaan yang sama, digeser keluar sejauh `gap` — untuk kaca, lampu, dan stiker yang menempel. */
export function raised(surface: Surface, gap: number, flip = false): Surface {
  const E = 1e-3;
  return (u, v) => {
    const p = surface(u, v);
    const du = surface(u + E, v).sub(surface(u - E, v));
    const dv = surface(u, v + E).sub(surface(u, v - E));
    const normal = du.cross(dv);
    if (normal.lengthSq() < 1e-14) return p;
    return p.addScaledVector(normal.normalize(), flip ? -gap : gap);
  };
}

export const mirrored = (surface: Surface): Surface => (u, v) => {
  const p = surface(u, v);
  p.x = -p.x;
  return p;
};

/** Mengumpulkan potongan geometri per peran material, lalu menggabungkannya jadi satu mesh per peran. */
export class PartBin {
  private readonly parts = new Map<Role, THREE.BufferGeometry[]>();

  add(role: Role, geometry: THREE.BufferGeometry): this {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(flat.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') flat.deleteAttribute(name);
    }
    if (!this.parts.has(role)) this.parts.set(role, []);
    this.parts.get(role)!.push(flat);
    return this;
  }

  /** Dua salinan cermin kiri-kanan. */
  pair(role: Role, geometry: THREE.BufferGeometry): this {
    this.add(role, geometry.clone());
    return this.add(role, mirrorGeometry(geometry));
  }

  box(role: Role, size: [number, number, number], at: [number, number, number], rotation: [number, number, number] = [0, 0, 0]): this {
    return this.add(role, block(size, at, rotation));
  }

  boxPair(role: Role, size: [number, number, number], at: [number, number, number], rotation: [number, number, number] = [0, 0, 0]): this {
    return this.pair(role, block(size, at, rotation));
  }

  build(): Map<Role, THREE.BufferGeometry> {
    const merged = new Map<Role, THREE.BufferGeometry>();
    for (const [role, list] of this.parts) merged.set(role, mergeGeometries(list)!);
    return merged;
  }
}

/** Balok dengan tepi atas sedikit menyempit supaya tidak terlihat seperti kardus. */
export function block(size: [number, number, number], at: [number, number, number], rotation: [number, number, number] = [0, 0, 0]): THREE.BufferGeometry {
  return new THREE.BoxGeometry(...size)
    .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)))
    .translate(...at);
}

export function mirrorGeometry(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flipped = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).scale(-1, 1, 1);
  // Cermin membalik arah segitiga; tukar dua titik supaya tetap menghadap keluar
  for (const name of ['position', 'normal', 'uv']) {
    const attr = flipped.getAttribute(name);
    if (!attr) continue;
    for (let i = 0; i < attr.count; i += 3) {
      for (let k = 0; k < attr.itemSize; k++) {
        const b = attr.getComponent(i + 1, k);
        attr.setComponent(i + 1, k, attr.getComponent(i + 2, k));
        attr.setComponent(i + 2, k, b);
      }
    }
  }
  return flipped;
}
