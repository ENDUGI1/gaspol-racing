/** Jenis pelanggaran di surat tilang; urutan ini juga urutan barisnya. */
export const VIOLATIONS = ['fleeing', 'speeding', 'drifting', 'wrongWay', 'ramming', 'wrecking', 'roadblock', 'escape'] as const;
export type Violation = (typeof VIOLATIONS)[number];

export interface FineLine { violation: Violation; amount: number; count: number }

const ROUNDING = 1000;

/** Buku catatan denda: pelanggaran sesaat dihitung per kejadian, yang berlangsung per detik. */
export class FineBook {
  private readonly amounts = new Map<Violation, number>();
  private readonly counts = new Map<Violation, number>();

  /** Pelanggaran yang sedang berlangsung. */
  accrue(violation: Violation, perSecond: number, dt: number): void {
    this.amounts.set(violation, (this.amounts.get(violation) ?? 0) + perSecond * dt);
  }

  /** Satu kejadian. */
  charge(violation: Violation, amount: number): void {
    this.accrue(violation, amount, 1);
    this.counts.set(violation, (this.counts.get(violation) ?? 0) + 1);
  }

  get lines(): FineLine[] {
    return VIOLATIONS
      .map((violation) => ({ violation, amount: roundOff(this.amounts.get(violation) ?? 0), count: this.counts.get(violation) ?? 0 }))
      .filter((line) => line.amount > 0);
  }

  /** Selalu sama dengan jumlah baris yang tercetak. */
  get total(): number {
    return this.lines.reduce((sum, line) => sum + line.amount, 0);
  }
}

const roundOff = (rupiah: number) => Math.round(rupiah / ROUNDING) * ROUNDING;
