import { settings } from '../../data/settings';
import { usingTouch } from '../../ui/controls/device';

type WakeLock = { release(): Promise<void> };
type WakeLockNavigator = { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } };
type LockableOrientation = { lock?: (o: string) => Promise<void> };
type PrefixedElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type PrefixedDocument = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> | void };

/** Kenyamanan main: layar penuh, terkunci landscape di HP, dan layar tidak tidur saat balapan. */
export class DeviceComfort {
  private readonly root = document.documentElement as PrefixedElement;
  private readonly doc = document as PrefixedDocument;
  private wakeLock: WakeLock | null = null;
  private racing = false;

  constructor() {
    // Browser melepas kunci layar tiap kali tab disembunyikan
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.racing) void this.stayAwake(); });
  }

  get fullscreenAvailable(): boolean { return Boolean(this.root.requestFullscreen ?? this.root.webkitRequestFullscreen); }
  get isFullscreen(): boolean { return Boolean(document.fullscreenElement ?? this.doc.webkitFullscreenElement); }

  /** Panggil dari ketukan pemain: di HP, game langsung mengambil seluruh layar. */
  immerse(): void {
    if (usingTouch() && settings.fullscreen) void this.enterFullscreen();
  }

  /** Pilihan pemain diingat, jadi yang keluar sengaja tidak dipaksa masuk lagi. */
  async toggleFullscreen(): Promise<void> {
    settings.fullscreen = !this.isFullscreen;
    if (settings.fullscreen) await this.enterFullscreen();
    else await (document.exitFullscreen?.() ?? this.doc.webkitExitFullscreen?.());
  }

  enterRace(): void {
    this.racing = true;
    this.immerse();
    void this.stayAwake();
  }

  leaveRace(): void {
    this.racing = false;
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  private async enterFullscreen(): Promise<void> {
    try {
      if (!this.isFullscreen) {
        await (this.root.requestFullscreen?.({ navigationUI: 'hide' }) ?? this.root.webkitRequestFullscreen?.());
      }
      // Arah layar baru boleh dikunci setelah layar penuh benar-benar aktif
      if (usingTouch()) await (screen.orientation as unknown as LockableOrientation | undefined)?.lock?.('landscape');
    } catch { /* ditolak browser: permainan tetap jalan, ajakan memutar HP mengambil alih */ }
  }

  private async stayAwake(): Promise<void> {
    if (!usingTouch()) return;
    this.wakeLock = await (navigator as unknown as WakeLockNavigator).wakeLock?.request('screen').catch(() => null) ?? null;
  }
}
