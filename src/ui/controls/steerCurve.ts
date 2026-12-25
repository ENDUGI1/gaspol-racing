/**
 * Haluskan setir analog (-1..1): daerah mati di tengah supaya lurus itu mudah,
 * lalu makin peka ke tepi. Simpangan kecil jadi koreksi halus, simpangan penuh tetap penuh.
 */
export function steerCurve(raw: number, deadZone: number, power: number): number {
  const size = Math.min(1, Math.abs(raw));
  if (size <= deadZone) return 0;
  return Math.sign(raw) * ((size - deadZone) / (1 - deadZone)) ** power;
}
