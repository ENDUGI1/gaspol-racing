import type { Chaser, HudStatus, MapDot } from '../../ui/hud';
import { BaseMode } from './GameMode';
import { FineBook } from './FineBook';
import type { RaceSession } from '../RaceSession';
import type { Telemetry } from '../systems/Telemetry';
import { PatrolSquad, type AlertPlan } from '../systems/PatrolSquad';
import { trackProgress, saveProgress } from '../../data/progress';
import { unlockAchievement } from '../../data/achievements';
import { formatRupiah } from '../../core/format';
import { t } from '../../core/i18n';

/** Level siaga 1–5: makin lama kabur, makin banyak dan makin nekat pengejarnya. */
const ALERTS: readonly (AlertPlan & { arrestS: number })[] = [
  { units: 1, topSpeed: 34, grip: 15, ram: 2, restraint: 6, arrestS: 4.5, blockEvery: null, gapWidth: 8 },
  { units: 2, topSpeed: 36, grip: 16, ram: 3.5, restraint: 4.5, arrestS: 4, blockEvery: 15, gapWidth: 8 },
  { units: 2, topSpeed: 38.5, grip: 17, ram: 5, restraint: 3.5, arrestS: 3.4, blockEvery: 12, gapWidth: 7.4 },
  { units: 3, topSpeed: 41, grip: 18.5, ram: 7.5, restraint: 1.9, arrestS: 3, blockEvery: 10, gapWidth: 6.8 },
  { units: 3, topSpeed: 44, grip: 20, ram: 9.5, restraint: 1.1, arrestS: 2.6, blockEvery: 8, gapWidth: 6.2 },
];
const ALERT_S = 30;
const CHASE_S = ALERTS.length * ALERT_S;

const ARREST_RANGE_M = 8;
const ARREST_SPEED_KMH = 28;
const BREAK_FREE_S = 1.2;
/** Terkepung mengisi nitro: selalu ada satu kesempatan untuk menerobos keluar. */
const ADRENALINE = 0.3;
const GRACE_S = 4;

/** Rupiah; per detik untuk pelanggaran yang berlangsung, per kejadian untuk sisanya. */
const FINES = {
  fleeingPerLevel: 6_000, speeding: 24_000, drifting: 32_000, wrongWay: 22_000,
  ramming: 75_000, wrecking: 500_000, roadblock: 250_000, escape: 1_500_000,
};
const SPEED_LIMIT_KMH = 90;
const CONTACT_M = 3.5;       // jarak antar pusat mobil saat bodinya beradu
const RAM_COOLDOWN_S = 2;

/** Kabur dari patroli: bertahan sampai level siaga terakhir habis, kumpulkan denda sebesar mungkin. */
export class ChaseMode extends BaseMode {
  readonly id = 'chase' as const;
  readonly showSectors = false;
  private readonly fines = new FineBook();
  private squad!: PatrolSquad;
  private elapsed = 0;
  private level = 1;
  /** 0..1; penuh = tertangkap. */
  private cornered = 0;
  private ramCooldown = 0;
  private over = false;

  attach(session: RaceSession): void {
    super.attach(session);
    session.addPatrols(Math.max(...ALERTS.map((a) => a.units)));
    this.squad = new PatrolSquad(session, {
      onWrecked: () => this.reward('wrecking', FINES.wrecking, 0.5),
      onRoadblockAhead: (side) => this.host.hud.showToast(t(`chase_block_${side}`), 'alert'),
      onRoadblockPassed: () => this.reward('roadblock', FINES.roadblock),
    });
    this.squad.begin();
  }

  onGo(): void {
    this.host.hud.showToast(t('chase_start'), 'siren');
  }

  update(tm: Telemetry): void {
    if (this.over) return;
    this.elapsed += tm.dt;
    this.raiseAlert();
    this.squad.update(tm.dt, ALERTS[this.level - 1]);
    const nearest = this.squad.nearest();
    this.recordFines(tm, nearest);
    this.updateArrest(tm, nearest);
    if (this.cornered >= 1) this.end(false);
    else if (this.elapsed >= CHASE_S) this.end(true);
  }

  afterFrame(dt: number): void {
    this.squad.sync(dt);
  }

  hudStatus(): HudStatus {
    return {
      main: formatRupiah(this.fines.total),
      pursuit: {
        level: this.level,
        levels: ALERTS.length,
        secondsLeft: Math.max(0, CHASE_S - this.elapsed),
        cornered: this.cornered,
        closeness: Math.max(0, 1 - this.squad.nearest() / 32),
        chasers: this.chasersBehind(),
      },
    };
  }

