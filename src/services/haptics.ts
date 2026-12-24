import { settings } from '../data/settings';

type DualRumble = {
  playEffect(type: 'dual-rumble', params: { duration: number; strongMagnitude: number; weakMagnitude: number }): Promise<unknown>;
};

/**
 * Getaran fisik: HP (Vibration API) dan gamepad (dual-rumble).
 * Dimatikan saat "kurangi efek" aktif. Perangkat yang tidak mendukung diabaikan diam-diam.
 */
export function haptic(durationMs: number, strong = 0.6, weak = 0.3): void {
  if (settings.reduceFx) return;
  if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(Math.round(durationMs * strong));
  const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
  for (const pad of pads) {
    const actuator = (pad as (Gamepad & { vibrationActuator?: DualRumble }) | null)?.vibrationActuator;
    if (!actuator) continue;
    void actuator
      .playEffect('dual-rumble', { duration: durationMs, strongMagnitude: strong, weakMagnitude: weak })
      .catch(() => {});
  }
}
