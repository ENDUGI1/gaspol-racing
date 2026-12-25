/** Apakah pemain sedang bermain dengan sentuhan (bukan sekadar punya layar sentuh). */
export const usingTouch = (): boolean => document.body.classList.contains('touch');

const DRIVING_KEYS = /^(Arrow|Key[WASD]$|Space$)/;

/**
 * Tombol sentuh mengikuti alat yang dipakai: muncul begitu layar disentuh,
 * hilang begitu keyboard dipakai menyetir (laptop layar sentuh, tablet berkeyboard).
 */
export function followInputDevice(): void {
  const { classList } = document.body;
  if (matchMedia('(pointer: coarse)').matches) classList.add('touch');
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') classList.add('touch'); }, true);
  window.addEventListener('keydown', (e) => { if (DRIVING_KEYS.test(e.code)) classList.remove('touch'); });
}

/** iPhone tidak mengizinkan halaman web layar penuh, kecuali dipasang ke Layar Utama. */
export const isIphoneBrowser = (): boolean =>
  /iPhone|iPod/.test(navigator.userAgent) && (navigator as Navigator & { standalone?: boolean }).standalone !== true;
