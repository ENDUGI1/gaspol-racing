import type { GameAudio } from '../../services/audio';
import type { RaceSession } from '../RaceSession';
import type { Car } from '../../entities/Car';
import type { Telemetry } from './Telemetry';

const CHEER_COOLDOWN_MS = 9000;
const CHEER_RADIUS = 26;

/** Menerjemahkan keadaan balapan jadi suara: mesin, decit, pindah gigi, lawan (doppler), sorak. */
export class AudioDirector {
  private lastGear = 1;
  private lastCheer = 0;

  constructor(private audio: GameAudio) {}

  reset(): void {
    this.lastGear = 1;
    this.lastCheer = 0;
  }

  update(session: RaceSession, tm: Telemetry, racing: boolean): void {
    const car = session.car;
    this.audio.setScreech(!tm.onGrass && tm.slip > 1.4 ? Math.min(1, (tm.slip - 1.4) / 6) : 0);
    this.audio.setRush(tm.speedKmh / 150, car.nitroActive);
    this.audio.setRain(session.weather.rainfall);
    this.audio.updateEngine(tm.rpm, car.throttleNow, car.boosting, car.preset.pitch ?? 1);

    if (tm.gear !== this.lastGear) {
      if (racing && tm.speedKmh > 10 && car.throttleNow > 0.2) this.audio.gearShift();
      this.lastGear = tm.gear;
    }

    this.updateOpponent(session);
    this.updateSiren(session, racing);

    const nearStands = car.group.position.distanceTo(session.track.grandstandPos) < CHEER_RADIUS;
    if (racing && nearStands && tm.speedKmh > 20 && tm.now - this.lastCheer > CHEER_COOLDOWN_MS) {
      this.lastCheer = tm.now;
      this.audio.crowdCheer();
    }
  }

  /** Sirene patroli terdekat: meraung panjang dari jauh, menyalak cepat saat sudah menempel. */
  private updateSiren(session: RaceSession, racing: boolean): void {
    const car = session.car;
    let nearest = Infinity;
    for (const patrol of session.patrols) {
      if (racing && patrol.chasing) nearest = Math.min(nearest, patrol.car.group.position.distanceTo(car.group.position));
    }
    this.audio.setSiren(nearest);
  }

  /** Suara mesin lawan terdekat dengan efek doppler. */
  private updateOpponent(session: RaceSession): void {
    const car = session.car;
    let nearest: Car | null = null;
    let nearestDist = Infinity;
    for (const rival of session.rivals) {
      const d = rival.group.position.distanceTo(car.group.position);
      if (d < nearestDist) { nearestDist = d; nearest = rival; }
    }
    if (!nearest) {
      this.audio.updateOpponent(0, Infinity, 0);
      return;
    }
    const bv = nearest.body.linvel();
    const pv = car.body.linvel();
    const dir = car.group.position.clone().sub(nearest.group.position).normalize();
    const approach = (bv.x - pv.x) * dir.x + (bv.z - pv.z) * dir.z;
    this.audio.updateOpponent(nearest.gearInfo().rpm, nearestDist, approach);
  }
}
