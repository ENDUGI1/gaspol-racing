import * as THREE from 'three';
import type { Car, Surface } from './Car';
import type { InputState } from '../ui/controls/Input';
import type { TrackData } from '../world/TrackData';
import { speedLimitAt } from './Bot';
import { SirenLights } from './SirenLights';

/** reserve = menunggu di luar lintasan, wrecked = rusak berat, standDown = pengejaran selesai. */
export type PatrolState = 'reserve' | 'chasing' | 'wrecked' | 'standDown';

/** Seberapa garang patroli mengejar; naik bersama level siaga. */
export interface PursuitOrders {
  /** Kecepatan puncak (m/s) saat jaraknya sudah dekat. */
  topSpeed: number;
  /** Keberanian menikung (m/s²). */
  grip: number;
  /** Selisih kecepatan (m/s) saat menyeruduk. */
  ram: number;
  /** Jeda (detik) setelah menyeruduk sebelum mencoba lagi. */
  restraint: number;
}

/** Celah di blokade yang harus dituju supaya patroli tidak menabrak temannya sendiri. */
export interface Detour { index: number; lane: number }

const STRIKE_RANGE = 17;      // m: mulai membidik mobil buronan, bukan jalurnya
const ARREST_RANGE = 6.5;     // m: berhenti menjepit begitu buronan terhenti
const CONTACT_RANGE = 4.4;   // m: sudah bersenggolan
const BACK_OFF_M = 10;        // m: jarak yang dijaga selama jeda
const DETOUR_RANGE = 46;
const MAX_CATCH_UP = 0.3;     // tambahan kecepatan saat tertinggal jauh
const TURN_AROUND_SPEED = 8;
const HULL = 1.5;             // jumlah kerasnya benturan sebelum mogok
const STALL_S = 1.1;
const REVERSE_S = 1;

const HOLD: InputState = { steer: 0, throttle: 0, brake: 0, handbrake: true, nitro: false, lookBack: false };

/** Mobil patroli yang memburu satu mobil: fisikanya sama dengan mobil lain, bedanya di niat. */
export class Patrol {
  state: PatrolState = 'reserve';
  /** Detik sejak keadaan terakhir berubah. */
  stateTime = 0;
  /** Beberapa kali tersangkut berturut-turut: lebih baik diganti unit baru. */
  stuck = false;
  detour: Detour | null = null;

  private readonly siren: SirenLights;
  private damage = 0;
  private wreckUnread = false;
  private direction: 1 | -1 = 1;
  private stallTime = 0;
  private reverseLeft = 0;
  private escapes = 0;
  private easeOff = 0;

  /** @param flank jalur khas unit ini relatif buronan (m, + = kiri) supaya regu tidak berbaris */
  constructor(readonly car: Car, private readonly track: TrackData, private readonly flank: number, night: boolean) {
    this.siren = new SirenLights(car.group, night ? 1 : 0.45);
    car.setActive(false);
  }

  get onRoad(): boolean { return this.state !== 'reserve'; }
  get chasing(): boolean { return this.state === 'chasing'; }

  deploy(pos: THREE.Vector3, yaw: number, speed: number): void {
    this.car.setActive(true);
    this.car.placeAt(pos, yaw);
    this.car.launch(speed);
    this.car.consumeCrash();
    this.damage = this.stallTime = this.reverseLeft = this.escapes = this.easeOff = 0;
    this.stuck = false;
    this.enter('chasing');
  }

  withdraw(): void {
    this.car.setActive(false);
    this.enter('reserve');
  }

  /** True sekali tepat setelah unit ini mogok. */
  consumeWreck(): boolean {
    const unread = this.wreckUnread;
    this.wreckUnread = false;
    return unread;
  }

  standDown(): void {
    if (this.state === 'chasing') this.enter('standDown');
  }

  /** Satu tick fisika. */
  update(dt: number, surface: Surface, target: Car, orders: PursuitOrders, go: boolean): void {
    if (!this.onRoad) return;
    this.stateTime += dt;
    this.easeOff = Math.max(0, this.easeOff - dt);
    if (this.state === 'chasing') this.absorbCrash();
    this.car.update(dt, go && this.state === 'chasing' ? this.pursue(dt, target, orders) : HOLD, surface);
  }

  /** Tiap frame gambar. */
  sync(alpha: number, dt: number): void {
    if (!this.onRoad) return;
    this.car.visualSync(alpha, dt);
    this.siren.update(dt, this.state === 'chasing');
  }

  private enter(state: PatrolState): void {
    this.state = state;
    this.stateTime = 0;
  }

  private absorbCrash(): void {
    const hit = this.car.consumeCrash();
    if (hit === 0) return;
    this.damage += hit;
    if (hit > 0.35) this.car.applyDamage(hit);
    if (this.damage < HULL) return;
    this.enter('wrecked');
    this.wreckUnread = true;
  }

