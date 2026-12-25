import * as THREE from 'three';
import type { SectorSplit } from '../game/systems/SectorTimer';
import type { LapTimer } from '../world/LapTimer';
import { formatClock, formatTime } from '../core/format';
import { useDisplayFont, useTextFont } from '../core/fonts';
import { t } from '../core/i18n';
import type { Mood } from '../entities/temperament';
import { icon, moodIcon, type IconName } from './icons';
import type { TrackData } from '../world/TrackData';

export interface MapDot { pos: THREE.Vector3; color: string }

/** Satu baris papan klasemen; `id` tetap untuk mobil yang sama supaya barisnya bisa bergeser mulus. */
export interface TowerRow { id: string; name: string; color: string; you: boolean; gap: string; mood: Mood }

/** Angka besar di tengah atas (posisi, skor, sisa waktu) + keterangan kecilnya. */
export interface HudStatus { main: string; side?: string; pursuit?: PursuitGauge }

/** Keadaan kejar-kejaran dengan patroli. */
export interface PursuitGauge {
  level: number;
  levels: number;
  secondsLeft: number;
  /** 0..1; penuh = tertangkap. */
  cornered: number;
  /** 0..1 seberapa dekat patroli: menyalakan pinggir layar. */
  closeness: number;
  /** Patroli di belakang, di luar pandangan kamera. */
  chasers: Chaser[];
}

export interface Chaser {
  /** -1 = jauh di kiri .. 1 = jauh di kanan pemain. */
  side: number;
  metres: number;
}

/** Semua yang ditampilkan HUD dalam satu frame. */
export interface HudFrame {
  speedKmh: number;
  gear: number;
  rpm: number;
  lap: LapTimer;
  /** null = tanpa batas lap. */
  totalLaps: number | null;
  status: HudStatus | null;
  nitroCharge: number;
  nitroActive: boolean;
  /** 1 = dorongan penuh saat dilepas; null = tidak sedang drift. */
  driftCharge: number | null;
  /** Muatan minimum supaya drift menghasilkan dorongan. */
  driftReadyAt: number;
  dots: MapDot[];
  /** Urut dari posisi terdepan; kosong = papan disembunyikan. */
  standings: TowerRow[];
  /** Waktu tiap sektor lap ini; null = belum dilewati. Kosong = disembunyikan. */
  sectors: readonly (SectorSplit | null)[];
}

const SPEEDO = { w: 290, h: 132 };
const MAP_SIZE = 150;
const TOWER_ROW_PX = 29;
const REV_SEGMENTS = 22;
/** Jarak (m) saat kilat patroli di belakang mulai terlihat di tepi bawah layar. */
const CHASER_RANGE_M = 45;
const INK = '#1a1640';
const CLOTH = '#fff6e0';
const YELLOW = '#ffc21a';
const RED = '#e8352a';
const SKY = '#4cc3ff';

export class Hud {
  private lapsEl = document.getElementById('laps')!;
  private lapTimeEl = document.getElementById('laptime')!;
  private driftEl = document.getElementById('drift')!;
  private driftLabel = this.driftEl.querySelector<HTMLElement>('b')!;
  private driftBar = this.driftEl.querySelector<HTMLElement>('u')!;
  private timesEl = document.getElementById('times')!;
  private posEl = document.getElementById('position')!;
  private chaseEl = document.getElementById('chase')!;
  private chaseLamps = [...this.chaseEl.querySelectorAll<HTMLElement>('p > i')];
  private corneredLabel = this.chaseEl.querySelector<HTMLElement>('b')!;
  private corneredBar = this.chaseEl.querySelector<HTMLElement>('s')!;
  private chaserEls = [...document.querySelectorAll<HTMLElement>('#chasers > i')];
  private heatEl = document.getElementById('heat')!;
  private wrongEl = document.getElementById('wrongway')!;
  private toastEl = document.getElementById('toast')!;
  private radioEl = document.getElementById('radio')!;
  private towerEl = document.getElementById('tower')!;
  private sectorsEl = document.getElementById('sectors')!;
  private sectorEls = [...document.querySelectorAll<HTMLElement>('#sectors > i')];
  private towerRows = new Map<string, HTMLElement>();
  private speedoCtx: CanvasRenderingContext2D;
  private mapCtx: CanvasRenderingContext2D;
  /** Gambar sirkuitnya saja; hanya titik mobil yang digambar ulang tiap frame. */
  private mapImage = document.createElement('canvas');
  private speedoShown = '';
  private nitroButton = document.getElementById('btn-nitro')!;
  private nitroShown = -1;
  private mapScale = 1;
  private mapOffset = { x: 0, y: 0 };
  private toastTimer: number | null = null;
  private lastLapLabel = '';
  private lastRank = '';
  private lastTimes = '';

