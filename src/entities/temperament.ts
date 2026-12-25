import type { Car } from './Car';
import type { Neighbour } from './traffic';

/** Kebiasaan seorang pengemudi. 1 = biasa, kecuali disebut lain. */
export interface DrivingStyle {
  /** Seberapa telat berani mengerem. */
  braking: number;
  /** Seberapa dini dan ngotot menyalip. */
  boldness: number;
  /** 0 = tidak pernah menutup jalur, 1 = tepat di depan hidung pengejarnya. */
  defence: number;
  /** 0 = tak tergoyahkan; makin besar makin cepat gugup kalau ditempel. */
  nerves: number;
}

export const EVEN_TEMPERED: DrivingStyle = { braking: 1, boldness: 1, defence: 0, nerves: 0 };

/** Suasana hati terhadap pemain, terbawa dari balapan sebelumnya. */
export type Mood = 'calm' | 'grudge' | 'respect' | 'cocky' | 'driven';

/** Suasana hati mengubah cara mengemudi, tidak pernah kemampuan mobilnya. */
export function inMood(style: DrivingStyle, mood: Mood): DrivingStyle {
  switch (mood) {
    // Dendam: menutup jalur, menyalip lebih ngotot, dan tidak gampang digertak
    case 'grudge': return { ...style, boldness: style.boldness + 0.4, defence: Math.max(0.7, style.defence), nerves: style.nerves * 0.4 };
    // Respek: tidak menghalangi dan memberi ruang
    case 'respect': return { ...style, boldness: style.boldness * 0.8, defence: 0 };
    // Jumawa: tidak menjaga jalur dan kaget kalau ditempel
    case 'cocky': return { ...style, defence: style.defence * 0.4, nerves: style.nerves * 1.5 + 0.5 };
    // Penasaran: konsentrasi penuh dan mengerem lebih telat
    case 'driven': return { ...style, braking: style.braking * 1.08, boldness: style.boldness * 1.2, nerves: style.nerves * 0.4 };
    case 'calm': return style;
  }
}

const PRESSURE_RANGE_M = [2, 10] as const;
const PRESSURE_LIMIT_S = 4;
const PRESSURE_FADE = 0.6;     // per detik saat tidak ditempel
const PRESSURE_MIN_SPEED = 10; // m/s
const SLIP_S = 1.2;
const SLIP_PACE = 0.86;
const COMPOSURE_S = 6;         // setelah gugup, butuh selama ini sebelum bisa gugup lagi

/** Ditempel terlalu lama membuat pengemudi salah hitung: gas terangkat dan mobil melebar sekejap. */
export class Nerves {
  private pressure = 0;
  private slipLeft = 0;
  private rattler: Car | null = null;

  constructor(private readonly weakness: number) {}

  get slipping(): boolean { return this.slipLeft > 0; }
  /** Pengali laju. */
  get pace(): number { return this.slipping ? SLIP_PACE : 1; }

  update(dt: number, speed: number, others: readonly Neighbour[]): void {
    if (this.weakness === 0) return;
    this.slipLeft = Math.max(0, this.slipLeft - dt);
    const [near, far] = PRESSURE_RANGE_M;
    const hunter = speed > PRESSURE_MIN_SPEED ? others.find((n) => n.ahead < -near && n.ahead > -far) : undefined;
    if (this.pressure < 0) {
      this.pressure = Math.min(0, this.pressure + dt);
    } else if (!hunter) {
      this.pressure = Math.max(0, this.pressure - PRESSURE_FADE * dt);
    } else {
      this.pressure += dt * this.weakness;
      if (this.pressure < PRESSURE_LIMIT_S) return;
      this.pressure = -COMPOSURE_S;
      this.slipLeft = SLIP_S;
      this.rattler = hunter.car;
    }
  }

  /** Mobil yang baru saja membuatnya gugup; sekali saja per kejadian. */
  consumeRattler(): Car | null {
    const car = this.rattler;
    this.rattler = null;
    return car;
  }
}

const THREAT_RANGE_M = [6.5, 22] as const;
const THREAT_CLOSING = -0.5;   // m/s; pengejar yang makin jauh tidak perlu ditutup
const SAME_LINE_M = 0.8;
const BLOCK_REACH_M = 3;
const HOLD_S = 2.5;
const PAUSE_S = 3;             // aturan balap: satu kali pindah jalur, lalu biarkan lawan mencoba

/** Menutup jalur pengejar: sekali geser, ditahan sebentar, lalu kembali ke garis biasa. */
export class Defence {
  private lane = 0;
  private holding = 0;
  private pause = 0;
  /** Berapa kali sudah menutup jalur. */
  moves = 0;

  constructor(private readonly will: number) {}

  /** @returns jalur untuk menghalangi, atau null kalau tidak perlu. */
  update(dt: number, me: { offset: number; speed: number }, others: readonly Neighbour[]): number | null {
    if (this.will === 0) return null;
    if (this.holding > 0) {
      this.holding -= dt;
      if (this.holding <= 0) this.pause = PAUSE_S;
      return this.lane;
    }
    this.pause = Math.max(0, this.pause - dt);
    if (this.pause > 0) return null;
    const [near, far] = THREAT_RANGE_M;
    const threat = others.find((n) => n.ahead < -near && n.ahead > -far
      && n.speed - me.speed > THREAT_CLOSING && Math.abs(n.offset - me.offset) > SAME_LINE_M);
    if (!threat) return null;
    this.lane = Math.max(-BLOCK_REACH_M, Math.min(BLOCK_REACH_M, threat.offset * this.will));
    this.holding = HOLD_S;
    this.moves++;
    return this.lane;
  }
}
