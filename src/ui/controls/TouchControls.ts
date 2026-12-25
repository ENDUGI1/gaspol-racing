import { settings } from '../../data/settings';
import { haptic } from '../../services/haptics';
import { steerCurve } from './steerCurve';

export type Pedal = 'left' | 'right' | 'gas' | 'brake' | 'nitro' | 'drift';
const PEDALS: Pedal[] = ['left', 'right', 'gas', 'brake', 'nitro', 'drift'];
const JOYSTICK = 'joystick';

/** Semua elemen kontrol sentuh yang posisinya bisa digeser pemain. */
export const TOUCH_CONTROL_IDS = [...PEDALS.map((p) => `btn-${p}`), JOYSTICK];

const SLACK_PX = 34;        // jempol jarang mendarat pas di tengah: sekitar tombol ikut terhitung
const SWITCH_PX = 6;        // selisih jarak minimal untuk pindah tombol, supaya tidak berkedip di perbatasan
const LET_GO_PX = 90;       // melenceng sejauh ini barulah dianggap lepas
const STICK_REACH = 0.36;   // jangkauan knob, relatif ke lebar joystick
const STICK_DEAD_ZONE = 0.07;
const STICK_CURVE = 1.35;
const TAP_MS = 12;

interface Finger { pedal: Pedal | null; stick: boolean; holdsGas: boolean }

/**
 * Tombol di layar yang memaafkan jempol: daerah tekannya lebih besar dari gambarnya, tidak lepas
 * saat jempol sedikit bergeser, dan gas tetap tertahan ketika jempol yang sama meluncur ke drift atau nitro.
 */
export class TouchControls {
  /** Kemudi joystick, -1 (kanan) .. 1 (kiri). */
  stick = 0;
  /** True saat editor tata letak aktif: sentuhan menggeser tombol, bukan mengemudi. */
  suspended = false;
  private readonly area = document.getElementById('touch')!;
  private readonly base = document.getElementById(JOYSTICK)!;
  private readonly knob = document.getElementById('joy-knob')!;
  private readonly buttons = new Map(PEDALS.map((p) => [p, document.getElementById(`btn-${p}`)!]));
  private readonly fingers = new Map<number, Finger>();
  private rects = new Map<Pedal, DOMRect>();
  private pressed = new Set<Pedal>();
  /** Titik istirahat joystick dan tempat ia sedang mengambang. */
  private rest = new DOMRect();
  private origin = { x: 0, y: 0 };

