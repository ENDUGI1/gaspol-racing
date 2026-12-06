import { isTouchDevice } from '../../ui/input';

type WakeLock = { release(): Promise<void> };
type WakeLockApi = { request(type: string): Promise<WakeLock> };
type LockableOrientation = { lock?: (o: string) => Promise<void> };

/** Kenyamanan main di HP: fullscreen, kunci landscape, layar tidak tidur. */
export class DeviceComfort {
  private wakeLock: WakeLock | null = null;

  enterRace(): void {
    if (!isTouchDevice()) return;
    document.documentElement.requestFullscreen?.().catch(() => {});
    (screen.orientation as unknown as LockableOrientation).lock?.('landscape').catch(() => {});
    (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock
      ?.request('screen')
      .then((lock) => { this.wakeLock = lock; })
      .catch(() => {});
  }

  leaveRace(): void {
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
}
