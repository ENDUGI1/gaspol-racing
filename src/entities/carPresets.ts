import type { BodyId } from './body';

// Data mobil yang bisa dipilih di garasi + mobil yang dipakai bot AI.
// Semua mobil pemain terbuka sejak awal, dan semuanya dibangun dari kode (lihat body/).

export interface Livery { number: string; tag: string }

export interface CarPreset {
  id: string;
  name: string;
  body: BodyId;
  color: number;
  /** Warna strip & sayap. */
  accent: number;
  livery: Livery;
  /** Plat nomor di garasi. */
  plate?: string;
  engineMul: number;
  gripMul: number;
  /** Pengali kecepatan puncak. */
  speedMul?: number;
  /** Seberapa lebar mobil mengayun saat drift. */
  driftMul?: number;
  /** Karakter suara mesin (1 = normal). */
  pitch?: number;
  /** Offroad: hampir tidak kena penalti rumput. */
  grassImmune?: boolean;
}

export const CARS: CarPreset[] = [
  {
    id: 'merah', name: 'Garuda GT', body: 'garuda', color: 0xd01f1f, accent: 0xf4f1e8, livery: { number: '17', tag: 'GARUDA' }, plate: 'B 17 GRD',
    engineMul: 1, gripMul: 1, pitch: 1,
  },
  {
    id: 'biru', name: 'Bandit Drift', body: 'bandit', color: 0x1f57d6, accent: 0xff4f9a, livery: { number: '86', tag: 'BANDIT' }, plate: 'D 86 RFT',
    engineMul: 1.08, gripMul: 0.92, speedMul: 0.98, driftMul: 1.25, pitch: 1.05,
  },
  {
    id: 'kuning', name: 'Lebah Grip', body: 'lebah', color: 0xf5b800, accent: 0x17171a, livery: { number: '08', tag: 'LEBAH' }, plate: 'L 8 BAH',
    engineMul: 0.98, gripMul: 1.15, speedMul: 0.95, driftMul: 0.82, pitch: 0.95,
  },
  {
    id: 'hyper', name: 'Hyper F1', body: 'hyper', color: 0xff6a13, accent: 0x1b2350, livery: { number: '1', tag: 'HYPER' }, plate: 'B 1 GAS',
    engineMul: 1.22, gripMul: 0.95, speedMul: 1.08, driftMul: 0.78, pitch: 1.22,
  },
  {
    id: 'offroad', name: 'Rajawali 4x4', body: 'rajawali', color: 0x1f9d55, accent: 0xff8a1f, livery: { number: '44', tag: 'RAJAWALI' }, plate: 'N 44 RJW',
    engineMul: 0.95, gripMul: 1, speedMul: 0.94, driftMul: 1.08, pitch: 0.85, grassImmune: true,
  },
];

export const BOT_PRESETS: CarPreset[] = [
  { id: 'bot-patroli', name: 'Patroli', body: 'patroli', color: 0xf2f2ee, accent: 0x1c2a5e, livery: { number: '110', tag: 'PATROLI' }, engineMul: 1, gripMul: 1 },
  { id: 'bot-angkot', name: 'Angkot 07', body: 'angkot', color: 0x2f9e6e, accent: 0xffd23f, livery: { number: '07', tag: 'BLOK M' }, engineMul: 1, gripMul: 1 },
  { id: 'bot-badak', name: 'Badak V8', body: 'badak', color: 0x6b2fb8, accent: 0xf4f1e8, livery: { number: '99', tag: 'BADAK' }, engineMul: 1, gripMul: 1 },
];

/** Patroli di mode kejar-kejaran: tenaganya berlebih, kecepatannya diatur AI menurut level siaga. */
export const PATROL_PRESET: CarPreset = { ...BOT_PRESETS[0], id: 'patroli-kejar', engineMul: 1.4, gripMul: 1.1, speedMul: 1.35 };

export function findCar(id: string): CarPreset {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}
