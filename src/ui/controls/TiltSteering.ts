import { settings } from '../../data/settings';
import { steerCurve } from './steerCurve';

const DEG = 180 / Math.PI;
/** Sudut setir penuh (derajat) di kepekaan terendah dan tertinggi. */
const FULL_LOCK = { calm: 34, sharp: 14 };
const DEAD_ZONE = 0.05;
const CURVE = 1.2;
const SMOOTHING_S = 0.045;      // meredam gemetar tangan tanpa terasa telat
const SETTLE_S = 0.6;
/** Posisi tengah boleh ikut cara duduk pemain, tapi tidak sejauh HP yang sedang tergeletak miring. */
const MAX_NEUTRAL = 18;

type PermissionedEvent = { requestPermission?: () => Promise<string> };

/** Setir dengan memiringkan HP seperti roda kemudi, tegak maupun rebah, di kedua arah landscape. */
export class TiltSteering {
  /** -1 (kanan) .. 1 (kiri), sama dengan input lain. */
  steer = 0;
  /** Selama belum balapan, titik tengah mengikuti cara pemain memegang HP. */
  settling = true;
  onSteer: (steer: number) => void = () => {};
  private roll = 0;
  private neutral = 0;
  private lastEvent = 0;

  constructor() {
    window.addEventListener('deviceorientation', (e) => this.read(e));
  }

  /** Sensornya benar-benar mengirim data (laptop punya event ini juga, tapi kosong). */
  get available(): boolean { return this.lastEvent > 0; }

  /** iOS hanya mau memberi izin sensor dari dalam ketukan pemain. */
  static async requestPermission(): Promise<void> {
    if (typeof DeviceOrientationEvent === 'undefined') return;
    await (DeviceOrientationEvent as unknown as PermissionedEvent).requestPermission?.().catch(() => {});
  }

  /** Jadikan posisi HP sekarang sebagai "lurus". */
  center(): void {
    this.neutral = clamp(this.roll, MAX_NEUTRAL);
    this.publish();
  }

  private read({ beta, gamma }: DeviceOrientationEvent): void {
    if (beta === null || gamma === null) return;
    const now = performance.now();
    const dt = this.available ? Math.min(0.1, (now - this.lastEvent) / 1000) : Infinity;
    this.lastEvent = now;
    this.roll += (rollOf(beta, gamma, screenAngle()) - this.roll) * follow(dt, SMOOTHING_S);
    if (this.settling) this.neutral += (clamp(this.roll, MAX_NEUTRAL) - this.neutral) * follow(dt, SETTLE_S);
    this.publish();
  }

  private publish(): void {
    const lock = FULL_LOCK.calm + (FULL_LOCK.sharp - FULL_LOCK.calm) * settings.tiltSensitivity;
    this.steer = -steerCurve((this.roll - this.neutral) / lock, DEAD_ZONE, CURVE);
    this.onSteer(this.steer);
  }
}

/** Lebih rebah dari ini, putaran roda kemudi nyaris tidak terbaca gravitasi; berhenti mengompensasi. */
const MIN_UPRIGHT = 0.7;

/**
 * Kemiringan layar terhadap gravitasi (derajat, + = sisi kanan turun), dihitung dari arah "atas"
 * di sumbu layar. Dibagi seberapa tegak layarnya, supaya HP yang dipegang rebah tetap sama pekanya.
 */
export function rollOf(beta: number, gamma: number, angle: number): number {
  const [b, g, a] = [beta / DEG, gamma / DEG, angle / DEG];
  // Arah "atas" dunia di sumbu perangkat, diproyeksikan ke sumbu kanan layar
  const upX = -Math.cos(b) * Math.sin(g);
  const upY = Math.sin(b);
  const alongRight = upX * Math.cos(a) - upY * Math.sin(a);
  const upright = Math.max(MIN_UPRIGHT, Math.hypot(upX, upY));
  return Math.asin(Math.max(-1, Math.min(1, -alongRight / upright))) * DEG;
}

function screenAngle(): number {
  return screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
}

const clamp = (v: number, limit: number): number => Math.max(-limit, Math.min(limit, v));
const follow = (dt: number, time: number): number => 1 - Math.exp(-dt / time);
