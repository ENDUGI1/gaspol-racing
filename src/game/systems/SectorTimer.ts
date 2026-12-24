const SECTORS = 3;

/** record = tercepat sepanjang masa (ungu), better = tercepat sesi ini (hijau), slower = lebih lambat (kuning). */
export type SectorVerdict = 'record' | 'better' | 'slower';
export interface SectorSplit { ms: number; verdict: SectorVerdict }

/** Waktu per sepertiga lap ala F1. */
export class SectorTimer {
  splits: (SectorSplit | null)[] = Array(SECTORS).fill(null);
  private current = 0;
  private startedAtMs = 0;
  private sessionBest: number[] = Array(SECTORS).fill(Infinity);

  /** @param records waktu terbaik tiap sektor sepanjang masa; diperbarui di tempat */
  constructor(private readonly records: number[], private readonly onRecord: () => void) {}

  onLapStart(): void {
    this.current = 0;
    this.startedAtMs = 0;
  }

  /** @param fraction posisi 0..1 di lintasan; @param lapMs waktu lap berjalan */
  update(fraction: number, lapMs: number): void {
    const boundary = (this.current + 1) / SECTORS;
    if (this.current < SECTORS - 1 && fraction >= boundary && fraction < boundary + 0.15) this.close(lapMs);
  }

  onLapComplete(lapMs: number): void {
    if (this.current === SECTORS - 1) this.close(lapMs);
  }

  private close(lapMs: number): void {
    const i = this.current;
    const ms = lapMs - this.startedAtMs;
    if (i === 0) this.splits = Array(SECTORS).fill(null); // lap baru: bersihkan warna lap sebelumnya

    const isRecord = ms < (this.records[i] ?? Infinity);
    this.splits[i] = { ms, verdict: isRecord ? 'record' : ms <= this.sessionBest[i] ? 'better' : 'slower' };
    this.sessionBest[i] = Math.min(this.sessionBest[i], ms);
    if (isRecord) {
      this.records[i] = ms;
      this.onRecord();
    }
    this.current++;
    this.startedAtMs = lapMs;
  }
}