  constructor() {
    this.speedoCtx = sharpContext('speedo', SPEEDO.w, SPEEDO.h);
    this.mapCtx = sharpContext('minimap', MAP_SIZE, MAP_SIZE);
  }

  /** Siapkan jalur minimap untuk sirkuit aktif */
  setTrack(track: TrackData) {
    this.clearMessages();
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
    this.drawTrackImage(track.samples.map((s) => ({
      x: s.x * this.mapScale + this.mapOffset.x,
      y: s.z * this.mapScale + this.mapOffset.y,
    })));
  }

  private drawTrackImage(path: { x: number; y: number }[]): void {
    this.mapImage.width = this.mapCtx.canvas.width;
    this.mapImage.height = this.mapCtx.canvas.height;
    const c = this.mapImage.getContext('2d')!;
    c.setTransform(this.mapCtx.getTransform());
    c.lineJoin = 'round';
    c.beginPath();
    for (const p of path) c.lineTo(p.x, p.y);
    c.closePath();
    c.strokeStyle = INK;
    c.lineWidth = 10;
    c.stroke();
    c.strokeStyle = CLOTH;
    c.lineWidth = 5;
    c.stroke();
  }

  update(f: HudFrame) {
    const pursuit = f.status?.pursuit;
    if (pursuit) this.updatePursuit(pursuit);
    else this.updateLaps(f.lap, f.totalLaps);
    this.updateStatus(f.status);
    const wrongWay = f.lap.wrongWay && !pursuit; // saat kabur, melawan arah itu pilihan
    this.wrongEl.style.display = wrongWay ? 'block' : 'none';
    if (wrongWay) this.wrongEl.textContent = t('wrong_way');
    this.updateTower(f.standings);
    this.updateSectors(f.sectors);
    this.updateDrift(f);
    this.drawSpeedo(f);
    this.fillNitroButton(f.nitroCharge);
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
    setText(this.lapTimeEl, formatTime(lap.started ? lap.current : 0));
    const times = `${lap.last}|${lap.best}|${label}`;
    if (times === this.lastTimes) return;
    this.lastTimes = times;
    const row = (key: string, ms: number | null) => `<span>${t(key)}</span><b>${ms === null ? '-' : formatTime(ms)}</b>`;
    this.timesEl.innerHTML = row('last_lap', lap.last) + row('best_lap', lap.best);
  }

  /** Pelat nomor memuat sisa waktu; lampu sirene = level siaga; batang merah = hampir tertangkap. */
  private updatePursuit({ level, levels, secondsLeft, cornered, closeness, chasers }: PursuitGauge) {
    setText(this.lapTimeEl, formatClock(Math.ceil(secondsLeft)));
    setText(this.lapsEl, t('chase_hold_on'));
    this.lastLapLabel = '';
    this.lastTimes = '';
    this.chaseLamps.forEach((lamp, i) => {
      lamp.hidden = i >= levels;
      lamp.classList.toggle('on', i < level);
    });
    this.chaseEl.classList.toggle('cornered', cornered > 0.02);
    setText(this.corneredLabel, t('chase_cornered'));
    this.corneredBar.style.transform = `scaleX(${cornered.toFixed(3)})`;
    this.heatEl.style.opacity = closeness.toFixed(2);
    this.chaserEls.forEach((el, i) => {
      const chaser = chasers[i];
      const near = chaser ? Math.max(0, 1 - chaser.metres / CHASER_RANGE_M) : 0;
      el.style.opacity = near > 0 ? (0.35 + 0.65 * near).toFixed(2) : '0';
      if (near === 0) return;
      el.style.transform = `translateX(${(chaser.side * 22).toFixed(1)}vw) scale(${(0.6 + near * 0.8).toFixed(2)})`;
      setText(el.firstElementChild as HTMLElement, chaser.metres < 25 ? `${Math.round(chaser.metres)} m` : '');
    });
  }

