import * as THREE from 'three';
import { SIGN } from '../textures';
import { Blueprint } from './Blueprint';

const CONCRETE = 0xb8b5ad;
const DARK = 0x262b38;
const STEEL = 0x3c4454;
const WHITE = 0xf3efe4;
const YELLOW = 0xffc21a;
const RED = 0xe23a2c;
const INDIGO = 0x2b2f7a;
const GREEN = 0x14915a;
const WOOD = 0x8a5a34;
const LAMP = 0xfff0c8;

const ROWS = 8;
const RISE = 0.48;
const DEPTH = 0.82;

/** Tribun berundak: kursi membentuk pola warna, atap melayang di atas rangka baja. */
export function grandstand(width: number, covered: boolean): Blueprint {
  const plan = new Blueprint();
  const half = width / 2;
  const front = (ROWS * DEPTH) / 2;
  const back = -front;
  const aisle = 0.7;

  plan.box(CONCRETE, [width, 1, 0.25], [0, 0.5, front + 0.35]);
  plan.sign(SIGN.tribune, Math.min(width - 1, 9), [0, 0.52, front + 0.49]);
  plan.rod(STEEL, [-half, 1.5, front + 0.35], [half, 1.5, front + 0.35], 0.035);
  for (let x = -half; x <= half + 0.01; x += width / 8) plan.rod(STEEL, [x, 1, front + 0.35], [x, 1.5, front + 0.35], 0.03);

  for (let row = 0; row < ROWS; row++) {
    const y = 0.62 + row * RISE;
    const z = front - (row + 0.5) * DEPTH;
    plan.box(CONCRETE, [width, 0.2, DEPTH], [0, y - 0.1, z]);
    plan.box(0x8f8c86, [width, RISE, 0.08], [0, y - RISE / 2 - 0.1, z + DEPTH / 2]);
    for (let x = -half + 0.45; x < half - 0.3; x += 0.62) {
      if (Math.abs(x) < aisle) continue;
      // Pita diagonal kuning-merah di lautan kursi nila
      const band = Math.floor((x + row * 0.62 + 40) / 1.9) % 4;
      const color = band === 0 ? YELLOW : band === 2 ? RED : INDIGO;
      plan.box(color, [0.48, 0.07, 0.4], [x, y + 0.2, z - 0.05]);
      plan.box(color, [0.48, 0.36, 0.06], [x, y + 0.4, z - 0.27], [-0.14, 0, 0]);
      plan.seats.push(new THREE.Vector3(x, y, z + 0.12));
    }
    plan.box(YELLOW, [aisle * 1.6, 0.03, 0.06], [0, y + 0.015, z + DEPTH / 2 - 0.05]);
  }

  // Dinding samping mengikuti undakan
  const top = 0.62 + ROWS * RISE;
  const profile = new THREE.Shape([[front + 0.45, 0], [front + 0.45, 1], [back, top + 0.8], [back - 0.3, top + 0.8], [back - 0.3, 0]]
    .map(([z, y]) => new THREE.Vector2(z, y)));
  for (const x of [-half - 0.15, half]) {
    plan.add(DARK, new THREE.ExtrudeGeometry(profile, { depth: 0.15, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x + 0.15, 0, 0));
  }
  plan.box(DARK, [width, top + 0.8, 0.2], [0, (top + 0.8) / 2, back - 0.2]);

  if (covered) {
    const eave = top + 3.1;
    for (let x = -half + 0.3; x <= half; x += (width - 0.6) / 4) {
      plan.rod(WHITE, [x, 0, back - 0.6], [x, eave + 0.5, back - 0.6], 0.13, 8);
      plan.rod(WHITE, [x, eave - 1.5, back - 0.6], [x, eave + 0.42, front - 1.2], 0.07);
      plan.rod(WHITE, [x, eave + 0.1, back - 0.6], [x, eave + 0.6, front + 0.6], 0.08);
    }
    // Atap bergelombang: selang-seling merah-putih
    const strips = 12;
    for (let i = 0; i < strips; i++) {
      const x = -half - 0.4 + ((i + 0.5) * (width + 0.8)) / strips;
      plan.box(i % 2 ? WHITE : RED, [(width + 0.8) / strips, 0.1, ROWS * DEPTH + 2.4], [x, eave + 0.45, -0.1], [-0.075, 0, 0]);
    }
    plan.box(DARK, [width + 0.9, 0.95, 0.14], [0, eave + 0.72, front + 1.1]);
    plan.sign(SIGN.title, Math.min(width, 7.4), [0, eave + 0.72, front + 1.19]);
  }
  return plan;
}

/** Gedung pit: garasi di bawah, ruang kaca di atas, menara pengawas di ujung. */
export function pitBuilding(): Blueprint {
  const plan = new Blueprint();
  const bays = 4;
  const bayWidth = 4.2;
  const width = bays * bayWidth;
  const depth = 6;
  const face = depth / 2;

  plan.box(0x6f727a, [width + 1, 0.12, 4], [0, 0.06, face + 1.6]);
  plan.box(WHITE, [width, 3.3, depth - 1.6], [0, 1.65, -0.8]);
  for (let b = 0; b <= bays; b++) plan.box(WHITE, [0.4, 3.3, 1.7], [-width / 2 + b * bayWidth, 1.65, face - 0.8]);
  for (let b = 0; b < bays; b++) {
    const x = -width / 2 + (b + 0.5) * bayWidth;
    const trim = [RED, YELLOW, GREEN, INDIGO][b % 4];
    const doorWidth = bayWidth - 0.4;
    plan.box(trim, [doorWidth, 0.5, 0.16], [x, 3.0, face - 0.1]);
    if (b % 3 === 2) {
      for (let s = 0; s < 7; s++) plan.box(s % 2 ? 0xc9ccd2 : 0xb3b7bf, [doorWidth, 0.38, 0.08], [x, 0.22 + s * 0.38, face - 0.3]);
      continue;
    }
    // Garasi terbuka: rak perkakas, tumpukan ban, lampu
    plan.box(0x3a4052, [doorWidth, 2.7, 0.1], [x, 1.35, face - 1.55]);
    plan.box(trim, [doorWidth * 0.8, 0.12, 0.3], [x, 1.9, face - 1.4]);
    plan.box(RED, [0.8, 0.95, 0.5], [x + 1, 0.55, face - 1.2]);
    plan.box(LAMP, [doorWidth * 0.7, 0.06, 0.2], [x, 2.66, face - 0.9], [0, 0, 0], 'glow');
    for (let k = 0; k < 3; k++) {
      plan.add(0x17181c, new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).translate(x - 1.1, 0.25 + k * 0.25, face - 1.0));
    }
  }
  // Lantai dua: kaca memanjang, balkon, papan nama
  plan.box(DARK, [width + 0.6, 0.3, depth + 0.8], [0, 3.45, 0.3]);
  plan.box(0x22334d, [width - 0.6, 1.7, depth - 1.8], [0, 4.45, -0.6]);
  for (let x = -width / 2 + 0.3; x <= width / 2; x += 1.4) plan.box(WHITE, [0.09, 1.7, 0.1], [x, 4.45, face - 1.45]);
  plan.box(LAMP, [width - 1.2, 0.08, 0.1], [0, 5.18, face - 1.46], [0, 0, 0], 'glow');
  plan.box(WHITE, [width + 0.8, 0.28, depth + 0.6], [0, 5.44, 0.1]);
  for (const y of [3.95, 4.3]) plan.rod(STEEL, [-width / 2, y, face + 0.55], [width / 2, y, face + 0.55], 0.03);
  for (let x = -width / 2; x <= width / 2 + 0.01; x += bayWidth / 2) plan.rod(STEEL, [x, 3.6, face + 0.55], [x, 4.3, face + 0.55], 0.03);
  plan.box(RED, [9.4, 1.35, 0.16], [-1.6, 6.25, face - 0.2]);
  plan.sign(SIGN.pit, 9, [-1.6, 6.25, face - 0.1]);

  // Menara pengawas berkaca miring
  const tx = width / 2 - 1.7;
  plan.box(WHITE, [2.6, 3.4, 2.6], [tx, 7.1, -0.6]);
  plan.box(RED, [2.64, 0.35, 2.64], [tx, 6.6, -0.6]);
  plan.add(0x1b2a42, new THREE.CylinderGeometry(2.35, 1.75, 1.5, 4, 1).rotateY(Math.PI / 4).translate(tx, 9.5, -0.6));
  plan.box(WHITE, [3.7, 0.22, 3.7], [tx, 10.35, -0.6]);
  plan.rod(STEEL, [tx + 1, 10.4, -1.4], [tx + 1, 13.2, -1.4], 0.05);
  plan.add(RED, new THREE.SphereGeometry(0.14, 8, 6).translate(tx + 1, 13.25, -1.4), 'glow');
  return plan;
}

