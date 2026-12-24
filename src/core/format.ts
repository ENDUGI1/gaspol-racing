import { settings } from '../data/settings';

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** 83456 -> "01:23.456"; null -> "--:--.---" */
export function formatTime(ms: number | null): string {
  if (ms === null) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${pad(m)}:${pad(s)}.${pad(Math.floor(ms % 1000), 3)}`;
}

/** 83456 -> "1:23.456" (versi ringkas untuk toast) */
export function formatShort(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${pad(s % 60)}.${pad(Math.floor(ms % 1000), 3)}`;
}

/** 1250000 -> "Rp 1.250.000" */
export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

/** 83 -> "1:23" */
export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${pad(Math.floor(seconds % 60))}`;
}

/** 0.84 -> "0,8" (koma desimal Indonesia) */
export function formatDecimal(value: number): string {
  return value.toFixed(1).replace('.', settings.lang === 'id' ? ',' : '.');
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
