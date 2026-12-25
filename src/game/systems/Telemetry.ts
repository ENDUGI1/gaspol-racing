import type { RaceSession } from '../RaceSession';
import type { InputState } from '../../ui/controls/Input';

/** Ringkasan keadaan mobil pemain di satu frame — dihitung sekali, dipakai semua sistem. */
export interface Telemetry {
  dt: number;
  now: number;
  speedKmh: number;
  slip: number;
  drifting: boolean;
  onGrass: boolean;
  crash: number;
  /** Event satu-frame. */
  nitroStarted: boolean;
  miniTurbo: boolean;
  /** Lama lompatan yang berakhir di frame ini (detik), 0 = tidak ada. */
  landing: number;
  gear: number;
  rpm: number;
  input: InputState;
}

export function readTelemetry(session: RaceSession, input: InputState, dt: number, now: number): Telemetry {
  const car = session.car;
  const speedKmh = car.speedKmh();
  const slip = Math.abs(car.lateralSlip());
  const { gear, rpm } = car.gearInfo();
  return {
    dt,
    now,
    speedKmh,
    slip,
    drifting: car.drifting || (slip > 3 && speedKmh > 30),
    onGrass: session.playerOnGrass(),
    crash: car.consumeCrash(),
    nitroStarted: car.consumeNitroStart(),
    miniTurbo: car.consumeMiniTurbo(),
    landing: car.consumeLanding(),
    gear,
    rpm,
    input,
  };
}
