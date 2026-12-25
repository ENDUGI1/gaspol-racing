import type { Hud, MapDot, TowerRow, HudStatus } from '../../ui/hud';
import type { GameAudio } from '../../services/audio';
import type { BotSkill } from '../../entities/Bot';
import type { RaceSession } from '../RaceSession';
import type { Telemetry } from '../systems/Telemetry';
import type { RaceMode, RaceRequest, ResultData } from '../types';

/**
 * Yang boleh dilakukan sebuah mode terhadap game. Mode bergantung pada
 * interface ini, bukan pada kelas Game — jadi mode mudah dites & diganti.
 */
export interface ModeHost {
  readonly hud: Hud;
  readonly audio: GameAudio;
  /** Akhiri balapan: tampilkan banner, lalu layar hasil setelah jeda. */
  finish(banner: string, result: ResultData, delayMs: number): void;
  /** Dunia melambat sekejap untuk momen penting. */
  slowMotion(seconds: number): void;
  /** Mulai sesi baru (mis. kualifikasi selesai -> balapan utama). */
  restart(request: RaceRequest, delayMs: number): void;
}

/** Kebutuhan dunia yang diminta mode sebelum sesi dibangun. */
export interface SessionNeeds {
  gridSlot?: number;
  /** Mobil sudah melaju dalam barisan saat lampu padam. */
  rollingStart?: boolean;
  bots: BotSkill[];
}

/**
 * Aturan satu mode permainan. Tambah mode baru = buat kelas baru yang
 * mengimplementasi interface ini; game loop tidak perlu disentuh.
 */
export interface GameMode {
  readonly id: RaceMode;
  /** Target lap untuk HUD; null = tanpa batas. */
  readonly hudLaps: number | null;
  /** Tampilkan waktu sektor? (tak relevan di mode yang bukan soal waktu lap) */
  readonly showSectors: boolean;
  sessionNeeds(): SessionNeeds;
  attach(session: RaceSession): void;
  /** Lampu start padam. */
  onGo(now: number): void;
  onLapStart(now: number): void;
  onLapComplete(ms: number): void;
  /** Dipanggil tiap frame selama balapan berlangsung. */
  update(tm: Telemetry): void;
  /** Tiap frame selama dunia bergerak, termasuk saat hitung mundur dan setelah finis. */
  afterFrame(dt: number): void;
  /** Teks status besar di tengah atas HUD (posisi, skor, timer). */
  hudStatus(now: number): HudStatus | null;
  extraMapDots(): MapDot[];
  /** Klasemen langsung untuk papan di kiri layar; kosong = tidak ada. */
  liveStandings(): TowerRow[];
}

/** Default no-op supaya tiap mode hanya menulis yang relevan. */
export abstract class BaseMode implements GameMode {
  abstract readonly id: RaceMode;
  readonly hudLaps: number | null = null;
  readonly showSectors: boolean = true;
  protected session!: RaceSession;

  constructor(protected host: ModeHost, protected request: RaceRequest) {}

  sessionNeeds(): SessionNeeds { return { bots: [] }; }
  attach(session: RaceSession): void { this.session = session; }
  onGo(_now: number): void {}
  onLapStart(_now: number): void {}
  onLapComplete(_ms: number): void {}
  update(_tm: Telemetry): void {}
  afterFrame(_dt: number): void {}
  hudStatus(_now: number): HudStatus | null { return null; }
  extraMapDots(): MapDot[] { return []; }
  liveStandings(): TowerRow[] { return []; }
}

/** Banner delta antar-lap ala F1 (hijau = lebih cepat dari lap terbaik sesi ini). */
export class LapDelta {
  private best: number | null = null;

  constructor(private hud: Hud) {}

  record(ms: number): void {
    if (this.best !== null) this.hud.showDelta(ms - this.best);
    this.best = this.best === null ? ms : Math.min(this.best, ms);
  }
}