  private pursue(dt: number, target: Car, orders: PursuitOrders): InputState {
    const me = this.car.group.position;
    const prey = target.group.position;
    const preyVelocity = target.body.linvel();
    const preySpeed = Math.hypot(preyVelocity.x, preyVelocity.z);
    const speed = this.car.forwardSpeed();
    const distance = Math.hypot(prey.x - me.x, prey.z - me.z);
    const here = this.track.nearestIndex(me);

    this.chooseDirection(here, prey);
    const striking = distance < STRIKE_RANGE;
    const lane = this.detourLane(here);
    const aim = striking && (lane === null || distance < 8)
      ? this.interceptPoint(target, distance)
      : this.lanePoint(here, speed, lane ?? this.laneOf(prey) * 0.6 + this.flank);

    const f = this.car.forwardDir();
    const dx = aim.x - me.x;
    const dz = aim.z - me.z;
    const error = Math.atan2(f.z * dx - f.x * dz, f.x * dx + f.z * dz);
    const facingAway = Math.abs(error) > 1.2;

    // Di aspal basah nyalinya ikut turun, bukan cuma cengkeramannya
    const dryness = THREE.MathUtils.smoothstep(this.track.grip, 0.72, 1);
    const nerve = 0.7 + 0.3 * dryness;
    const corner = speedLimitAt(this.track, here, { topSpeed: orders.topSpeed * this.catchUp(distance), grip: orders.grip * nerve }, this.direction);
    let wanted = striking ? Math.min(corner * (1 + 0.12 * dryness), preySpeed + orders.ram) : corner;
    if (distance < CONTACT_RANGE) this.easeOff = orders.restraint;
    if (striking && this.easeOff > 0) wanted = Math.min(wanted, preySpeed + (distance - BACK_OFF_M) * 0.8);
    if (facingAway) wanted = TURN_AROUND_SPEED;
    const arresting = distance < ARREST_RANGE && preySpeed < 3;
    if (arresting) wanted = 0;

    if (this.wriggleFree(dt, speed, wanted)) {
      return { ...HOLD, handbrake: false, brake: 1, steer: error > 0 ? -1 : 1 };
    }
    const curvature = facingAway ? Math.sign(error) : (2.6 * Math.sin(error)) / Math.max(1, Math.hypot(dx, dz));
    return {
      steer: this.car.steerFor(curvature, this.track.grip),
      throttle: speed < wanted ? 1 : 0,
      brake: speed > wanted + 2 && speed > 1 ? 0.9 : 0,
      handbrake: wanted === 0 && speed < 1,
      nitro: false,
      lookBack: false,
    };
  }

  /** Buronan boleh putar balik; patroli memilih arah lintasan yang lebih dekat ke sana. */
  private chooseDirection(here: number, prey: THREE.Vector3): void {
    const n = this.track.samples.length;
    const ahead = ((this.track.nearestIndex(prey) - here + n * 1.5) % n) - n / 2;
    const metres = Math.abs(ahead) * (this.track.lapLength / n);
    // Di sekitar seberang lintasan kedua arah sama jauhnya: jangan bimbang bolak-balik
    if (metres > 7 && Math.abs(ahead) < n * 0.42) this.direction = ahead > 0 ? 1 : -1;
  }

  private catchUp(distance: number): number {
    return 1 + THREE.MathUtils.clamp((distance - 28) / 110, 0, MAX_CATCH_UP);
  }

  /** Titik di depan buronan, sesuai lama waktu untuk sampai ke sana. */
  private interceptPoint(target: Car, distance: number): THREE.Vector3 {
    const v = target.body.linvel();
    const lead = Math.min(0.45, distance / 40);
    return target.group.position.clone().add(new THREE.Vector3(v.x * lead, 0, v.z * lead));
  }

  private lanePoint(here: number, speed: number, lane: number): THREE.Vector3 {
    const n = this.track.samples.length;
    const lookM = 6 + Math.max(0, speed) * 0.42;
    const i = (here + this.direction * Math.round((lookM / this.track.lapLength) * n) + n) % n;
    const room = this.track.halfWidth - 1.4;
    const offset = THREE.MathUtils.clamp(lane, -room, room);
    const center = this.track.samples[i];
    const tan = this.track.tangents[i];
    return new THREE.Vector3(center.x + tan.z * offset, 0, center.z - tan.x * offset);
  }

  private detourLane(here: number): number | null {
    if (!this.detour) return null;
    const n = this.track.samples.length;
    const ahead = (((this.detour.index - here) * this.direction + n * 1.5) % n) - n / 2;
    const metres = ahead * (this.track.lapLength / n);
    return metres > -4 && metres < DETOUR_RANGE ? this.detour.lane : null;
  }

  private laneOf(pos: THREE.Vector3): number {
    const i = this.track.nearestIndex(pos);
    const center = this.track.samples[i];
    const tan = this.track.tangents[i];
    return (pos.x - center.x) * tan.z - (pos.z - center.z) * tan.x;
  }

  /** Terjepit padahal ingin jalan: mundur sebentar. @returns true selama sedang mundur */
  private wriggleFree(dt: number, speed: number, wanted: number): boolean {
    if (this.reverseLeft > 0) {
      this.reverseLeft -= dt;
      return true;
    }
    if (wanted < 3 || Math.abs(speed) > 2) {
      this.stallTime = 0;
      if (speed > 12) this.escapes = 0;
      return false;
    }
    this.stallTime += dt;
    if (this.stallTime < STALL_S) return false;
    this.stallTime = 0;
    this.reverseLeft = REVERSE_S;
    this.stuck = ++this.escapes > 2;
    return true;
  }
}