  constructor() {
    this.area.addEventListener('pointerdown', (e) => this.down(e));
    this.area.addEventListener('pointermove', (e) => this.move(e));
    for (const end of ['pointerup', 'pointercancel'] as const) this.area.addEventListener(end, (e) => this.up(e));
    // Cegah kaca pembesar, zoom ketuk ganda, dan menu tekan lama
    this.area.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.area.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(pedal: Pedal): boolean { return this.pressed.has(pedal); }

  releaseAll(): void {
    this.fingers.clear();
    this.settleStick();
    this.refresh();
  }

  private down(e: PointerEvent): void {
    if (this.suspended) return;
    e.preventDefault();
    this.area.setPointerCapture?.(e.pointerId);
    if (this.fingers.size === 0) this.measure();
    const pedal = this.nearest(e, 0) ?? (this.startsStick(e) ? null : this.nearest(e, SLACK_PX));
    const stick = pedal === null && this.startsStick(e);
    this.fingers.set(e.pointerId, { pedal, stick, holdsGas: pedal === 'gas' });
    if (stick) this.placeStick(e);
    this.refresh();
  }

  private move(e: PointerEvent): void {
    const finger = this.fingers.get(e.pointerId);
    if (!finger) return;
    if (finger.stick) {
      this.pushStick(e.clientX);
      return;
    }
    const held = finger.pedal ? this.distance(finger.pedal, e) : Infinity;
    if (held === 0) return;
    const next = this.nearest(e, Math.min(SLACK_PX, held - SWITCH_PX));
    if (next) finger.pedal = next;
    else if (held > LET_GO_PX) finger.pedal = null;
    if (finger.pedal === 'gas') finger.holdsGas = true;
    else if (finger.pedal !== 'nitro' && finger.pedal !== 'drift') finger.holdsGas = false;
    this.refresh();
  }

  private up(e: PointerEvent): void {
    const finger = this.fingers.get(e.pointerId);
    if (!finger) return;
    this.fingers.delete(e.pointerId);
    if (finger.stick) this.settleStick();
    this.refresh();
  }

  /** Samakan tombol yang menyala dengan jari yang ada di layar. */
  private refresh(): void {
    const next = new Set<Pedal>();
    for (const { pedal, holdsGas } of this.fingers.values()) {
      if (pedal) next.add(pedal);
      if (holdsGas) next.add('gas');
    }
    for (const [pedal, button] of this.buttons) {
      const on = next.has(pedal);
      if (on === this.pressed.has(pedal)) continue;
      button.classList.toggle('active', on);
      if (on) haptic(TAP_MS, 1, 0);
    }
    this.pressed = next;
  }

  private measure(): void {
    this.rects = new Map([...this.buttons].map(([pedal, el]) => [pedal, el.getBoundingClientRect()]));
    this.rest = this.base.getBoundingClientRect();
  }

  private nearest(at: PointerEvent, reach: number): Pedal | null {
    let best: Pedal | null = null;
    let bestDistance = reach;
    for (const [pedal, rect] of this.rects) {
      if (rect.width === 0) continue; // disembunyikan oleh skema kontrol
      const d = this.distance(pedal, at);
      if (d <= bestDistance) [best, bestDistance] = [pedal, d];
    }
    return best;
  }

  private distance(pedal: Pedal, { clientX: x, clientY: y }: PointerEvent): number {
    const r = this.rects.get(pedal)!;
    return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  }

  // ---------- Joystick mengambang ----------

  /** Separuh layar di sisi joystick adalah daerah kemudi: ia muncul di bawah jempol, di mana pun mendaratnya. */
  private startsStick({ clientX, clientY }: PointerEvent): boolean {
    if (settings.controls !== JOYSTICK || this.rest.width === 0) return false;
    if ([...this.fingers.values()].some((f) => f.stick)) return false;
    const half = window.innerWidth / 2;
    const onLeft = this.rest.left + this.rest.width / 2 < half;
    return clientX < half === onLeft && clientY > window.innerHeight * 0.3;
  }

  private placeStick({ clientX, clientY }: PointerEvent): void {
    const radius = this.rest.width / 2;
    this.origin = {
      x: Math.max(radius, Math.min(window.innerWidth - radius, clientX)),
      y: Math.min(window.innerHeight - radius, clientY),
    };
    this.base.classList.add('active');
    haptic(TAP_MS, 1, 0);
    this.pushStick(clientX);
  }

  private pushStick(x: number): void {
    const reach = this.rest.width * STICK_REACH;
    // Didorong melewati batas: alasnya ikut terseret, jadi balik arah langsung terasa
    const excess = Math.abs(x - this.origin.x) - reach;
    if (excess > 0) this.origin.x += Math.sign(x - this.origin.x) * excess;
    const push = x - this.origin.x;
    this.stick = -steerCurve(push / reach, STICK_DEAD_ZONE, STICK_CURVE);
    const { left, top, width } = this.rest;
    this.base.style.transform = `translate(${(this.origin.x - left - width / 2).toFixed(1)}px, ${(this.origin.y - top - width / 2).toFixed(1)}px)`;
    this.knob.style.transform = `translateX(${push.toFixed(1)}px)`;
  }

  private settleStick(): void {
    this.stick = 0;
    this.base.classList.remove('active');
    this.base.style.transform = this.knob.style.transform = '';
  }
}
