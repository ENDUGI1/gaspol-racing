import type { HeightKnot } from './elevation';

export type Biome = 'park' | 'beach' | 'mountain' | 'city';

export interface TrackTheme {
  /** Menentukan terrain, vegetasi, dan bangunan di sekitar sirkuit. */
  biome: Biome;
  sky: {
    top: number;
    /** Juga dipakai sebagai warna kabut supaya cakrawala menyatu. */
    horizon: number;
    cloudLight: number;
    cloudShade: number;
    /** Tutupan awan 0..1. */
    clouds: number;
  };
  sun: { dir: [number, number, number]; color: number; intensity: number };
  /** Kekuatan cahaya sekitar & pantulan dari langit. */
  ambient: number;
  exposure: number;
  fog: [near: number, far: number];
  ground: number;
  road: number;
  shoulder: number;
  rain?: boolean;
  night?: boolean;
  gripMul: number; // pengali cengkeraman ban di aspal (hujan < 1)
}

export interface TrackDef {
  id: string;
  name: string;
  points: [number, number][];
  halfWidth: number;
  theme: TrackTheme;
  rampsAt?: number[]; // fraksi 0..1 posisi ramp lompatan
  conesAt?: number[]; // fraksi 0..1 posisi cluster kerucut
  /** Naik-turun jalan; kosong = datar. Lurusan start (0.87 s.d. 0.13) harus tetap 0: tribun & pit berdiri di sana. */
  heights?: HeightKnot[];
}

