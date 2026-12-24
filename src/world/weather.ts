import * as THREE from 'three';
import type { TrackTheme } from './tracks';

/** dry = cerah, rain = hujan dari awal, dynamic = hujan datang & pergi di tengah balapan. */
export type WeatherPlan = 'dry' | 'rain' | 'dynamic';

const RAIN_RAMP_S = 7;
const SOAK_S = 16;  // aspal kering -> basah kuyup
const DRY_S = 38;   // aspal basah -> kering: jauh lebih lama

/** Keadaan cuaca: seberapa deras hujannya, dan seberapa basah aspalnya (tertinggal di belakang hujan). */
export class Weather {
  rainfall: number;
  wetness: number;
  private raining: boolean;
  private untilChange: number;
  private event: 'rain' | 'clear' | null = null;

  constructor(readonly plan: WeatherPlan) {
    this.raining = plan === 'rain';
    this.rainfall = this.wetness = this.raining ? 1 : 0;
    this.untilChange = plan === 'dynamic' ? 14 + Math.random() * 16 : Infinity;
  }

  /** Bisakah turun hujan di sesi ini? (menentukan efek mana yang perlu disiapkan) */
  get canRain(): boolean { return this.plan !== 'dry'; }

  update(dt: number): void {
    this.untilChange -= dt;
    if (this.untilChange <= 0) {
      this.raining = !this.raining;
      this.event = this.raining ? 'rain' : 'clear';
      this.untilChange = 38 + Math.random() * 30;
    }
    const target = this.raining ? 1 : 0;
    this.rainfall = approach(this.rainfall, target, dt / RAIN_RAMP_S);
    this.wetness = approach(this.wetness, target, dt / (this.raining ? SOAK_S : DRY_S));
  }

  /** Perubahan cuaca sejak terakhir ditanya (sekali baca). */
  consumeEvent(): 'rain' | 'clear' | null {
    const event = this.event;
    this.event = null;
    return event;
  }
}

function approach(value: number, target: number, step: number): number {
  return value + THREE.MathUtils.clamp(target - value, -step, step);
}

/** Versi hujan dari suasana sebuah sirkuit: langit mendung, matahari redup, kabut mendekat, aspal licin. */
export function rainyTheme(dry: TrackTheme): TrackTheme {
  if (dry.rain) return dry;
  const toward = (from: number, day: number, night: number, k: number) =>
    new THREE.Color(from).lerp(new THREE.Color(dry.night ? night : day), k).getHex();
  return {
    ...dry,
    sky: {
      top: toward(dry.sky.top, 0x4d5a6b, 0x0b0e18, 0.8),
      horizon: toward(dry.sky.horizon, 0x9ba7b3, 0x262a3c, 0.75),
      cloudLight: toward(dry.sky.cloudLight, 0xb4bec9, 0x3a3f52, 0.8),
      cloudShade: toward(dry.sky.cloudShade, 0x5f6b7b, 0x10131f, 0.8),
      clouds: 0.88,
    },
    sun: { ...dry.sun, color: toward(dry.sun.color, 0xdce6f2, 0xbccbff, 0.7), intensity: dry.sun.intensity * 0.36 },
    ambient: dry.ambient * 0.95,
    fog: [dry.fog[0] * 0.4, dry.fog[1] * 0.62],
    gripMul: 0.76,
    rain: true,
  };
}
