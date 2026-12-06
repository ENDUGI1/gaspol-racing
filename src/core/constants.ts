/** ?dev di URL: debug hook window.__game + simulasi tetap jalan saat tab tersembunyi. */
export const DEV = new URLSearchParams(location.search).has('dev');

/** Langkah fisika tetap (detik). Render diinterpolasi di antaranya. */
export const FIXED_DT = 1 / 60;

/** Pengali kecepatan bot per tingkat kesulitan. */
export const DIFFICULTY_SPEED: Record<string, number> = { easy: 0.85, med: 1, hard: 1.15 };

export const BOT_NAMES = ['Rio', 'Sena', 'Dika'] as const;

/** Setengah lebar jalan untuk sirkuit buatan (editor / link). */
export const CUSTOM_TRACK_HALF_WIDTH = 8;