export const TRACKS: TrackDef[] = [
  {
    id: 'gp',
    name: 'GP Nusantara',
    halfWidth: 7,
    points: [
      [0, -75], [55, -75], [85, -55], [92, -20], [75, 5], [85, 35],
      [65, 65], [25, 75], [-15, 60], [-45, 80], [-80, 65], [-95, 30],
      [-80, -5], [-50, -20], [-65, -50], [-40, -75],
    ],
    theme: {
      biome: 'park',
      sky: { top: 0x2a6fd0, horizon: 0xbfdcf2, cloudLight: 0xffffff, cloudShade: 0x9db4cc, clouds: 0.5 },
      sun: { dir: [0.55, 0.62, 0.35], color: 0xfff1d6, intensity: 3.4 },
      ambient: 0.9, exposure: 1.0, fog: [140, 620],
      ground: 0x4f7d34, road: 0x86868c, shoulder: 0x8d8468, gripMul: 1,
    },
    conesAt: [0.3, 0.62],
    heights: [[0.13, 0], [0.27, 5.5], [0.36, 3], [0.47, 6.5], [0.64, 1.5], [0.72, 4], [0.87, 0]],
  },
  {
    id: 'pantai',
    name: 'Pantai Sunset',
    halfWidth: 9,
    points: [
      [0, -90], [70, -95], [120, -60], [130, 0], [110, 55], [60, 90],
      [0, 100], [-60, 88], [-110, 55], [-130, -5], [-110, -60], [-55, -92],
    ],
    theme: {
      biome: 'beach',
      sky: { top: 0x35508f, horizon: 0xffb27d, cloudLight: 0xffd9b0, cloudShade: 0xb56a78, clouds: 0.52 },
      sun: { dir: [0.62, 0.3, 0.72], color: 0xffbe85, intensity: 4.2 },
      ambient: 1.25, exposure: 1.1, fog: [180, 900],
      ground: 0xdcc08a, road: 0x9a918a, shoulder: 0xd8b67c, gripMul: 1,
    },
    rampsAt: [0.3, 0.75],
    // Deretan bukit pasir di lurusan panjang: mobil kencang terangkat di puncaknya
    heights: [[0.13, 0], [0.24, 4], [0.345, 1], [0.4, 1], [0.445, 3.6], [0.49, 1.2], [0.545, 3.8], [0.6, 1], [0.7, 3.2], [0.87, 0]],
  },
  {
    id: 'gunung',
    name: 'Pegunungan Hujan',
    halfWidth: 7,
    points: [
      [0, -60], [40, -65], [60, -40], [45, -15], [65, 10], [45, 35],
      [10, 30], [-15, 55], [5, 80], [-30, 90], [-60, 65], [-45, 40],
      [-70, 20], [-50, -5], [-75, -25], [-45, -50],
    ],
    theme: {
      biome: 'mountain',
      sky: { top: 0x55657a, horizon: 0xa9b6c2, cloudLight: 0xc3ccd6, cloudShade: 0x6b7889, clouds: 0.86 },
      sun: { dir: [-0.4, 0.7, 0.3], color: 0xdce6f2, intensity: 1.3 },
      ambient: 0.95, exposure: 1.0, fog: [50, 360],
      ground: 0x3f5f35, road: 0x45474d, shoulder: 0x5b5346, rain: true, gripMul: 0.72,
    },
    conesAt: [0.45],
    // Mendaki ke puncak gunung, lalu turun berkelok
    heights: [[0.13, 0], [0.3, 7], [0.36, 6], [0.47, 13], [0.54, 12], [0.7, 5], [0.76, 6.2], [0.87, 0]],
  },
  {
    id: 'malam',
    name: 'Neon Malam',
    halfWidth: 8,
    points: [
      [0, -80], [60, -82], [95, -50], [88, -8], [55, 12], [70, 48],
      [35, 78], [-12, 68], [-30, 92], [-75, 80], [-98, 40], [-72, 8],
      [-90, -30], [-55, -55], [-25, -45], [-15, -75],
    ],
    theme: {
      biome: 'city',
      sky: { top: 0x070b1e, horizon: 0x33244f, cloudLight: 0x4a3566, cloudShade: 0x120f24, clouds: 0.42 },
      sun: { dir: [-0.5, 0.55, -0.6], color: 0xbccbff, intensity: 0.75 },
      ambient: 1.7, exposure: 1.35, fog: [120, 560],
      ground: 0x23262e, road: 0x4b4d58, shoulder: 0x3a3c46, night: true, gripMul: 1,
    },
    conesAt: [0.35, 0.7],
    // Bukit-bukit curam ala jalanan kota tua; di puncak 0.61 mobil terasa ringan
    heights: [[0.13, 0], [0.22, 5], [0.26, 5], [0.33, 1.5], [0.45, 6.5], [0.565, 1.5], [0.61, 5.9], [0.655, 1.4], [0.74, 4], [0.87, 0]],
  },
];

const REVERSED = '-r';

/** Sirkuit yang sama dilaju ke arah sebaliknya: tikungan, rekor, dan ghost-nya berbeda. */
export function reverseTrack(def: TrackDef): TrackDef {
  const mirror = (spots?: number[]) => spots?.map((f) => 1 - f);
  return {
    ...def,
    id: def.id + REVERSED,
    name: `${def.name} ⟲`,
    points: [def.points[0], ...def.points.slice(1).reverse()],
    rampsAt: mirror(def.rampsAt),
    conesAt: mirror(def.conesAt),
    heights: def.heights?.map(([lap, metres]): HeightKnot => [1 - lap, metres]).reverse(),
  };
}

/** Id sirkuit asal, tanpa penanda arah terbalik. */
export function baseTrackId(id: string): string {
  return id.endsWith(REVERSED) ? id.slice(0, -REVERSED.length) : id;
}

/** Sirkuit bawaan (dua arah); yang digambar pemain sendiri tidak ikut papan skor global. */
export function isOfficialTrack(id: string): boolean {
  return TRACKS.some((d) => d.id === baseTrackId(id));
}

export function findTrack(id: string): TrackDef {
  const def = TRACKS.find((d) => d.id === baseTrackId(id)) ?? TRACKS[0];
  return id.endsWith(REVERSED) ? reverseTrack(def) : def;
}
