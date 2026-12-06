import * as THREE from 'three';
import type { LapTimer } from '../world/LapTimer';
import { formatTime } from '../core/format';
import { t } from '../core/i18n';
import type { TrackData } from '../world/TrackData';

export interface MapDot { pos: THREE.Vector3; color: string }

export class Hud {
  private lapsEl = document.getElementById('laps')!;
  private timesEl = document.getElementById('times')!;
  private posEl = document.getElementById('position')!;
  private wrongEl = document.getElementById('wrongway')!;
  private toastEl = document.getElementById('toast')!;
  private nitroFill = document.getElementById('nitro-fill')!;
  private speedoCtx: CanvasRenderingContext2D;
  private mapCtx: CanvasRenderingContext2D;
  private mapPath: { x: number; y: number }[] = [];
  private mapScale = 1;
  private mapOffset = { x: 0, y: 0 };
  private toastTimer: number | null = null;
  private lastLapLabel = '';
  private lastRank = '';

  constructor() {
    this.speedoCtx = (document.getElementById('speedo') as HTMLCanvasElement).getContext('2d')!;
    this.mapCtx = (document.getElementById('minimap') as HTMLCanvasElement).getContext('2d')!;
  }

  /** Siapkan jalur minimap untuk sirkuit aktif */
  setTrack(track: TrackData) {
    const xs = track.samples.map((s) => s.x);
    const zs = track.samples.map((s) => s.z);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const size = 118;
    const pad = 8;
    this.mapScale = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
    this.mapOffset = {
      x: pad + (size - pad * 2 - (maxX - minX) * this.mapScale) / 2 - minX * this.mapScale,
      y: pad + (size - pad * 2 - (maxZ - minZ) * this.mapScale) / 2 - minZ * this.mapScale,
    };
    this.mapPath = track.samples.map((s) => ({
      x: s.x * this.mapScale + this.mapOffset.x,
      y: s.z * this.mapScale + this.mapOffset.y,
    }));
  }

  update(
    speedKmh: number,
    gear: number,
    lap: LapTimer,
    totalLaps: number | null, // null = time trial (tanpa batas)
    racePosition: string | null,
    nitroCharge: number,
    nitroActive: boolean,
    dots: MapDot[]
  ) {
    // Lap & waktu
    const lapLabel = totalLaps !== null
      ? `${t('lap')} ${Math.min(lap.lapCount + 1, totalLaps)}/${totalLaps}`
      : `${t('lap')}: ${lap.lapCount}`;
    if (lapLabel !== this.lastLapLabel) {
      this.lapsEl.textContent = lapLabel;
      if (this.lastLapLabel) punch(this.lapsEl);
      this.lastLapLabel = lapLabel;
    }
    this.timesEl.innerHTML =
      `${t('time')}: ${formatTime(lap.started ? lap.current : null)}<br />` +
      `${t('last_lap')}: ${formatTime(lap.last)}<br />` +
      `${t('best_lap')}: ${formatTime(lap.best)}`;

    this.posEl.textContent = racePosition ?? '';
    // Denyut saat posisi balapan berubah (menyalip / disalip) — hanya teks "P#/#"
    const rank = racePosition?.match(/^P\d+/)?.[0] ?? '';
    if (rank && rank !== this.lastRank && this.lastRank) punch(this.posEl, 1.35);
    this.lastRank = rank;
    this.posEl.style.display = racePosition ? 'block' : 'none';
    this.wrongEl.style.display = lap.wrongWay ? 'block' : 'none';
    if (lap.wrongWay) this.wrongEl.textContent = t('wrong_way');

    // Nitro bar
    this.nitroFill.style.width = `${Math.round(nitroCharge * 100)}%`;
    this.nitroFill.classList.toggle('burning', nitroActive);

    this.drawSpeedo(speedKmh, gear, nitroActive);
    this.drawMinimap(dots);
  }

