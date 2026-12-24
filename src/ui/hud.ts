import * as THREE from 'three';
import type { SectorSplit } from '../game/systems/SectorTimer';
import type { LapTimer } from '../world/LapTimer';
import { formatTime } from '../core/format';
import { t } from '../core/i18n';
import type { TrackData } from '../world/TrackData';

export interface MapDot { pos: THREE.Vector3; color: string }

/** Satu baris papan klasemen; `id` tetap untuk mobil yang sama supaya barisnya bisa bergeser mulus. */
export interface TowerRow { id: string; name: string; color: string; you: boolean; gap: string }

/** Semua yang ditampilkan HUD dalam satu frame. */
export interface HudFrame {
  speedKmh: number;
  gear: number;
  rpm: number;
  lap: LapTimer;
  /** null = tanpa batas lap. */
  totalLaps: number | null;
  status: string | null;
  nitroCharge: number;
  nitroActive: boolean;
  dots: MapDot[];
  /** Urut dari posisi terdepan; kosong = papan disembunyikan. */
  standings: TowerRow[];
  /** Waktu tiap sektor lap ini; null = belum dilewati. Kosong = disembunyikan. */
  sectors: readonly (SectorSplit | null)[];
}

const SPEEDO = { w: 264, h: 104 };
const MAP_SIZE = 140;
const TOWER_ROW_PX = 27;
const REV_SEGMENTS = 26;

export class Hud {
  private lapsEl = document.getElementById('laps')!;
  private timesEl = document.getElementById('times')!;
  private posEl = document.getElementById('position')!;
  private wrongEl = document.getElementById('wrongway')!;
  private toastEl = document.getElementById('toast')!;
  private towerEl = document.getElementById('tower')!;
  private sectorsEl = document.getElementById('sectors')!;
  private sectorEls = [...document.querySelectorAll<HTMLElement>('#sectors > i')];
  private towerRows = new Map<string, HTMLElement>();
  private speedoCtx: CanvasRenderingContext2D;
  private mapCtx: CanvasRenderingContext2D;
  private mapPath: { x: number; y: number }[] = [];
  private mapScale = 1;
  private mapOffset = { x: 0, y: 0 };
  private toastTimer: number | null = null;
  private lastLapLabel = '';
  private lastRank = '';

  constructor() {
    this.speedoCtx = sharpContext('speedo', SPEEDO.w, SPEEDO.h);
    this.mapCtx = sharpContext('minimap', MAP_SIZE, MAP_SIZE);
  }

