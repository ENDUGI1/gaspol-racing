import * as THREE from 'three';
import { CAR_TUNING } from '../carTuning';
import { curve, mirrored, PartBin, raised, sheet, steps, type Curve, type Knots, type Role, type Surface } from './surface';

const AXLE = CAR_TUNING.wheel.z;
const INNER = 0.6; // setengah lebar lorong di antara roda

/** Bentuk mobil jalanan. Semua tinggi dalam meter dari aspal, z positif = depan. */
export interface RoadCarSpec {
  nose: number;
  tail: number;
  /** Garis kap mesin, dek belakang (tengah bodi). */
  top: Knots;
  /** Setengah lebar bodi dilihat dari atas. */
  plan: Knots;
  sill: Knots;
  /** Tinggi garis samping terlebar. */
  crease: number;
  /** Lebar bidang atas relatif ke lebar bodi: kecil = bahu membulat. */
  shoulder: number;
  /** Tonjolan spatbor di atas roda depan & belakang. */
  fender: [front: number, rear: number];
  flare: number;
  /** Cekungan pintu di antara roda. */
  scoop: number;
  noseRake: number;
  tailRake: number;
  wheelRadius: number;
  arch: number;
  cabin: {
    roof: Knots;
    base: number;
    roofWidth: number;
    windshield: [number, number];
    rearWindow: [number, number] | null;
    sideWindows: [number, number][];
  };
  details(kit: RoadCarKit): void;
}

/** Permukaan & alat yang tersedia untuk memasang detail khas tiap mobil. */
export interface RoadCarKit {
  bin: PartBin;
  hood: Surface;
  flank: Surface;
  door: Surface;
  roof: Surface;
  pillar: Surface;
  topAt: Curve;
  /** Tempelkan potongan tipis ke sebuah permukaan (stiker, lampu, ventilasi). */
  patch(role: Role, surface: Surface, u: [number, number], v: [number, number], both?: boolean, gap?: number): void;
  /** Livery (nomor & tulisan) di kedua sisi; terbaca benar dari kiri maupun kanan. */
  livery(surface: Surface, u: [number, number], v: [number, number]): void;
  /** Panel di muka depan (+1) atau belakang (-1). */
  face(role: Role, end: 1 | -1, size: [w: number, h: number], at: [x: number, h: number], depth?: number, tilt?: number): void;
}

