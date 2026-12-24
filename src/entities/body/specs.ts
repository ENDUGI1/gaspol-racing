import * as THREE from 'three';
import type { RoadCarKit, RoadCarSpec } from './roadCar';

/** Kaca spion samping: tangkai + rumah spion sewarna bodi. */
function mirrors({ bin }: RoadCarKit, x: number, y: number, z: number): void {
  bin.pair('paint', new THREE.SphereGeometry(0.1, 12, 8).scale(1.15, 0.62, 0.7).translate(x + 0.13, y, z));
  bin.boxPair('trim', [0.14, 0.025, 0.04], [x + 0.03, y - 0.04, z]);
}

function exhausts({ bin }: RoadCarKit, xs: number[], y: number, z: number, r = 0.055): void {
  for (const x of xs) {
    bin.pair('alloy', new THREE.CylinderGeometry(r, r, 0.16, 14, 1, true).rotateX(Math.PI / 2).translate(x, y, z));
    bin.pair('trim', new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.02, 14).rotateX(Math.PI / 2).translate(x, y, z + 0.02));
  }
}

/** Sayap belakang di atas dua tiang. */
function wing({ bin }: RoadCarKit, o: { width: number; y: number; z: number; from: number; chord: number }): void {
  bin.box('carbon', [o.width, 0.03, o.chord], [0, o.y, o.z], [-0.12, 0, 0]);
  bin.box('accent', [o.width, 0.05, 0.03], [0, o.y + 0.045, o.z - o.chord / 2]);
  bin.boxPair('carbon', [0.03, 0.17, o.chord + 0.06], [o.width / 2, o.y - 0.02, o.z]);
  bin.boxPair('carbon', [0.03, o.y - o.from, 0.14], [o.width * 0.3, (o.y + o.from) / 2, o.z + 0.05], [0.18, 0, 0]);
}

function plate(kit: RoadCarKit, y: number): void {
  kit.face('trim', -1, [0.44, 0.13], [0, y], 0.03);
}

/** Garuda GT: supercar mesin tengah, moncong rendah & sayap lebar. */
export const garuda: RoadCarSpec = {
  nose: 1.99, tail: -1.93,
  top: [[1.99, 0.46], [1.7, 0.56], [1.25, 0.64], [0.8, 0.72], [0, 0.83], [-0.7, 0.88], [-1.3, 0.9], [-1.93, 0.88]],
  plan: [[1.99, 0.62], [1.88, 0.78], [1.6, 0.87], [1.25, 0.9], [0.2, 0.87], [-0.6, 0.9], [-1.25, 0.95], [-1.8, 0.9], [-1.93, 0.82]],
  sill: [[1.99, 0.15], [0, 0.17], [-1.4, 0.18], [-1.93, 0.36]],
  crease: 0.6, shoulder: 0.82, fender: [0.17, 0.09], flare: 0.035, scoop: 0.12, noseRake: 0.55, tailRake: 0.2,
  wheelRadius: 0.35, arch: 0.4,
  cabin: {
    roof: [[1.02, 0.66], [0.6, 0.92], [0.12, 1.12], [-0.3, 1.15], [-0.85, 1.06], [-1.55, 0.86]],
    base: 0.73, roofWidth: 0.5, windshield: [0.14, 0.98], rearWindow: [-1.4, -0.62], sideWindows: [[-0.72, 0.68]],
  },
  details(kit) {
    const { bin, hood, flank, door, patch, face } = kit;
    patch('trim', hood, [1.36, 1.95], [0.6, 0.93], true, 0.004);
    patch('head', hood, [1.44, 1.9], [0.68, 0.76], true);
    patch('head', hood, [1.8, 1.9], [0.66, 0.9], true);
    patch('trim', hood, [1.05, 1.32], [0.18, 0.5], true);
    patch('accent', hood, [0.95, 1.96], [-0.11, 0.11]);
    patch('trim', door, [-0.82, -0.42], [0.08, 0.72], true, 0.012);
    patch('accent', flank, [-1.5, 1.5], [0.86, 0.98], true);
    face('trim', 1, [0.9, 0.12], [0, 0.26], 0.06);
    face('trim', 1, [0.2, 0.14], [0.5, 0.3], 0.08, 0.25);
    bin.box('carbon', [1.36, 0.03, 0.34], [0, 0.13, 1.99]);
    bin.boxPair('carbon', [0.24, 0.03, 0.3], [0.76, 0.13, 1.84], [0, 0.5, 0]);
    bin.boxPair('carbon', [0.2, 0.02, 0.12], [0.78, 0.32, 1.86], [0, 0.4, 0.3]);
    bin.boxPair('carbon', [0.05, 0.08, 1.5], [0.9, 0.16, 0]);
    face('trim', -1, [1.5, 0.2], [0, 0.7], 0.05);
    face('tail', -1, [1.46, 0.045], [0, 0.76], 0.09);
    face('tail', -1, [0.26, 0.04], [0.6, 0.67], 0.09, -0.12);
    for (const x of [0.16, 0.42, 0.66]) bin.boxPair('carbon', [0.025, 0.12, 0.36], [x, 0.27, -1.78], [0.3, 0, 0]);
    exhausts(kit, [0.2], 0.52, -1.95, 0.07);
    wing(kit, { width: 1.66, y: 1.16, z: -1.76, from: 0.86, chord: 0.32 });
    mirrors(kit, 0.72, 0.92, 0.62);
    kit.livery(door, [-0.4, 0.78], [0.02, 0.86]);
  },
};