  /** Siapkan jalur minimap untuk sirkuit aktif */
  setTrack(track: TrackData) {
    const xs = track.samples.map((s) => s.x);
    const zs = track.samples.map((s) => s.z);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const size = MAP_SIZE;
    const pad = 12;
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

  update(f: HudFrame) {
    this.updateLaps(f.lap, f.totalLaps);
    this.updateStatus(f.status);
    this.wrongEl.style.display = f.lap.wrongWay ? 'block' : 'none';
    if (f.lap.wrongWay) this.wrongEl.textContent = t('wrong_way');
    this.updateTower(f.standings);
    this.updateSectors(f.sectors);
    this.drawSpeedo(f);
    this.drawMinimap(f.dots);
  }

  private updateLaps(lap: LapTimer, totalLaps: number | null) {
    const label = totalLaps !== null
      ? `${t('lap')} ${Math.min(lap.lapCount + 1, totalLaps)}/${totalLaps}`
      : `${t('lap')} ${lap.lapCount + 1}`;
    if (label !== this.lastLapLabel) {
      this.lapsEl.textContent = label;
      if (this.lastLapLabel) punch(this.lapsEl);
      this.lastLapLabel = label;
    }
    const row = (key: string, ms: number | null) => `<span>${t(key)}</span><b>${formatTime(ms)}</b>`;
    this.timesEl.innerHTML =
      row('time', lap.started ? lap.current : null) + row('last_lap', lap.last) + row('best_lap', lap.best);
  }

  private updateStatus(status: string | null) {
    this.posEl.textContent = status ?? '';
    this.posEl.style.display = status ? 'block' : 'none';
    // Denyut saat posisi balapan berubah (menyalip / disalip) — hanya teks "P#/#"
    const rank = status?.match(/^P\d+/)?.[0] ?? '';
    if (rank && rank !== this.lastRank && this.lastRank) punch(this.posEl, 1.35);
    this.lastRank = rank;
  }

  private updateSectors(splits: HudFrame['sectors']) {
    this.sectorsEl.style.display = splits.length ? 'flex' : 'none';
    this.sectorEls.forEach((el, i) => {
      const split = splits[i];
      el.className = split?.verdict ?? '';
      setText(el, split ? (split.ms / 1000).toFixed(2) : `S${i + 1}`);
    });
  }

  /** Papan klasemen ala siaran TV: baris bergeser mulus saat ada yang menyalip. */
  private updateTower(rows: TowerRow[]) {
    this.towerEl.style.display = rows.length ? 'block' : 'none';
    this.towerEl.style.height = `${rows.length * TOWER_ROW_PX}px`;
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      seen.add(r.id);
      let el = this.towerRows.get(r.id);
      if (!el) {
        el = document.createElement('div');
        el.innerHTML = '<i></i><u></u><b></b><span></span>';
        this.towerRows.set(r.id, el);
        this.towerEl.append(el);
      }
      el.classList.toggle('you', r.you);
      el.style.transform = `translateY(${i * TOWER_ROW_PX}px)`;
      const [pos, chip, name, gap] = el.children as unknown as HTMLElement[];
      setText(pos, String(i + 1));
      chip.style.background = r.color;
      setText(name, r.name);
      setText(gap, r.gap);
    });
    for (const [id, el] of this.towerRows) {
      if (seen.has(id)) continue;
      el.remove();
      this.towerRows.delete(id);
    }
  }

  /** Gigi, putaran mesin, kecepatan, dan nitro dalam satu gugus. */
  private drawSpeedo({ speedKmh, gear, rpm, nitroActive, nitroCharge }: HudFrame) {
    const c = this.speedoCtx;
    c.clearRect(0, 0, SPEEDO.w, SPEEDO.h);
    c.save();
    c.transform(1, 0, -0.16, 1, 16, 0); // miring ke kanan, senada dengan huruf

    // Lampu putaran mesin: putih -> kuning -> merah
    const lit = Math.round(rpm * REV_SEGMENTS);
    const step = 238 / REV_SEGMENTS;
    for (let i = 0; i < REV_SEGMENTS; i++) {
      const k = i / REV_SEGMENTS;
      const height = 9 + k * 10;
      c.fillStyle = i >= lit ? 'rgba(255,255,255,.16)' : nitroActive ? '#58c4ff' : k > 0.82 ? '#ff4438' : k > 0.6 ? '#ffd166' : '#f4f7fb';
      c.fillRect(i * step, 22 - height, step - 2.5, height);
    }

    c.fillStyle = 'rgba(11,21,32,.62)';
    c.fillRect(0, 28, 48, 52);
    c.fillStyle = rpm > 0.9 ? '#ff4438' : '#ffd166';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.font = '42px "Racing Sans One", system-ui, sans-serif';
    c.fillText(String(gear), 24, 69);

    c.fillStyle = '#ffffff';
    c.textAlign = 'right';
    c.font = '60px "Racing Sans One", system-ui, sans-serif';
    c.fillText(String(Math.round(speedKmh)), 186, 77);
    c.textAlign = 'left';
    c.fillStyle = 'rgba(255,255,255,.75)';
    c.font = '600 14px "Titillium Web", system-ui, sans-serif';
    c.fillText('km/h', 194, 76);

    c.fillStyle = 'rgba(255,255,255,.16)';
    c.fillRect(0, 87, 238, 9);
    const grad = c.createLinearGradient(0, 0, 238, 0);
    grad.addColorStop(0, nitroActive ? '#ffd166' : '#58c4ff');
    grad.addColorStop(1, nitroActive ? '#ff4438' : '#9b5cff');
    c.fillStyle = grad;
    c.fillRect(0, 87, 238 * nitroCharge, 9);
    c.restore();
  }

  private drawMinimap(dots: MapDot[]) {
    const c = this.mapCtx;
    c.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
    if (this.mapPath.length === 0) return;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(this.mapPath[0].x, this.mapPath[0].y);
    for (const p of this.mapPath) c.lineTo(p.x, p.y);
    c.closePath();
    c.strokeStyle = 'rgba(11,21,32,.65)';
    c.lineWidth = 9;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.92)';
    c.lineWidth = 4;
    c.stroke();

    // Mobil pemain (indeks 0) digambar terakhir & lebih besar supaya selalu terlihat
    for (let i = dots.length - 1; i >= 0; i--) {
      const x = dots[i].pos.x * this.mapScale + this.mapOffset.x;
      const y = dots[i].pos.z * this.mapScale + this.mapOffset.y;
      c.beginPath();
      c.arc(x, y, i === 0 ? 5.5 : 4, 0, Math.PI * 2);
      c.fillStyle = dots[i].color;
      c.fill();
      c.strokeStyle = '#0b1520';
      c.lineWidth = 1.6;
      c.stroke();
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

/** Konteks 2D setajam layar (canvas CSS w×h, piksel sesuai devicePixelRatio). */
function sharpContext(id: string, w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.getElementById(id) as HTMLCanvasElement;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(ratio, ratio);
  return ctx;
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/** Denyut singkat pada angka HUD yang berubah — mata langsung tertuju ke sana. */
function punch(el: HTMLElement, scale = 1.25): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Buang denyut sebelumnya dulu; kalau tidak, skalanya saling mengalikan sampai memenuhi layar
  el.getAnimations().forEach((a) => a.cancel());
  const base = getComputedStyle(el).transform;
  const from = base === 'none' ? '' : base;
  el.animate(
    [{ transform: `${from} scale(${scale})` }, { transform: `${from} scale(1)` }],
    { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1.3)' }
  );
}