/** Reklame besar di atas rangka baja, lengkap dengan lampu sorot dan titian. */
export function billboard(design: 0 | 1): Blueprint {
  const plan = new Blueprint();
  for (const x of [-2.4, 2.4]) {
    plan.rod(STEEL, [x, 0, 0], [x, 6.6, 0], 0.16, 8);
    plan.rod(STEEL, [x, 0, -1.6], [x, 5, -0.1], 0.09);
    plan.box(CONCRETE, [0.9, 0.4, 0.9], [x, 0.2, 0]);
  }
  plan.rod(STEEL, [-2.4, 0.6, 0], [2.4, 2.4, 0], 0.06).rod(STEEL, [2.4, 0.6, 0], [-2.4, 2.4, 0], 0.06);
  plan.box(DARK, [7.7, 3.95, 0.22], [0, 4.9, 0.12]);
  plan.poster(design, 7.4, [0, 4.9, 0.25]);
  plan.box(STEEL, [7.7, 0.08, 0.7], [0, 2.75, 0.55]);
  for (const x of [-2.6, 0, 2.6]) {
    plan.rod(DARK, [x, 2.8, 0.85], [x, 3.0, 1.25], 0.035);
    plan.box(DARK, [0.4, 0.16, 0.26], [x, 3.02, 1.3], [-0.7, 0, 0]);
    plan.box(LAMP, [0.32, 0.04, 0.18], [x, 3.1, 1.24], [-0.7, 0, 0], 'glow');
  }
  return plan;
}