/** Bandit Drift: coupe Jepang berhidung panjang, spatbor lebar dibaut, sayap tinggi. */
export const bandit: RoadCarSpec = {
  nose: 2.02, tail: -1.92,
  top: [[2.02, 0.66], [1.85, 0.74], [1.25, 0.8], [0.7, 0.86], [0, 0.89], [-1.1, 0.92], [-1.92, 0.93]],
  plan: [[2.02, 0.72], [1.92, 0.82], [1.6, 0.86], [1.25, 0.87], [0, 0.84], [-1.25, 0.88], [-1.8, 0.86], [-1.92, 0.8]],
  sill: [[2.02, 0.16], [1.2, 0.18], [-1.92, 0.24]],
  crease: 0.66, shoulder: 0.88, fender: [0.06, 0.06], flare: 0.09, scoop: 0.05, noseRake: 0.12, tailRake: 0.05,
  wheelRadius: 0.35, arch: 0.4,
  cabin: {
    roof: [[0.74, 0.84], [0.42, 1.08], [0.1, 1.25], [-0.45, 1.29], [-0.95, 1.18], [-1.5, 0.92]],
    base: 0.74, roofWidth: 0.55, windshield: [0.1, 0.7], rearWindow: [-1.4, -0.66], sideWindows: [[-0.3, 0.46], [-0.86, -0.36]],
  },
  details(kit) {
    const { bin, hood, flank, door, patch, face } = kit;
    face('trim', 1, [1.22, 0.24], [0, 0.31], 0.05);
    face('alloy', 1, [0.9, 0.17], [0, 0.31], 0.06);
    face('trim', 1, [0.36, 0.12], [0.5, 0.61], 0.04, -0.04);
    face('head', 1, [0.26, 0.075], [0.52, 0.61], 0.07, -0.04);
    face('trim', 1, [0.5, 0.06], [0, 0.6], 0.05);
    bin.box('carbon', [1.56, 0.03, 0.3], [0, 0.14, 1.96]);
    bin.boxPair('carbon', [0.16, 0.02, 0.2], [0.86, 0.36, 1.84], [0, 0, 0.35]);
    patch('trim', hood, [0.9, 1.15], [0.16, 0.5], true);
    patch('trim', hood, [1.3, 1.42], [-0.16, 0.16]);
    patch('accent', hood, [0.78, 1.98], [0.56, 0.62], true);
    patch('accent', flank, [-1.9, 1.95], [0.8, 0.97], true);
    bin.boxPair('carbon', [0.05, 0.1, 1.5], [0.86, 0.18, 0]);
    face('trim', -1, [1.5, 0.17], [0, 0.72], 0.04);
    // Empat lampu bulat, ciri khas coupe lawas
    for (const x of [0.38, 0.6]) {
      bin.pair('tail', new THREE.CylinderGeometry(0.07, 0.07, 0.08, 20).rotateX(Math.PI / 2).translate(x, 0.72, -1.93));
      bin.pair('trim', new THREE.TorusGeometry(0.076, 0.012, 6, 20).translate(x, 0.72, -1.97));
    }
    face('trim', -1, [1.3, 0.16], [0, 0.32], 0.06);
    plate(kit, 0.52);
    bin.add('alloy', new THREE.CylinderGeometry(0.075, 0.07, 0.24, 16, 1, true).rotateX(Math.PI / 2).translate(0.42, 0.3, -1.98));
    bin.add('trim', new THREE.CylinderGeometry(0.068, 0.068, 0.02, 16).rotateX(Math.PI / 2).translate(0.42, 0.3, -1.98));
    wing(kit, { width: 1.6, y: 1.28, z: -1.72, from: 0.9, chord: 0.3 });
    mirrors(kit, 0.74, 0.97, 0.5);
    kit.livery(door, [-0.78, 0.78], [0.02, 0.9]);
  },
};