  private drawSpeedo(kmh: number, gear: number, nitro: boolean) {
    const c = this.speedoCtx;
    const W = 150, H = 150, cx = W / 2, cy = H / 2 + 8, R = 60;
    c.clearRect(0, 0, W, H);

    const a0 = Math.PI * 0.75;
    const a1 = Math.PI * 2.25;
    const maxKmh = 160;

    // Busur latar
    c.lineWidth = 9;
    c.strokeStyle = 'rgba(255,255,255,0.18)';
    c.beginPath();
    c.arc(cx, cy, R, a0, a1);
    c.stroke();

    // Busur kecepatan
    const frac = Math.min(1, kmh / maxKmh);
    const grad = c.createLinearGradient(0, H, W, 0);
    grad.addColorStop(0, nitro ? '#58c4ff' : '#ffd166');
    grad.addColorStop(1, nitro ? '#9b5cff' : '#ff5f4d');
    c.strokeStyle = grad;
    c.beginPath();
    c.arc(cx, cy, R, a0, a0 + (a1 - a0) * frac);
    c.stroke();

    // Jarum
    const ang = a0 + (a1 - a0) * frac;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(ang) * (R - 14), cy + Math.sin(ang) * (R - 14));
    c.stroke();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(cx, cy, 4, 0, Math.PI * 2);
    c.fill();

    // Angka & gear
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.font = '28px "Racing Sans One", system-ui, sans-serif';
    c.fillText(String(Math.round(kmh)), cx, cy - 16);
    c.font = '11px "Titillium Web", system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.fillText('km/h', cx, cy - 2);
    c.font = '17px "Racing Sans One", system-ui, sans-serif';
    c.fillStyle = nitro ? '#58c4ff' : '#ffd166';
    c.fillText(`G${gear}`, cx, cy + 34);
  }

  private drawMinimap(dots: MapDot[]) {
    const c = this.mapCtx;
    c.clearRect(0, 0, 130, 130);
    if (this.mapPath.length === 0) return;
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = 3;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(this.mapPath[0].x, this.mapPath[0].y);
    for (const p of this.mapPath) c.lineTo(p.x, p.y);
    c.closePath();
    c.stroke();

    for (const d of dots) {
      c.fillStyle = d.color;
      c.beginPath();
      c.arc(d.pos.x * this.mapScale + this.mapOffset.x, d.pos.z * this.mapScale + this.mapOffset.y, 3.4, 0, Math.PI * 2);
      c.fill();
    }
  }

  showToast(text: string) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 3200);
  }

  private deltaTimer: number | null = null;

  /** Banner delta waktu antar-lap ala F1: hijau lebih cepat, merah lebih lambat */
  showDelta(deltaMs: number) {
    const el = document.getElementById('delta')!;
    const good = deltaMs <= 0;
    el.textContent = `${good ? '' : '+'}${(deltaMs / 1000).toFixed(3)}`;
    el.className = good ? 'good' : 'bad';
    el.style.display = 'block';
    if (this.deltaTimer) clearTimeout(this.deltaTimer);
    this.deltaTimer = window.setTimeout(() => { el.style.display = 'none'; }, 2400);
  }

  showCenterText(text: string, big = true) {
    const el = document.getElementById('center-text')!;
    el.textContent = text;
    el.style.display = text ? 'block' : 'none';
    el.classList.toggle('big', big);
  }

  /** Lampu start ala F1: n lampu menyala (0..5); null = sembunyikan. */
  setStartLights(lit: number | null) {
    const el = document.getElementById('startlights')!;
    el.classList.toggle('show', lit !== null);
    el.querySelectorAll('i').forEach((light, i) => light.classList.toggle('on', lit !== null && i < lit));
  }

  private boostTimer: number | null = null;

  /** Badge singkat saat mini-turbo menyala. */
  showBoost() {
    const el = document.getElementById('boost')!;
    el.textContent = t('mini_turbo');
    el.classList.remove('show');
    void el.offsetWidth; // restart animasi CSS
    el.classList.add('show');
    if (this.boostTimer) clearTimeout(this.boostTimer);
    this.boostTimer = window.setTimeout(() => el.classList.remove('show'), 900);
  }
}

/** Denyut singkat pada angka HUD yang berubah — mata langsung tertuju ke sana. */
function punch(el: HTMLElement, scale = 1.25): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const base = getComputedStyle(el).transform;
  const from = base === 'none' ? '' : base;
  el.animate(
    [{ transform: `${from} scale(${scale})` }, { transform: `${from} scale(1)` }],
    { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1.3)' }
  );
}