/** Warung kopi pinggir sirkuit: tenda belang, bangku kayu, etalase, dan motor terparkir. */
export function warung(): Blueprint {
  const plan = new Blueprint();
  for (const [x, z] of [[-2.6, 1.3], [2.6, 1.3], [-2.6, -1.3], [2.6, -1.3]] as const) {
    plan.rod(0x6c4a2c, [x, 0, z], [x, z > 0 ? 2.35 : 2.8, z], 0.06);
  }
  const strips = 10;
  for (let i = 0; i < strips; i++) {
    const x = -2.9 + ((i + 0.5) * 5.8) / strips;
    plan.box(i % 2 ? 0xfff3d6 : GREEN, [5.8 / strips, 0.05, 3.5], [x, 2.62, 0.15], [0.17, 0, 0]);
    plan.box(i % 2 ? 0xfff3d6 : GREEN, [5.8 / strips, 0.3, 0.04], [x, 2.19, 1.88]);
  }
  plan.sign(SIGN.warung, 5, [0, 1.62, 1.42]);
  plan.box(0xfff3d6, [5.1, 0.66, 0.03], [0, 1.62, 1.39]);
  // Meja, etalase, termos
  plan.box(WOOD, [4.4, 0.08, 0.7], [0, 0.95, 0.5]).box(0x6c4a2c, [4.3, 0.9, 0.06], [0, 0.48, 0.25]);
  plan.box(0xbfe3ea, [1.3, 0.6, 0.5], [1.2, 1.3, 0.35]).box(RED, [1.36, 0.06, 0.56], [1.2, 1.62, 0.35]);
  for (const [x, color] of [[-1.6, RED], [-1.25, 0x2f7fe0], [-0.9, YELLOW], [-0.3, WHITE]] as const) {
    plan.add(color, new THREE.CylinderGeometry(0.11, 0.13, 0.4, 8).translate(x, 1.19, 0.45));
  }
  for (const z of [1.05]) plan.box(WOOD, [3.8, 0.07, 0.32], [0, 0.48, z]);
  for (const x of [-1.6, 1.6]) plan.box(0x6c4a2c, [0.08, 0.45, 0.3], [x, 0.22, 1.05]);
  plan.box(LAMP, [0.9, 0.06, 0.08], [0, 2.35, 0.2], [0, 0, 0], 'glow');
  scooter(plan, 4.1, 0.4, RED);
  scooter(plan, 5.0, 0.2, 0x2f7fe0);
  return plan;
}

