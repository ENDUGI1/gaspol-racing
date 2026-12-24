/** Huruf tampilan: Anybody, melar dari ramping sampai super lebar. Huruf teks: Overpass, turunan huruf rambu jalan. */
const DISPLAY = 'Anybody';
const TEXT = 'Overpass';

type Stretch = 'condensed' | 'normal' | 'expanded' | 'extra-expanded';

/** Pasang huruf tampilan di kanvas (tebal miring, lebar sesuai `stretch`). */
export function useDisplayFont(ctx: CanvasRenderingContext2D, px: number, stretch: Stretch = 'expanded'): void {
  ctx.font = `italic 900 ${px}px ${DISPLAY}, Impact, sans-serif`;
  if ('fontStretch' in ctx) ctx.fontStretch = stretch;
}

export function useTextFont(ctx: CanvasRenderingContext2D, px: number, weight = 700): void {
  ctx.font = `${weight} ${px}px ${TEXT}, "Segoe UI", sans-serif`;
  if ('fontStretch' in ctx) ctx.fontStretch = 'normal';
}

/** Tunggu huruf siap sebelum digambar ke tekstur; tanpa internet lanjut dengan huruf cadangan. */
export async function loadFonts(timeoutMs = 2500): Promise<void> {
  if (!document.fonts) return;
  const wanted = [`italic 900 40px ${DISPLAY}`, `900 40px ${DISPLAY}`, `700 40px ${TEXT}`, `500 40px ${TEXT}`];
  const ready = Promise.all(wanted.map((font) => document.fonts.load(font).catch(() => [])));
  await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