export function buildRoadCar(spec: RoadCarSpec): Map<Role, THREE.BufferGeometry> {
  const bin = new PartBin();
  const top = curve(spec.top);
  const plan = curve(spec.plan);
  const sill = curve(spec.sill);
  const hub = spec.wheelRadius;

  const nearAxle = (z: number, spread: number) => {
    const front = Math.exp(-(((z - AXLE) / spread) ** 2));
    const rear = Math.exp(-(((z + AXLE) / spread) ** 2));
    return [front, rear];
  };
  const bulge = (z: number) => {
    const [f, r] = nearAxle(z, 0.5);
    return spec.fender[0] * f + spec.fender[1] * r;
  };
  const halfWidth = (z: number) => {
    const [f, r] = nearAxle(z, 0.42);
    return plan(z) + spec.flare * (f + r);
  };
  const bottom = (z: number) => {
    const d = Math.min(Math.abs(z - AXLE), Math.abs(z + AXLE));
    return d < spec.arch ? Math.max(sill(z), hub + Math.sqrt(spec.arch ** 2 - d * d)) : sill(z);
  };
  /** Moncong & buritan miring: makin tinggi makin mundur. */
  const rake = (p: THREE.Vector3) => {
    const front = THREE.MathUtils.smoothstep(p.z, spec.nose - 0.5, spec.nose);
    const rear = THREE.MathUtils.smoothstep(-p.z, -spec.tail - 0.4, -spec.tail);
    p.z += -front * spec.noseRake * (p.y - 0.3) + rear * spec.tailRake * (p.y - 0.3);
    return p;
  };

  const hood: Surface = (z, t) => {
    const edge = Math.abs(t);
    const y = top(z) + bulge(z) * THREE.MathUtils.smoothstep(edge, 0.35, 0.92) + 0.025 * (1 - t * t) - 0.035 * edge ** 8;
    return rake(new THREE.Vector3(t * halfWidth(z) * spec.shoulder, y, z));
  };
  const rawShoulder = (z: number) => top(z) + bulge(z) - 0.035;
  const creaseAt = (z: number) => Math.min(Math.max(spec.crease, bottom(z)), rawShoulder(z) - 0.02);
  const flank: Surface = (z, s) => {
    const w = halfWidth(z);
    const from = w * spec.shoulder;
    const a = s * Math.PI * 0.5;
    return rake(new THREE.Vector3(from + (w - from) * Math.sin(a), rawShoulder(z) - (rawShoulder(z) - creaseAt(z)) * (1 - Math.cos(a)), z));
  };
  const doorDepth = (z: number) => spec.scoop * THREE.MathUtils.smoothstep(AXLE - spec.arch - Math.abs(z), -0.02, 0.35);
  const door: Surface = (z, s) => rake(new THREE.Vector3(
    halfWidth(z) - 0.05 * s * s - doorDepth(z) * Math.sin(Math.PI * Math.min(1, s * 1.05)),
    THREE.MathUtils.lerp(creaseAt(z), Math.min(bottom(z), creaseAt(z)), s), z
  ));

  const stations = bodyStations(spec);
  const across = steps(-1, 1, 20);
  const down = steps(0, 1, 6);
  bin.add('paint', sheet(hood, stations, across));
  for (const side of [flank, door]) {
    bin.add('paint', sheet(side, stations, down));
    bin.add('paint', sheet(mirrored(side), stations, down, true));
  }
  for (const [z, front] of [[spec.nose, true], [spec.tail, false]] as const) bin.add('paint', endCap([hood, flank, door], z, front));

  buildUnderbody(bin, spec, halfWidth, top);
  const cabin = buildCabin(bin, spec, hood);

  const patch: RoadCarKit['patch'] = (role, surface, [u0, u1], [v0, v1], both = false, gap = 0.008) => {
    const us = steps(u0, u1, Math.max(4, Math.ceil((u1 - u0) / 0.06)));
    const vs = steps(v0, v1, 6);
    bin.add(role, sheet(raised(surface, gap), us, vs));
    if (both) bin.add(role, sheet(raised(mirrored(surface), gap, true), us, vs, true));
  };
  const face: RoadCarKit['face'] = (role, end, [w, h], [x, y], depth = 0.05, tilt = 0) => {
    const z = end > 0 ? spec.nose : spec.tail;
    const p = rake(new THREE.Vector3(x, y, z));
    const lean = end > 0 ? -Math.atan(spec.noseRake) : Math.atan(spec.tailRake);
    const geometry = new THREE.BoxGeometry(w, h, depth).rotateZ(tilt).rotateX(lean).translate(x, y, p.z);
    if (x === 0) bin.add(role, geometry);
    else bin.pair(role, geometry);
  };
  const livery: RoadCarKit['livery'] = (surface, u, v) => {
    const us = steps(...u, 24);
    const vs = steps(...v, 8);
    const left = sheet(raised(surface, 0.009), us, vs);
    const uv = left.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    bin.add('livery', left);
    bin.add('livery', sheet(raised(mirrored(surface), 0.009, true), us, vs, true));
  };
  spec.details({ livery, bin, hood, flank, door, ...cabin, topAt: top, patch, face });
  return bin.build();
}

/** Titik potong memanjang: rapat di sekitar lengkung roda, tepat di tepinya. */
function bodyStations(spec: RoadCarSpec): number[] {
  const zs = steps(spec.tail, spec.nose, 56);
  for (const axle of [AXLE, -AXLE]) {
    for (const s of [-1, 1]) zs.push(axle + s * (spec.arch + 0.001), axle + s * (spec.arch - 0.001), axle + s * (spec.arch - 0.03));
    zs.push(...steps(axle - spec.arch, axle + spec.arch, 14));
  }
  return [...new Set(zs)].sort((a, b) => a - b);
}

