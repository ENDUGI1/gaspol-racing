// Data mobil yang bisa dipilih di garasi + mobil yang dipakai bot AI.
// Semua mobil pemain terbuka sejak awal.

export interface CarPreset {
  id: string;
  name: string;
  color: number;
  engineMul: number;
  gripMul: number;
  /** Model 3D (OBJ/GLB). Tanpa ini, atau kalau gagal termuat, dipakai mobil prosedural. */
  modelUrl?: string;
  /** Karakter suara mesin (1 = normal). */
  pitch?: number;
  /** Offroad: hampir tidak kena penalti rumput. */
  grassImmune?: boolean;
}

export const CARS: CarPreset[] = [
  { id: 'merah', name: 'Garuda GT', color: 0xd42a2a, engineMul: 1.0, gripMul: 1.0, modelUrl: '/models/cars/SportsCar.obj', pitch: 1.0 },
  { id: 'biru', name: 'Bandit Drift', color: 0x2a6bd4, engineMul: 1.12, gripMul: 0.85, modelUrl: '/models/cars/SportsCar2.obj', pitch: 1.05 },
  { id: 'kuning', name: 'Lebah Grip', color: 0xf2c14e, engineMul: 0.92, gripMul: 1.15, modelUrl: '/models/cars/Taxi.obj', pitch: 0.95 },
  { id: 'hyper', name: 'Hyper F1', color: 0xd42a2a, engineMul: 1.3, gripMul: 0.88, modelUrl: '/models/kit/raceCarRed.glb', pitch: 1.22 },
  { id: 'offroad', name: 'Rajawali 4x4', color: 0x6b7f8a, engineMul: 0.95, gripMul: 1.05, modelUrl: '/models/cars/SUV.obj', pitch: 0.85, grassImmune: true },
];

export const BOT_PRESETS: CarPreset[] = [
  { id: 'bot-cop', name: 'Polisi', color: 0x2a3f5f, engineMul: 1, gripMul: 1, modelUrl: '/models/cars/Cop.obj' },
  { id: 'bot-n1', name: 'Warga 1', color: 0x9a5fd4, engineMul: 1, gripMul: 1, modelUrl: '/models/cars/NormalCar1.obj' },
  { id: 'bot-n2', name: 'Warga 2', color: 0x3fa66b, engineMul: 1, gripMul: 1, modelUrl: '/models/cars/NormalCar2.obj' },
];

export function findCar(id: string): CarPreset {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}
