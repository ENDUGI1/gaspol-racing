export interface TrackTheme {
  sky: number;
  ground: number;
  road: number;
  tree: number;
  trunk: number;
  fogFar: number;
  sunColor: number;
  rain?: boolean;
  night?: boolean;   // malam: bintang, lampu jalan, headlight
  cloudTint?: number;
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
    theme: { sky: 0x87ceeb, ground: 0x3d8b3d, road: 0x3a3a40, tree: 0x2e6b2e, trunk: 0x6b4226, fogFar: 320, sunColor: 0xffffff, gripMul: 1 },
    conesAt: [0.3, 0.62],
  },
  {
    id: 'pantai',
    name: 'Pantai Sunset',
    halfWidth: 9,
    points: [
      [0, -90], [70, -95], [120, -60], [130, 0], [110, 55], [60, 90],
      [0, 100], [-60, 88], [-110, 55], [-130, -5], [-110, -60], [-55, -92],
    ],
    theme: { sky: 0xffb37a, ground: 0xd9c27e, road: 0x44444a, tree: 0x3aa06b, trunk: 0x8a6a3c, fogFar: 380, sunColor: 0xffd9a0, gripMul: 1 },
    rampsAt: [0.3, 0.75],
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
    theme: { sky: 0x9aa7b8, ground: 0x2f5d34, road: 0x33333a, tree: 0x1e4a28, trunk: 0x4a3520, fogFar: 180, sunColor: 0xcfd6e0, rain: true, gripMul: 0.72 },
    conesAt: [0.45],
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
    theme: { sky: 0x0a1020, ground: 0x141f2a, road: 0x30353e, tree: 0x1b3a30, trunk: 0x3a2f26, fogFar: 200, sunColor: 0x8899cc, night: true, gripMul: 1 },
    conesAt: [0.35, 0.7],
  },
];

export function findTrack(id: string): TrackDef {
  return TRACKS.find((d) => d.id === id) ?? TRACKS[0];
}