/** Lebah Grip: hot hatch pendek, atap tinggi, bergaris lebah. */
export const lebah: RoadCarSpec = {
  nose: 1.84, tail: -1.74,
  top: [[1.84, 0.68], [1.68, 0.78], [1.25, 0.86], [0.9, 0.92], [0, 0.95], [-1.74, 0.98]],
  plan: [[1.84, 0.66], [1.72, 0.8], [1.4, 0.86], [0, 0.85], [-1.3, 0.87], [-1.62, 0.84], [-1.74, 0.76]],
  sill: [[1.84, 0.18], [0, 0.2], [-1.74, 0.26]],
  crease: 0.68, shoulder: 0.86, fender: [0.05, 0.03], flare: 0.06, scoop: 0.045, noseRake: 0.16, tailRake: 0.06,
  wheelRadius: 0.35, arch: 0.4,
  cabin: {
    roof: [[1.0, 0.9], [0.62, 1.2], [0.25, 1.4], [-0.3, 1.46], [-1.1, 1.43], [-1.42, 1.34], [-1.7, 0.96]],
    base: 0.76, roofWidth: 0.6, windshield: [0.26, 0.96], rearWindow: [-1.66, -1.38], sideWindows: [[-0.12, 0.72], [-0.82, -0.2], [-1.3, -0.9]],
  },
  details(kit) {
    const { bin, hood, flank, door, roof, patch, face } = kit;
    for (const x of [0.52]) {
      bin.pair('head', new THREE.CylinderGeometry(0.115, 0.115, 0.08, 24).rotateX(Math.PI / 2 - 0.16).translate(x, 0.6, 1.79));
      bin.pair('trim', new THREE.TorusGeometry(0.125, 0.018, 8, 24).rotateX(-0.16).translate(x, 0.6, 1.83));
    }
    face('trim', 1, [0.72, 0.1], [0, 0.6], 0.05);
    face('accent', 1, [0.7, 0.018], [0, 0.65], 0.07);
    face('trim', 1, [1.1, 0.17], [0, 0.32], 0.06);
    face('head', 1, [0.12, 0.05], [0.5, 0.34], 0.08);
    bin.box('carbon', [1.5, 0.03, 0.26], [0, 0.16, 1.82]);
    // Garis lebah di kap & atap
    for (const x of [0.12, 0.42]) {
      patch('accent', hood, [0.98, 1.82], [x, x + 0.16], true);
      patch('accent', roof, [-1.36, 0.22], [x, x + 0.18], true);
    }
    patch('accent', flank, [-1.7, 1.7], [0.82, 0.98], true);
    bin.boxPair('trim', [0.05, 0.1, 1.6], [0.86, 0.2, 0]);
    bin.box('paint', [1.14, 0.04, 0.34], [0, 1.44, -1.5], [0.12, 0, 0]);
    bin.box('tail', [0.3, 0.025, 0.02], [0, 1.41, -1.67]);
    face('tail', -1, [0.14, 0.26], [0.64, 0.82], 0.06);
    face('trim', -1, [1.3, 0.18], [0, 0.34], 0.06);
    plate(kit, 0.62);
    exhausts(kit, [0.09], 0.32, -1.78);
    mirrors(kit, 0.76, 1.02, 0.72);
    kit.livery(door, [-0.78, 0.78], [0.02, 0.88]);
  },
};

