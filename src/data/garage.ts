import { findCar, type CarPreset } from '../entities/carPresets';
import { progress, saveProgress } from './progress';

/** Warna cat pilihan pemain untuk sebuah mobil (bawaan pabrik kalau belum dipilih). */
export function paintOf(carId: string): number {
  return progress.paints[carId] ?? findCar(carId).color;
}

export function choosePaint(carId: string, color: number): void {
  progress.paints[carId] = color;
  saveProgress();
}

/** Preset mobil lengkap dengan cat pilihan pemain. */
export function equippedCar(carId: string): CarPreset {
  const preset = findCar(carId);
  return { ...preset, color: paintOf(preset.id) };
}