  private updateStatus(status: HudStatus | null) {
    this.posEl.style.display = status ? 'block' : 'none';
    if (!status) return;
    if (!this.posEl.firstChild) this.posEl.innerHTML = '<span></span> <small></small>';
    const [main, side] = this.posEl.children as unknown as HTMLElement[];
    setText(main, status.main);
    setText(side, status.side ?? '');
    // Denyut saat posisi balapan berubah (menyalip / disalip)
    const rank = /^P\d+$/.test(status.main) ? status.main : '';
    if (rank && rank !== this.lastRank && this.lastRank) punch(this.posEl, 1.35);
    this.lastRank = rank;
  }

  /** Batang muatan drift: kuning = cukup untuk melesat, merah = penuh. */
  private updateDrift({ driftCharge, driftReadyAt }: HudFrame) {
    this.driftEl.classList.toggle('on', driftCharge !== null);
    if (driftCharge === null) return;
    const charge = Math.min(1, driftCharge);
    this.driftEl.classList.toggle('ready', charge >= driftReadyAt);
    this.driftEl.classList.toggle('full', charge >= 1);
    this.driftBar.style.transform = `scaleX(${charge.toFixed(3)})`;
    setText(this.driftLabel, t('drift'));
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
        el.innerHTML = '<i></i><u></u><b></b><em></em><span></span>';
        this.towerRows.set(r.id, el);
        this.towerEl.append(el);
      }
      el.classList.toggle('you', r.you);
      el.style.transform = `translateY(${i * TOWER_ROW_PX}px)`;
      const [pos, chip, name, mood, gap] = el.children as unknown as HTMLElement[];
      setText(pos, String(i + 1));
      chip.style.background = r.color;
      setText(name, r.name);
      setText(gap, r.gap);
      if (mood.dataset.mood !== r.mood) {
        mood.dataset.mood = r.mood;
        mood.innerHTML = moodIcon(r.mood);
      }
    });
    for (const [id, el] of this.towerRows) {
      if (seen.has(id)) continue;
      el.remove();
      this.towerRows.delete(id);
    }
  }

  /** Gigi, putaran mesin, kecepatan, dan nitro dalam satu gugus. */
  private drawSpeedo({ speedKmh, gear, rpm, nitroActive, nitroCharge }: HudFrame) {
    const lit = Math.round(rpm * REV_SEGMENTS);
    const shown = [Math.round(speedKmh), gear, lit, rpm > 0.9, nitroActive, Math.round(nitroCharge * 131)].join();
    if (shown === this.speedoShown) return;
    this.speedoShown = shown;
    const c = this.speedoCtx;
    c.clearRect(0, 0, SPEEDO.w, SPEEDO.h);
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';

    // Lampu putaran mesin membusur naik: krem -> kuning -> merah
    for (let i = 0; i < REV_SEGMENTS; i++) {
      const k = i / (REV_SEGMENTS - 1);
      const x = 22 + k * 250;
      const height = 9 + k * k * 17;
      c.fillStyle = i >= lit ? 'rgba(26,22,64,.72)' : k > 0.82 ? RED : k > 0.6 ? YELLOW : CLOTH;
      c.beginPath();
      c.moveTo(x + 3, 30 - height); c.lineTo(x + 11, 30 - height); c.lineTo(x + 8, 30); c.lineTo(x, 30);
      c.fill();
    }

    c.textAlign = 'right';
    useDisplayFont(c, 78, 'normal');
    paintedText(c, String(Math.round(speedKmh)), 224, 101, 78, CLOTH);
    c.textAlign = 'left';
    useDisplayFont(c, 46, 'normal');
    paintedText(c, String(gear), 14, 101, 46, rpm > 0.9 ? '#ff8a7a' : YELLOW);
    useTextFont(c, 15, 800);
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.strokeText('km/h', 236, 100);
    c.fillStyle = CLOTH;
    c.fillText('km/h', 236, 100);

    // Tabung nitro
    c.fillStyle = 'rgba(26,22,64,.82)';
    c.beginPath(); c.roundRect(10, 113, 268, 16, 8); c.fill();
    if (nitroCharge > 0.015) {
      c.fillStyle = nitroActive ? CLOTH : SKY;
      c.beginPath(); c.roundRect(13, 116, Math.max(10, 262 * nitroCharge), 10, 5); c.fill();
    }
  }

  /** Tombol nitro di HP sekaligus tabungnya: terisi dari bawah. */
  private fillNitroButton(charge: number): void {
    const percent = Math.round(charge * 50) * 2;
    if (percent === this.nitroShown) return;
    this.nitroShown = percent;
    this.nitroButton.style.setProperty('--charge', `${percent}%`);
  }

  private drawMinimap(dots: MapDot[]) {
    const c = this.mapCtx;
    c.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
    c.drawImage(this.mapImage, 0, 0, MAP_SIZE, MAP_SIZE);

    // Mobil pemain (indeks 0) digambar terakhir & lebih besar supaya selalu terlihat
    for (let i = dots.length - 1; i >= 0; i--) {
      const x = dots[i].pos.x * this.mapScale + this.mapOffset.x;
      const y = dots[i].pos.z * this.mapScale + this.mapOffset.y;
      c.beginPath();
      c.arc(x, y, i === 0 ? 7 : 4.5, 0, Math.PI * 2);
      c.fillStyle = dots[i].color;
      c.fill();
      c.strokeStyle = i === 0 ? CLOTH : INK;
      c.lineWidth = i === 0 ? 2.5 : 1.8;
      c.stroke();
    }
  }

  showToast(text: string, iconName?: IconName, iconClass = '') {
    this.toastEl.textContent = text;
    if (iconName) this.toastEl.insertAdjacentHTML('afterbegin', icon(iconName, iconClass));
    this.toastEl.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 3200);
  }

  private radioTimer: number | null = null;

  /** Celetukan lawan di bawah papan klasemen. */
  showRadio(name: string, color: string, text: string) {
    const [head, line] = this.radioEl.children as unknown as HTMLElement[];
    head.textContent = name;
    line.textContent = text;
    this.radioEl.style.setProperty('--who', color);
    this.radioEl.classList.add('show');
    if (this.radioTimer) clearTimeout(this.radioTimer);
    this.radioTimer = window.setTimeout(() => this.radioEl.classList.remove('show'), 3400);
  }

  /** Sesi baru: buang pesan sisa balapan sebelumnya. */
  private clearMessages() {
    this.radioEl.classList.remove('show');
    document.getElementById('delta')!.style.display = 'none';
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
  /** Seruan pendek di tengah layar: dorongan drift, lompatan. */
  showBurst(text: string) {
    const el = document.getElementById('boost')!;
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth; // restart animasi CSS
    el.classList.add('show');
    if (this.boostTimer) clearTimeout(this.boostTimer);
    this.boostTimer = window.setTimeout(() => el.classList.remove('show'), 900);
  }
}

/** Huruf lukis spanduk di kanvas: bayangan merah, tepi nila, lalu isi. */
function paintedText(c: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, fill: string): void {
  c.fillStyle = RED;
  c.fillText(text, x + px * 0.07, y + px * 0.07);
  c.strokeStyle = INK;
  c.lineWidth = px * 0.13;
  c.strokeText(text, x, y);
  c.fillStyle = fill;
  c.fillText(text, x, y);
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
