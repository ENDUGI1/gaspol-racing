import * as THREE from 'three';
import { curve, mirrored, PartBin, sheet, steps, type Role, type Surface } from './surface';

/** Mobil formula: tub ramping, sidepod, sayap depan-belakang, halo, dan pembalap yang terlihat. */
export function buildFormulaCar(): Map<Role, THREE.BufferGeometry> {
  const bin = new PartBin();

  // Tub: penampang bulat dari moncong sampai penutup mesin
  const width = curve([[2.05, 0.07], [1.5, 0.15], [0.8, 0.26], [0.2, 0.36], [-0.6, 0.32], [-1.3, 0.2], [-1.85, 0.1]]);
  const top = curve([[2.05, 0.34], [1.4, 0.46], [0.8, 0.58], [0.45, 0.62], [-0.35, 0.66], [-0.45, 0.96], [-0.8, 0.9], [-1.4, 0.66], [-1.85, 0.5]]);
  const floor = curve([[2.05, 0.22], [1.2, 0.2], [0.6, 0.12], [-1.85, 0.2]]);
  const tub: Surface = (z, a) => {
    const [cx, sy] = [Math.cos(a * Math.PI), Math.sin(a * Math.PI)];
    const mid = (top(z) + floor(z)) / 2;
    const soft = (n: number) => Math.sign(n) * Math.abs(n) ** 0.72;
    return new THREE.Vector3(soft(cx) * width(z), mid + soft(sy) * (top(z) - mid), z);
  };
  bin.add('paint', sheet(tub, steps(-1.85, 2.05, 60), steps(-1, 1, 26), true));
  bin.add('trim', new THREE.SphereGeometry(0.09, 10, 8).scale(0.8, 0.7, 1).translate(0, 0.28, 2.04));

  // Sidepod dengan mulut udara
  const podTop = curve([[0.55, 0.52], [0.1, 0.55], [-0.6, 0.46], [-1.25, 0.28]]);
  const podOut = curve([[0.55, 0.72], [0.2, 0.78], [-0.5, 0.7], [-1.25, 0.34]]);
  const pod: Surface = (z, a) => {
    const t = a * Math.PI * 0.5;
    const soft = (n: number) => Math.max(0, n) ** 0.6;
    return new THREE.Vector3(0.2 + (podOut(z) - 0.2) * soft(Math.sin(t)), 0.13 + (podTop(z) - 0.13) * soft(Math.cos(t)), z);
  };
  bin.add('paint', sheet(pod, steps(-1.25, 0.55, 24), steps(0, 1, 12)));
  bin.add('paint', sheet(mirrored(pod), steps(-1.25, 0.55, 24), steps(0, 1, 12), true));
  bin.boxPair('trim', [0.42, 0.32, 0.03], [0.5, 0.33, 0.55]);
  bin.box('carbon', [1.5, 0.03, 2.5], [0, 0.12, -0.35]);
  bin.boxPair('accent', [0.02, 0.05, 1.3], [0.77, 0.4, -0.02]);

  // Sayap depan bertingkat
  bin.box('accent', [1.84, 0.025, 0.3], [0, 0.17, 2.02], [-0.08, 0, 0]);
  bin.boxPair('paint', [0.68, 0.02, 0.17], [0.56, 0.24, 1.88], [-0.32, 0, 0.05]);
  bin.boxPair('carbon', [0.025, 0.22, 0.46], [0.92, 0.24, 1.96]);
  bin.boxPair('carbon', [0.03, 0.12, 0.2], [0.07, 0.24, 2.0]);

  // Sayap belakang
  bin.box('paint', [1.24, 0.035, 0.34], [0, 0.98, -1.86], [-0.16, 0, 0]);
  bin.box('accent', [1.24, 0.025, 0.2], [0, 1.08, -2.0], [-0.5, 0, 0]);
  bin.boxPair('carbon', [0.03, 0.62, 0.52], [0.63, 0.84, -1.9]);
  bin.boxPair('carbon', [0.03, 0.44, 0.16], [0.1, 0.76, -1.78], [0.12, 0, 0]);
  bin.box('tail', [0.12, 0.2, 0.05], [0, 0.44, -1.9]);
  bin.box('carbon', [0.9, 0.2, 0.3], [0, 0.24, -1.72], [0.3, 0, 0]);
  bin.boxPair('tail', [0.03, 0.18, 0.02], [0.63, 0.98, -2.17]);

  // Kokpit terbuka, pembalap, halo
  bin.add('trim', new THREE.CylinderGeometry(0.25, 0.25, 0.05, 20).scale(0.92, 1, 1.75).translate(0, 0.635, 0.05));
  bin.add('accent', new THREE.SphereGeometry(0.15, 18, 14).scale(0.95, 1.05, 1.1).translate(0, 0.78, -0.08));
  bin.add('glass', new THREE.SphereGeometry(0.153, 16, 6, 0, Math.PI, Math.PI * 0.36, Math.PI * 0.2).scale(0.96, 1.05, 1.12).translate(0, 0.78, -0.08));
  const halo = new THREE.CatmullRomCurve3([[0.27, 0.66, -0.36], [0.27, 0.9, -0.1], [0.2, 0.93, 0.2], [0, 0.93, 0.36], [-0.2, 0.93, 0.2], [-0.27, 0.9, -0.1], [-0.27, 0.66, -0.36]]
    .map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  bin.add('carbon', new THREE.TubeGeometry(halo, 30, 0.026, 7));
  bin.box('carbon', [0.03, 0.34, 0.05], [0, 0.78, 0.4], [0.35, 0, 0]);
  bin.add('trim', new THREE.CylinderGeometry(0.1, 0.13, 0.05, 16).rotateX(Math.PI / 2).translate(0, 0.84, -0.4));
  bin.box('trim', [0.02, 0.16, 0.62], [0, 0.84, -1.05], [0.22, 0, 0]);
  bin.boxPair('paint', [0.14, 0.07, 0.05], [0.47, 0.7, 0.42]);
  bin.boxPair('carbon', [0.2, 0.02, 0.03], [0.34, 0.66, 0.42]);

  // Lengan suspensi menuju roda
  for (const [z, inner, y] of [[1.25, 0.14, 0.4], [-1.25, 0.18, 0.42]] as const) {
    for (const dz of [-0.2, 0.2]) {
      for (const dy of [0.06, -0.1]) bin.pair('carbon', rod([inner, y + dy, z + dz], [0.7, 0.35 + dy * 0.7, z]));
    }
  }
  return bin.build();
}

function rod(from: [number, number, number], to: [number, number, number]): THREE.BufferGeometry {
  const path = new THREE.LineCurve3(new THREE.Vector3(...from), new THREE.Vector3(...to));
  return new THREE.TubeGeometry(path, 1, 0.014, 5);
}