/** Rajawali 4x4: kotak, tinggi, siap lumpur. */
export const rajawali: RoadCarSpec = {
  nose: 1.8, tail: -1.72,
  top: [[1.8, 1.0], [1.5, 1.06], [0.7, 1.09], [-1.72, 1.1]],
  plan: [[1.8, 0.72], [1.7, 0.78], [0, 0.78], [-1.62, 0.78], [-1.72, 0.74]],
  sill: [[1.8, 0.52], [1, 0.42], [-1, 0.42], [-1.72, 0.52]],
  crease: 0.98, shoulder: 0.95, fender: [0, 0], flare: 0.02, scoop: 0.02, noseRake: 0.03, tailRake: 0.02,
  wheelRadius: 0.43, arch: 0.5,
  cabin: {
    roof: [[0.72, 1.06], [0.62, 1.4], [0.48, 1.68], [0.3, 1.76], [-1.5, 1.76], [-1.64, 1.7], [-1.7, 1.08]],
    base: 0.75, roofWidth: 0.68, windshield: [0.42, 0.715], rearWindow: null, sideWindows: [[-0.2, 0.44], [-0.9, -0.3], [-1.52, -1.0]],
  },
  details(kit) {
    const { bin, hood, door, patch, face } = kit;
    // Spatbor karet menonjol
    for (const z of [1.25, -1.25]) {
      const flare = new THREE.TorusGeometry(0.53, 0.07, 6, 20, Math.PI).scale(1, 1, 2.2).rotateY(Math.PI / 2);
      bin.pair('trim', flare.translate(0.84, 0.43, z));
    }
    face('trim', 1, [1.1, 0.3], [0, 0.83], 0.05);
    for (let i = -3; i <= 3; i++) bin.box('accent', [0.05, 0.24, 0.03], [i * 0.1, 0.83, 1.81]);
    bin.pair('head', new THREE.CylinderGeometry(0.115, 0.115, 0.07, 22).rotateX(Math.PI / 2).translate(0.54, 0.84, 1.8));
    bin.box('trim', [1.66, 0.16, 0.24], [0, 0.55, 1.86]);
    // Bull bar & derek
    const bar = new THREE.CatmullRomCurve3([[-0.55, 0.55, 1.98], [-0.5, 0.92, 2.02], [0, 0.97, 2.03], [0.5, 0.92, 2.02], [0.55, 0.55, 1.98]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    bin.add('trim', new THREE.TubeGeometry(bar, 24, 0.035, 8));
    bin.box('alloy', [0.4, 0.1, 0.08], [0, 0.56, 1.99]);
    // Rak atap + lampu sorot
    bin.boxPair('trim', [0.035, 0.05, 1.7], [0.62, 1.86, -0.6]);
    for (const z of [0.2, -0.2, -0.6, -1.0, -1.4]) bin.box('trim', [1.26, 0.03, 0.05], [0, 1.86, z]);
    for (const x of [0.16, 0.44]) bin.pair('head', new THREE.CylinderGeometry(0.075, 0.06, 0.07, 16).rotateX(Math.PI / 2).translate(x, 1.93, 0.34));
    bin.box('trim', [1.2, 0.03, 0.05], [0, 1.88, 0.3]);
    bin.box('accent', [0.8, 0.14, 0.5], [0, 1.95, -0.9]);
    // Snorkel & ban serep
    bin.box('trim', [0.07, 0.08, 0.5], [-0.8, 1.13, 0.86]);
    bin.box('trim', [0.07, 0.72, 0.08], [-0.76, 1.46, 0.56], [-0.28, 0, 0]);
    bin.add('rubber', new THREE.TorusGeometry(0.29, 0.1, 10, 24).translate(0, 1.12, -1.82));
    bin.add('alloy', new THREE.CylinderGeometry(0.2, 0.2, 0.12, 18).rotateX(Math.PI / 2).translate(0, 1.12, -1.82));
    face('tail', -1, [0.12, 0.24], [0.66, 0.92], 0.06);
    bin.box('trim', [1.6, 0.14, 0.2], [0, 0.56, -1.78]);
    bin.boxPair('trim', [0.16, 0.05, 1.3], [0.86, 0.4, 0]);
    patch('trim', hood, [0.9, 1.4], [-0.3, 0.3]);
    patch('accent', kit.flank, [-1.7, 1.75], [0.7, 0.98], true);
    mirrors(kit, 0.76, 1.22, 0.52);
    kit.livery(door, [-0.7, 0.7], [0.02, 0.98]);
  },
};

/** Sedan patroli. */
export const patroli: RoadCarSpec = {
  nose: 1.98, tail: -1.95,
  top: [[1.98, 0.68], [1.8, 0.78], [1.25, 0.86], [0.8, 0.91], [0, 0.94], [-1.3, 0.97], [-1.95, 0.94]],
  plan: [[1.98, 0.7], [1.86, 0.82], [1.4, 0.88], [0, 0.87], [-1.4, 0.88], [-1.84, 0.84], [-1.95, 0.76]],
  sill: [[1.98, 0.19], [0, 0.21], [-1.95, 0.27]],
  crease: 0.7, shoulder: 0.87, fender: [0.04, 0.03], flare: 0.04, scoop: 0.04, noseRake: 0.14, tailRake: 0.06,
  wheelRadius: 0.35, arch: 0.4,
  cabin: {
    roof: [[0.92, 0.9], [0.5, 1.2], [0.12, 1.37], [-0.45, 1.4], [-1.0, 1.28], [-1.5, 0.97]],
    base: 0.76, roofWidth: 0.58, windshield: [0.12, 0.88], rearWindow: [-1.42, -0.88], sideWindows: [[-0.16, 0.62], [-0.98, -0.24]],
  },
  details(kit) {
    const { bin, hood, flank, door, patch, face } = kit;
    patch('trim', hood, [1.54, 1.97], [0.58, 0.94], true, 0.004);
    patch('head', hood, [1.62, 1.93], [0.66, 0.86], true);
    face('trim', 1, [0.8, 0.15], [0, 0.59], 0.03);
    face('trim', 1, [1.2, 0.16], [0, 0.33], 0.04);
    bin.box('trim', [0.06, 0.34, 0.05], [0.36, 0.44, 2.03]).box('trim', [0.06, 0.34, 0.05], [-0.36, 0.44, 2.03]).box('trim', [0.78, 0.06, 0.05], [0, 0.6, 2.03]);
    patch('accent', door, [-0.84, 0.84], [0, 0.96], true);
    patch('accent', flank, [-0.84, 0.84], [0.35, 1], true);
    bin.box('trim', [1.0, 0.05, 0.24], [0, 1.45, -0.3]);
    bin.box('sirenBlue', [0.4, 0.09, 0.2], [0.28, 1.51, -0.3]);
    bin.box('sirenRed', [0.4, 0.09, 0.2], [-0.28, 1.51, -0.3]);
    bin.box('trim', [0.1, 0.09, 0.2], [0, 1.51, -0.3]);
    face('tail', -1, [0.42, 0.12], [0.5, 0.78], 0.06);
    face('trim', -1, [1.3, 0.14], [0, 0.34], 0.06);
    plate(kit, 0.6);
    exhausts(kit, [0.5], 0.3, -1.98);
    mirrors(kit, 0.76, 1.02, 0.66);
    kit.livery(door, [-0.8, 0.8], [0.02, 0.92]);
  },
};

/** Angkot balap: minibus kotak dengan papan trayek. */
export const angkot: RoadCarSpec = {
  nose: 1.74, tail: -1.78,
  top: [[1.74, 0.96], [1.6, 1.04], [0, 1.06], [-1.78, 1.06]],
  plan: [[1.74, 0.68], [1.6, 0.78], [0, 0.8], [-1.66, 0.8], [-1.78, 0.74]],
  sill: [[1.74, 0.24], [0, 0.24], [-1.78, 0.28]],
  crease: 0.74, shoulder: 0.94, fender: [0, 0], flare: 0.05, scoop: 0.025, noseRake: 0.05, tailRake: 0.02,
  wheelRadius: 0.35, arch: 0.4,
  cabin: {
    roof: [[1.64, 1.02], [1.44, 1.36], [1.2, 1.66], [0.95, 1.76], [-1.4, 1.78], [-1.66, 1.7], [-1.76, 1.04]],
    base: 0.77, roofWidth: 0.66, windshield: [1.14, 1.61], rearWindow: null, sideWindows: [[0.62, 1.34], [-0.1, 0.52], [-0.82, -0.2], [-1.5, -0.92]],
  },
  details(kit) {
    const { bin, flank, door, patch, face } = kit;
    bin.pair('head', new THREE.CylinderGeometry(0.1, 0.1, 0.08, 20).rotateX(Math.PI / 2).translate(0.5, 0.72, 1.71));
    bin.pair('trim', new THREE.TorusGeometry(0.11, 0.016, 6, 20).translate(0.5, 0.72, 1.75));
    face('trim', 1, [0.7, 0.1], [0, 0.72], 0.05);
    face('trim', 1, [1.24, 0.16], [0, 0.4], 0.07);
    bin.box('carbon', [1.44, 0.03, 0.24], [0, 0.2, 1.74]);
    // Papan trayek & rak bagasi
    bin.box('accent', [0.84, 0.17, 0.06], [0, 1.9, 0.86]);
    bin.box('trim', [0.9, 0.22, 0.03], [0, 1.9, 0.82]);
    bin.boxPair('trim', [0.03, 0.05, 1.5], [0.58, 1.86, -0.6]);
    for (const z of [0.1, -0.4, -0.9, -1.3]) bin.box('trim', [1.18, 0.025, 0.04], [0, 1.87, z]);
    patch('accent', flank, [-1.74, 1.7], [0.3, 0.98], true);
    face('tail', -1, [0.1, 0.3], [0.66, 0.84], 0.06);
    face('glass', -1, [1.1, 0.42], [0, 1.4], 0.03);
    face('trim', -1, [1.3, 0.14], [0, 0.38], 0.08);
    plate(kit, 0.66);
    exhausts(kit, [0.45], 0.3, -1.82, 0.06);
    bin.box('carbon', [1.4, 0.035, 0.26], [0, 1.88, -1.7], [-0.15, 0, 0]);
    mirrors(kit, 0.78, 1.14, 1.32);
    kit.livery(door, [-0.78, 0.78], [0.02, 0.92]);
  },
};

/** Muscle klasik: kap panjang, pantat pendek. */
export const badak: RoadCarSpec = {
  nose: 2.02, tail: -1.9,
  top: [[2.02, 0.72], [1.9, 0.8], [1.25, 0.86], [0.5, 0.9], [-0.8, 0.94], [-1.6, 0.96], [-1.9, 0.95]],
  plan: [[2.02, 0.8], [1.95, 0.86], [1.25, 0.89], [0, 0.87], [-1.25, 0.91], [-1.8, 0.88], [-1.9, 0.82]],
  sill: [[2.02, 0.22], [0, 0.22], [-1.9, 0.28]],
  crease: 0.72, shoulder: 0.9, fender: [0.04, 0.09], flare: 0.05, scoop: 0.05, noseRake: -0.12, tailRake: 0.1,
  wheelRadius: 0.35, arch: 0.4,
  cabin: {
    roof: [[0.44, 0.88], [0.16, 1.1], [-0.12, 1.25], [-0.6, 1.28], [-1.1, 1.14], [-1.7, 0.94]],
    base: 0.75, roofWidth: 0.58, windshield: [-0.12, 0.41], rearWindow: [-1.52, -0.84], sideWindows: [[-0.72, 0.2]],
  },
  details(kit) {
    const { bin, hood, flank, door, roof, patch, face } = kit;
    face('trim', 1, [1.5, 0.22], [0, 0.6], 0.05);
    for (const x of [0.42, 0.62]) bin.pair('head', new THREE.CylinderGeometry(0.075, 0.075, 0.08, 18).rotateX(Math.PI / 2).translate(x, 0.6, 2.05));
    face('alloy', 1, [1.6, 0.09], [0, 0.4], 0.12);
    // Garis ganda dari hidung sampai buritan, blower menonjol dari kap
    patch('accent', hood, [0.45, 2.0], [0.1, 0.32], true);
    patch('accent', roof, [-0.8, -0.14], [0.14, 0.46], true);
    patch('accent', hood, [-1.88, -1.62], [0.1, 0.32], true);
    bin.box('trim', [0.4, 0.12, 0.6], [0, 0.95, 1.1]);
    bin.box('alloy', [0.32, 0.12, 0.42], [0, 1.05, 1.08]);
    bin.box('trim', [0.34, 0.1, 0.12], [0, 1.13, 1.22], [-0.3, 0, 0]);
    patch('trim', flank, [-0.9, -0.62], [0.2, 0.9], true);
    face('trim', -1, [1.56, 0.18], [0, 0.78], 0.05);
    for (const x of [0.3, 0.46, 0.62]) face('tail', -1, [0.12, 0.13], [x, 0.78], 0.09);
    face('alloy', -1, [1.6, 0.09], [0, 0.44], 0.12);
    plate(kit, 0.6);
    exhausts(kit, [0.52, 0.66], 0.28, -1.94);
    bin.box('paint', [1.5, 0.05, 0.22], [0, 1.03, -1.82], [-0.25, 0, 0]);
    mirrors(kit, 0.75, 1.0, 0.24);
    kit.livery(door, [-0.78, 0.78], [0.02, 0.9]);
  },
};