/** Tutup ujung depan/belakang mengikuti siluet penampangnya. */
function endCap(sections: Surface[], z: number, front: boolean): THREE.BufferGeometry {
  const [hood, flank, door] = sections;
  const outline = [
    ...steps(0, 1, 8).map((t) => hood(z, t)),
    ...steps(0, 1, 6).slice(1).map((s) => flank(z, s)),
    ...steps(0, 1, 4).slice(1).map((s) => door(z, s)),
  ];
  const surface: Surface = (u, v) => {
    const p = outline[Math.round(v)].clone();
    p.x *= u;
    return p;
  };
  return sheet(surface, steps(-1, 1, 8), outline.map((_, i) => i), front);
}

function buildUnderbody(bin: PartBin, spec: RoadCarSpec, halfWidth: Curve, top: Curve): void {
  const length = spec.nose - spec.tail - 0.24;
  const middle = (spec.nose + spec.tail) / 2;
  bin.box('trim', [INNER * 2, 0.3, length], [0, 0.34, middle]);
  bin.box('trim', [1.62, 0.06, AXLE * 2 - spec.arch * 2], [0, 0.2, 0]);
  for (const axle of [AXLE, -AXLE]) {
    // Rumah roda gelap + bibir spatbor
    const width = halfWidth(axle) - 0.03 - INNER;
    const well = new THREE.CylinderGeometry(spec.arch + 0.012, spec.arch + 0.012, width, 20, 1, true, 0, Math.PI)
      .rotateZ(Math.PI / 2);
    const inner = new THREE.CircleGeometry(spec.arch + 0.012, 20, 0, Math.PI).rotateY(Math.PI / 2);
    const lip = new THREE.TorusGeometry(spec.arch + 0.008, 0.02, 6, 22, Math.PI).rotateY(Math.PI / 2);
    bin.pair('trim', well.translate(INNER + width / 2, spec.wheelRadius, axle));
    bin.pair('trim', inner.translate(INNER + 0.004, Math.min(spec.wheelRadius, top(axle) - spec.arch), axle));
    bin.pair('trim', lip.translate(halfWidth(axle) - 0.012, spec.wheelRadius, axle));
  }
}

function buildCabin(bin: PartBin, spec: RoadCarSpec, hood: Surface): { roof: Surface; pillar: Surface } {
  const { cabin } = spec;
  const line = curve(cabin.roof);
  const zs = cabin.roof.map(([z]) => z);
  const [from, to] = [Math.min(...zs), Math.max(...zs)];
  const peak = Math.max(...cabin.roof.map(([, y]) => y));
  const foot = (z: number) => hood(z, 0.72).y - 0.05;
  const rise = (z: number) => THREE.MathUtils.clamp((line(z) - foot(z)) / (peak - foot(z)), 0, 1);
  const edge = (z: number) => THREE.MathUtils.lerp(cabin.base, cabin.roofWidth, rise(z));

  const roof: Surface = (z, t) => new THREE.Vector3(t * edge(z), Math.max(line(z), foot(z)) + 0.035 * (1 - t * t) - 0.03 * Math.abs(t) ** 8, z);
  const pillar: Surface = (z, s) => {
    const y0 = Math.max(line(z), foot(z)) - 0.03;
    const x = THREE.MathUtils.lerp(edge(z), cabin.base, s) + 0.025 * Math.sin(Math.PI * s) * rise(z);
    return new THREE.Vector3(x, THREE.MathUtils.lerp(y0, foot(z) - 0.02, s), z);
  };
  const along = steps(from, to, 44);
  bin.add('paint', sheet(roof, along, steps(-1, 1, 14)));
  bin.add('paint', sheet(pillar, along, steps(0, 1, 5)));
  bin.add('paint', sheet(mirrored(pillar), along, steps(0, 1, 5), true));

  const glass = (surface: Surface, us: number[], vs: number[], both: boolean) => {
    bin.add('glass', sheet(raised(surface, 0.007), us, vs));
    if (both) bin.add('glass', sheet(raised(mirrored(surface), 0.007, true), us, vs, true));
  };
  glass(roof, steps(...cabin.windshield, 14), steps(-0.9, 0.9, 12), false);
  if (cabin.rearWindow) glass(roof, steps(...cabin.rearWindow, 14), steps(-0.86, 0.86, 12), false);
  for (const window of cabin.sideWindows) glass(pillar, steps(...window, 14), steps(0.14, 0.8, 5), true);
  return { roof, pillar };
}
