import type { Mood } from '../entities/temperament';

/** Ikon gambar sendiri (kisi 24×24, garis tebal) supaya seragam di semua HP — tidak bergantung gaya emoji. */
const LINES = {
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4.5v15l12-7.5z',
  sound: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.2a8.2 8.2 0 0 1 0 11.6',
  mute: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  camera: 'M3 8h3.5L8 5.5h8L17.5 8H21v11H3zM12 10a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z',
  reset: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4v4.5H9',
  left: 'M15 4.5 7 12l8 7.5',
  right: 'M9 4.5l8 7.5-8 7.5',
  gas: 'M8.5 3.5h7l1 17h-9zM9 8h6M8.8 12h6.4M8.5 16h7',
  brake: 'M4 7h16v9H4zM8 7v9M12 7v9M16 7v9M12 16v4.5',
  nitro: 'M12 2.8c.6 3.6 5.6 5.6 5.6 11A5.6 5.6 0 0 1 12 20.2a5.6 5.6 0 0 1-5.6-5.8c0-2.3 1.2-3.6 2.4-5 .4 1.7 1 2.4 1.9 2.7-.4-3.6-.2-6.700 1.300-9.300z',
  drift: 'M4 20c0-6 3-8 7-9s6-3 6-7M10 20c0-3.600 2-4.800 4.500-5.600S21 11 21 7M14 6.500 17 3.500l3 3',
  check: 'M4.500 12.500 10 18 19.500 6.500',
  cross: 'M6 6l12 12M18 6 6 18',
  star: 'M12 3l2.700 5.700 6.300.8-4.600 4.300 1.200 6.200L12 17l-5.600 3 1.200-6.200L3 9.500l6.300-.8z',
  trophy: 'M7.500 4h9v6a4.500 4.500 0 0 1-9 0zM7.500 5.500H4c0 3.500 1.200 5 3.700 5.300M16.500 5.500H20c0 3.500-1.200 5-3.700 5.300M12 14.500V18M8 20.500h8',
  medal: 'M8 3l4 6 4-6M12 9a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 12.500v5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700',
  rain: 'M7 14.500a4 4 0 0 1 .3-8 5.200 5.200 0 0 1 9.900 1.300 3.400 3.400 0 0 1-.2 6.700zM8.500 17.500l-1 3M12.500 17.500l-1 3M16.500 17.500l-1 3',
  clouds: 'M9.500 19.500a3.800 3.800 0 0 1 .2-7.600 4.700 4.700 0 0 1 9 1.200 3.200 3.200 0 0 1-.3 6.400zM5.500 11A4 4 0 1 1 12 6.700M7.500 1.800V3M2 7.500h1.200M3.600 3.600l.9.9',
  ghost: 'M5 20.500V11a7 7 0 0 1 14 0v9.500l-2.400-2-2.300 2-2.300-2-2.300 2-2.300-2zM9.700 10.500v1.500M14.300 10.500v1.500',
  home: 'M3.500 11.500 12 4l8.500 7.500M6 10v10h12V10M10.500 20v-5.500h3V20',
  wrench: 'M20.500 7.500a5 5 0 0 1-6.700 5L7 19.300A2 2 0 0 1 4.200 16.500L11 9.700a5 5 0 0 1 5.500-6.600L13.800 6l3.700 3.700z',
  photo: 'M3.500 5h17v14h-17zM3.500 15.500l5-4.500 4 3.500 3-2.500 5 4.500M15.500 8.500v.1',
  chart: 'M4 20V11M9.500 20V4M15 20v-6.500M20.500 20V8',
  gear: 'M12 8.700a3.300 3.300 0 1 0 0 6.600 3.300 3.300 0 0 0 0-6.600zM12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100',
  flag: 'M5.500 21.500V3.500M5.500 4.500h13l-2.500 4 2.500 4h-13',
  road: 'M8.500 3.500 4 20.500M15.500 3.500 20 20.500M12 4v3M12 10.500v3.500M12 17.500v3',
  map: 'M3.500 6 9 4l6 2.500L20.500 4v14L15 20.500 9 18l-5.500 2zM9 4v14M15 6.500v14',
  bolt: 'M13.500 2.500 5 13.500h5.500L9.500 21.500 19 9.500h-6z',
  crown: 'M4 18.500 2.800 7.500l5.200 4L12 4.500l4 7 5.200-4L20 18.500z',
  bulb: 'M9 17.500h6M10 20.500h4M8.700 15A6.300 6.300 0 1 1 15.300 15c-.6.6-.8 1.300-.8 2.500h-5c0-1.200-.2-1.900-.8-2.500z',
  alert: 'M12 3.500 2.500 20h19zM12 9.500v5M12 17.300v.2',
  link: 'M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1',
  mountain: 'M2.500 19.500 9 7l4 7 2.500-4 6 9.500zM7 11l2 1.500 2-1.500',
  siren: 'M6.5 17v-4.5a5.500 5.500 0 0 1 11 0V17M4 20.500h16V17H4zM12 2.500V4M4.200 5.700l1.200 1.100M19.800 5.700l-1.200 1.100M12 11v3',
  thumb: 'M8 11v9H4.500v-9zM8 11l3.800-7.500c1.900 0 2.700 1.300 2.200 3L13.300 10H18.700a1.700 1.700 0 0 1 1.600 2.100l-1.500 6.300a2 2 0 0 1-2 1.600H8',
  tilt: 'M5.500 8.500 17 4.500l2.500 7L8 15.500zM4 19c2.500 2 5 2.500 8 2.500M4 19v3M4 19h3',
  buttons: 'M7 7a5 5 0 1 0 0 10A5 5 0 0 0 7 7zM17 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM7.800 10l-2 2 2 2M16.200 10l2 2-2 2',
  stick: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM5.500 12h1M17.500 12h1',
  target: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5',
  move: 'M12 3v18M3 12h18M9.500 5.500 12 3l2.500 2.500M9.500 18.500 12 21l2.500-2.500M5.500 9.500 3 12l2.500 2.500M18.500 9.500 21 12l-2.500 2.500',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  undo: 'M8.500 5 4 9.500 8.500 14M4 9.500h10a5.200 5.200 0 0 1 0 10.500H9',
  trash: 'M4 6.500h16M9 6.500V4h6v2.500M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6',
} as const;

export type IconName = keyof typeof LINES;

export function icon(name: IconName, className = ''): string {
  return `<svg class="icon ${className}" viewBox="0 0 24 24" aria-hidden="true"><path d="${LINES[name]}"/></svg>`;
}

export function medalIcon(medal: 'gold' | 'silver' | 'bronze'): string {
  return icon('medal', `medal-${medal}`);
}

const MOOD_ICON: Record<Exclude<Mood, 'calm'>, IconName> = { grudge: 'nitro', respect: 'thumb', cocky: 'crown', driven: 'bolt' };

/** Kosong untuk lawan yang biasa saja. */
export function moodIcon(mood: Mood): string {
  return mood === 'calm' ? '' : icon(MOOD_ICON[mood], `mood-${mood}`);
}

/** Isi semua elemen ber-atribut data-icon di index.html. */
export function hydrateIcons(): void {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon as IconName));
  });
}
