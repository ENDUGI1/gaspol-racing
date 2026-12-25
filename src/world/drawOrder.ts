/**
 * Urutan menggambar benda padat: yang menutupi dulu, yang luas dan mahal belakangan, langit terakhir.
 * Piksel yang sudah tertutup tidak dihitung lagi, dan gambarnya tidak berubah. Benda lain = 0.
 */
export const DRAW_ORDER = { road: 1, ground: 2, ocean: 3, sky: 4 } as const;
