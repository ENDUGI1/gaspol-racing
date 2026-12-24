import * as THREE from 'three';
import { GEAR_LIMITS } from './carTuning';

const TOP_GEAR = GEAR_LIMITS.length - 1;
const SHIFT_TIME = 0.13;      // detik tenaga terputus saat naik gigi
const DOWNSHIFT_MARGIN = 5;   // km/h, supaya gigi tidak bolak-balik di batasnya
const IDLE_RPM = 0.12;

/** Girboks otomatis: tenaga terputus sekejap tiap naik gigi, lalu menyentak lagi. */
export class Gearbox {
  gear = 1;
  rpm = IDLE_RPM;
  private shiftLeft = 0;

  update(dt: number, kmh: number, wheelspin: number): void {
    this.shiftLeft = Math.max(0, this.shiftLeft - dt);
    if (this.gear < TOP_GEAR && kmh > GEAR_LIMITS[this.gear]) {
      this.gear++;
      this.shiftLeft = SHIFT_TIME;
    } else if (this.gear > 1 && kmh < GEAR_LIMITS[this.gear - 1] - DOWNSHIFT_MARGIN) {
      this.gear--;
    }
    // Putaran turun ke ~40% tiap ganti gigi, bukan ke nol
    const lo = GEAR_LIMITS[this.gear - 1] * 0.62;
    const span = GEAR_LIMITS[this.gear] - lo;
    const target = THREE.MathUtils.clamp((kmh - lo) / span + wheelspin * 0.25, IDLE_RPM, 1);
    this.rpm += (target - this.rpm) * Math.min(1, dt * 18);
  }

  /** Pengali tenaga mesin: puncak di putaran tengah-atas, hampir nol saat perpindahan. */
  get torque(): number {
    if (this.shiftLeft > 0) return 0.25;
    return 0.86 + 0.2 * Math.sin(Math.PI * Math.min(1, this.rpm * 0.9));
  }

  reset(): void {
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.shiftLeft = 0;
  }
}
