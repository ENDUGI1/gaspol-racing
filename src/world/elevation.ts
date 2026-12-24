/**
 * Satu titik penting di profil ketinggian: [fraksi lap 0..1, tinggi (m)].
 * Tiap titik jadi puncak, lembah, atau ujung ruas datar; di antaranya jalan melandai mulus.
 */
export type HeightKnot = [lap: number, metres: number];

export interface HeightProfile {
  heights: number[];
  /** Kemiringan searah lintasan (m naik per m maju). */
  slopes: number[];
  /** Kelengkungan tegak (1/m): + = puncak (mobil jadi ringan), - = lembah. */
  crests: number[];
}

/** Hitung ketinggian di `count` titik berjarak sama (`spacing` m) mengelilingi lap. */
export function heightProfile(knots: readonly HeightKnot[], count: number, spacing: number): HeightProfile {
  const heights = Array.from({ length: count }, (_, i) => heightAtLap(knots, i / count));
  const at = (i: number) => heights[(i + count) % count];
  return {
    heights,
    slopes: heights.map((_, i) => (at(i + 1) - at(i - 1)) / (2 * spacing)),
    crests: heights.map((h, i) => (2 * h - at(i + 2) - at(i - 2)) / (2 * spacing) ** 2),
  };
}

/** Kosinus antar titik: kemiringannya nol tepat di titik, jadi tidak ada patahan maupun lonjakan liar. */
function heightAtLap(knots: readonly HeightKnot[], lap: number): number {
  if (knots.length === 0) return 0;
  const next = knots.findIndex(([at]) => at > lap);
  const [a, b] = next <= 0
    ? [knots[knots.length - 1], knots[0]]
    : [knots[next - 1], knots[next]];
  const span = (b[0] - a[0] + 1) % 1 || 1;
  const k = ((lap - a[0] + 1) % 1) / span;
  return a[1] + (b[1] - a[1]) * (0.5 - 0.5 * Math.cos(Math.PI * k));
}