  extraMapDots(): MapDot[] {
    const flash = Math.floor(this.elapsed * 3) % 2 === 0;
    const dots = this.session.patrols
      .filter((p) => p.onRoad)
      .map((p) => ({ pos: p.car.group.position, color: p.chasing ? (flash ? '#e8352a' : '#3d6bff') : '#8b8ba0' }));
    if (this.squad.roadblock.index !== null) dots.push({ pos: this.squad.roadblock.gapPoint(), color: '#ffc21a' });
    return dots;
  }

  /** Patroli di belakang mobil pemain: tidak tertangkap kamera, jadi ditunjukkan HUD. */
  private chasersBehind(): Chaser[] {
    const { car, patrols } = this.session;
    const forward = car.forwardDir();
    const right = car.rightDir();
    return patrols.filter((p) => p.chasing).flatMap((p) => {
      const offset = p.car.group.position.clone().sub(car.group.position);
      if (offset.dot(forward) > -2) return [];
      const metres = offset.length();
      return [{ side: Math.max(-1, Math.min(1, offset.dot(right) / 9)), metres }];
    });
  }

  private raiseAlert(): void {
    const level = Math.min(ALERTS.length, 1 + Math.floor(this.elapsed / ALERT_S));
    if (level === this.level) return;
    this.level = level;
    this.host.audio.beep(true);
    this.host.hud.showToast(t('chase_level', { n: String(level) }), 'siren');
  }

  private recordFines(tm: Telemetry, nearest: number): void {
    const { fines } = this;
    const moving = tm.speedKmh > 30;
    if (moving) fines.accrue('fleeing', FINES.fleeingPerLevel * this.level, tm.dt);
    const excess = Math.min(1.5, (tm.speedKmh - SPEED_LIMIT_KMH) / 40);
    if (excess > 0) fines.accrue('speeding', FINES.speeding * excess, tm.dt);
    if (tm.drifting && moving) fines.accrue('drifting', FINES.drifting, tm.dt);
    if (this.squad.heading < 0 && moving) fines.accrue('wrongWay', FINES.wrongWay, tm.dt);

    this.ramCooldown = Math.max(0, this.ramCooldown - tm.dt);
    if (moving && nearest < CONTACT_M && this.ramCooldown === 0) {
      this.ramCooldown = RAM_COOLDOWN_S;
      fines.charge('ramming', FINES.ramming);
    }
  }

  private updateArrest(tm: Telemetry, nearest: number): void {
    const pinned = this.elapsed > GRACE_S && nearest < ARREST_RANGE_M && tm.speedKmh < ARREST_SPEED_KMH;
    const change = pinned ? tm.dt / ALERTS[this.level - 1].arrestS : -tm.dt / BREAK_FREE_S;
    if (pinned) this.session.car.nitroCharge = Math.min(1, this.session.car.nitroCharge + ADRENALINE * tm.dt);
    this.cornered = Math.min(1, Math.max(0, this.cornered + change));
  }

  private reward(violation: 'wrecking' | 'roadblock', amount: number, slowMotionS = 0): void {
    if (this.over) return;
    this.fines.charge(violation, amount);
    this.host.hud.showToast(`${t(`chase_${violation}`)} +${formatRupiah(amount)}`, violation === 'wrecking' ? 'siren' : 'bolt');
    if (violation === 'wrecking') unlockAchievement('takedown');
    if (slowMotionS > 0) this.host.slowMotion(slowMotionS);
  }

  private end(escaped: boolean): void {
    this.over = true;
    if (escaped) {
      this.fines.charge('escape', FINES.escape);
      this.squad.standDown();
      unlockAchievement('escape');
    } else {
      this.session.parkPlayer();
      this.host.audio.whistle();
    }
    const { total, lines } = this.fines;
    const record = trackProgress(this.request.trackId);
    const newRecord = total > (record.bestFine ?? 0);
    if (newRecord) record.bestFine = total;
    saveProgress();

    this.host.finish(t(escaped ? 'chase_escaped' : 'chase_caught'), {
      mode: 'chase',
      trackId: this.request.trackId,
      lapTimes: [],
      newRecord,
      medal: null,
      playerWon: escaped,
      ticket: { escaped, level: this.level, seconds: Math.round(this.elapsed), lines, total, best: record.bestFine ?? total },
    }, 2600);
  }
}