function scooter(plan: Blueprint, x: number, z: number, color: number): void {
  for (const dz of [-0.6, 0.62]) plan.add(0x17181c, new THREE.TorusGeometry(0.22, 0.07, 6, 14).rotateY(Math.PI / 2).translate(x, 0.29, z + dz));
  plan.box(color, [0.26, 0.34, 0.8], [x, 0.62, z - 0.42]).box(0x17181c, [0.24, 0.1, 0.72], [x, 0.84, z - 0.36]);
  plan.box(color, [0.36, 0.62, 0.1], [x, 0.7, z + 0.38], [-0.25, 0, 0]).box(color, [0.24, 0.08, 0.5], [x, 0.38, z + 0.08]);
  plan.rod(0x17181c, [x - 0.32, 1.06, z + 0.36], [x + 0.32, 1.06, z + 0.36], 0.025);
  plan.box(LAMP, [0.16, 0.1, 0.05], [x, 0.98, z + 0.46], [0, 0, 0], 'glow');
}

export const LAMP_HEAD = new THREE.Vector3(0, 7.2, 2.3);

/** Tiang lampu berlengan lengkung. */
export function lampPost(): Blueprint {
  const plan = new Blueprint();
  plan.box(YELLOW, [0.5, 0.5, 0.5], [0, 0.25, 0]).box(DARK, [0.52, 0.16, 0.52], [0, 0.25, 0]);
  const arm = new THREE.CatmullRomCurve3([[0, 0.4, 0], [0, 4.5, 0], [0, 6.6, 0.25], [0, 7.3, 1], [0, 7.35, 2.2]].map((p) => new THREE.Vector3(...p)));
  plan.add(STEEL, new THREE.TubeGeometry(arm, 14, 0.09, 6));
  plan.box(DARK, [0.8, 0.14, 0.5], [0, LAMP_HEAD.y + 0.13, LAMP_HEAD.z]);
  return plan;
}

export function pole(height: number, color = WHITE): Blueprint {
  const plan = new Blueprint().rod(color, [0, 0, 0], [0, height, 0], 0.05);
  return plan.add(YELLOW, new THREE.SphereGeometry(0.1, 8, 6).translate(0, height, 0));
}

/** Kerucut lalu lintas: alas kotak, dua pita pemantul. Titik nol di tengah tinggi. */
export function trafficCone(): THREE.BufferGeometry[] {
  const cone = (r0: number, r1: number, y: number, h: number) => new THREE.CylinderGeometry(r1, r0, h, 12).translate(0, y, 0);
  const plan = new Blueprint();
  plan.box(0xd9480f, [0.46, 0.06, 0.46], [0, -0.37, 0]);
  plan.add(0xff6a13, cone(0.19, 0.035, 0.02, 0.72));
  plan.add(WHITE, cone(0.142, 0.108, -0.06, 0.16)).add(WHITE, cone(0.098, 0.074, 0.14, 0.11));
  return plan.layers.get('solid')!;
}

/** Palang belang merah-putih di atas kaki segitiga, lampu kuning di kedua ujung. Titik nol di tengah tinggi. */
export function barricade(): Blueprint {
  const plan = new Blueprint();
  const stripes = 6;
  const step = 1.9 / stripes;
  for (const y of [0.3, -0.04]) {
    for (let i = 0; i < stripes; i++) {
      plan.box(i % 2 ? WHITE : RED, [step, 0.24, 0.05], [-0.95 + step * (i + 0.5), y, 0]);
    }
  }
  for (const x of [-0.72, 0.72]) {
    plan.rod(STEEL, [x, 0.44, 0], [x, -0.5, 0.26], 0.03).rod(STEEL, [x, 0.44, 0], [x, -0.5, -0.26], 0.03);
    plan.box(DARK, [0.12, 0.05, 0.12], [x, 0.46, 0]);
    plan.add(YELLOW, new THREE.SphereGeometry(0.085, 10, 8).translate(x, 0.55, 0), 'glow');
  }
  return plan;
}
