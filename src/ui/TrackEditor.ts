import { TrackData, trackSelfTooClose } from '../world/TrackData';
import { TRACKS } from '../world/tracks';
import { CUSTOM_TRACK_HALF_WIDTH as HW } from '../core/constants';
import type { TrackPoints } from '../core/trackLink';

// Pemetaan kanvas editor (px) <-> dunia (m)
const SCALE = 0.68;
const CX = 190;
const CY = 150;
const MIN_POINTS = 6;
const MAX_POINTS = 16;
const GRAB_RADIUS_PX = 12;

export interface EditorStatus { ready: boolean; tooClose: boolean }

/**
 * Editor sirkuit di kanvas: ketuk = titik baru, seret = geser. Pratinjau
 * memakai kurva Catmull-Rom yang sama persis dengan game, selebar jalan.
 * Titik disimpan di instance supaya tetap ada saat layar editor dibuka lagi.
 */
export class TrackEditor {
  private points: TrackPoints = [];
  private tooClose = false;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private onChange: (status: EditorStatus) => void = () => {};

  get status(): EditorStatus {
    return { ready: this.points.length >= MIN_POINTS && !this.tooClose, tooClose: this.tooClose };
  }

  worldPoints(): TrackPoints {
    return this.points.map(([x, y]) => [Math.round((x - CX) * SCALE), Math.round((y - CY) * SCALE)]);
  }

  mount(canvas: HTMLCanvasElement, onChange: (status: EditorStatus) => void): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.onChange = onChange;
    this.bindPointer();
    this.refresh();
  }

  undo(): void { this.points.pop(); this.refresh(); }
  clear(): void { this.points = []; this.refresh(); }

  private refresh(): void {
    this.tooClose = this.points.length >= MIN_POINTS && trackSelfTooClose(this.worldPoints(), HW);
    this.draw();
    this.onChange(this.status);
  }

  private bindPointer(): void {
    let dragIdx = -1;
    this.canvas.addEventListener('pointerdown', (e) => {
      const [x, y] = this.toCanvas(e);
      dragIdx = this.points.findIndex(([px, py]) => Math.hypot(px - x, py - y) < GRAB_RADIUS_PX);
      if (dragIdx === -1 && this.points.length < MAX_POINTS) {
        this.points.push([x, y]);
        dragIdx = this.points.length - 1;
      }
      this.canvas.setPointerCapture(e.pointerId);
      this.refresh();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (dragIdx === -1) return;
      this.points[dragIdx] = this.toCanvas(e);
      this.refresh();
    });
    this.canvas.addEventListener('pointerup', () => { dragIdx = -1; });
  }

  private toCanvas(e: PointerEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    const s = this.canvas.width / r.width;
    return [(e.clientX - r.left) * s, (e.clientY - r.top) * s];
  }

  private draw(): void {
    const { ctx, canvas, points } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (points.length >= 3) this.drawRoadPreview();
    else if (points.length === 2) this.drawGuideLine();
    this.drawControlPoints();
  }

  private drawRoadPreview(): void {
    const ctx = this.ctx;
    const preview = new TrackData({ id: '_preview', name: '_preview', halfWidth: HW, points: this.worldPoints(), theme: TRACKS[0].theme });
    const path = preview.samples.map((s) => [s.x / SCALE + CX, s.z / SCALE + CY]);
    const stroke = (width: number, color: string, dash: number[] = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(path[0][0], path[0][1]);
      for (const p of path) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
    };
    stroke(((HW + 2.5) * 2) / SCALE, this.tooClose ? 'rgba(232,53,42,.55)' : 'rgba(232,53,42,.32)'); // zona dinding
    stroke((HW * 2) / SCALE, '#3a3a40');         // aspal
    stroke(1.2, 'rgba(255,255,255,.8)', [6, 6]); // garis tengah

    // Panah arah start di titik pertama
    const a = path[0];
    const b = path[2] ?? path[1];
    ctx.save();
    ctx.fillStyle = '#7df0a8';
    ctx.translate(a[0], a[1]);
    ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-5, -6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawGuideLine(): void {
    const [a, b] = this.points;
    this.ctx.strokeStyle = 'rgba(255,255,255,.4)';
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    this.ctx.moveTo(a[0], a[1]);
    this.ctx.lineTo(b[0], b[1]);
    this.ctx.stroke();
  }

  private drawControlPoints(): void {
    const ctx = this.ctx;
    ctx.font = '700 13px Overpass, sans-serif';
    this.points.forEach(([x, y], i) => {
      ctx.fillStyle = i === 0 ? '#7df0a8' : '#ffc21a';
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(String(i + 1), x + 8, y - 7);
    });
  }
}
