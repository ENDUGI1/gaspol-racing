import * as THREE from 'three';
import type { Car } from '../../entities/Car';
import { ParticlePool, Rain } from '../../world/particles';
import { SkidMarks } from '../../world/skidmarks';
import type { ActorState } from '../replay/Recording';
import type { TrackData } from '../../world/TrackData';
import type { Weather } from '../../world/weather';

const UP_SLOW = new THREE.Vector3(0, 0.9, 0);
const DUST_COLOR = { park: 0x9a8a5c, beach: 0xe2c48e, mountain: 0x6f6249, city: 0x6b6d75 } as const;

export interface FxState { drifting: boolean; onGrass: boolean; speedKmh: number }

/** Efek visual ban, knalpot, benturan & cuaca. */
export class VehicleFx {
  private readonly smoke: ParticlePool;
  private readonly dust: ParticlePool;
  private readonly flame: ParticlePool;
  private readonly sparks: ParticlePool;
  private readonly spray: ParticlePool | null;
  private readonly skids: SkidMarks;
  private readonly rain: Rain | null;

  constructor(scene: THREE.Scene, track: TrackData, private readonly weather: Weather) {
    const { theme } = track.def;
    const dim = theme.night ? 0.28 : theme.rain ? 0.7 : 0.95;
    this.smoke = new ParticlePool(scene, track, {
      color: new THREE.Color(0.86, 0.87, 0.9).multiplyScalar(dim), opacity: 0.42, size: [0.7, 4.2], life: 1.5, count: 220,
    });
    this.dust = new ParticlePool(scene, track, {
      color: new THREE.Color(DUST_COLOR[theme.biome]).multiplyScalar(dim), opacity: 0.5, size: [0.6, 3.4], life: 1.1,
    });
    this.flame = new ParticlePool(scene, track, {
      color: new THREE.Color(0.35, 0.75, 2.6), opacity: 0.9, size: [0.55, 0.12], life: 0.16, additive: true, count: 60,
    });
    this.sparks = new ParticlePool(scene, track, {
      color: new THREE.Color(5, 2.2, 0.6), opacity: 1, size: [0.2, 0.06], life: 0.5, gravity: 9, additive: true, count: 90,
    });
    this.spray = weather.canRain
      ? new ParticlePool(scene, track, { color: 0xb8c4d0, opacity: 0.2, size: [0.5, 3.2], life: 0.7, count: 260 })
      : null;
    this.skids = new SkidMarks(scene, track);
    this.rain = weather.canRain ? new Rain(scene) : null;
  }

  /** Semburan percikan di titik benturan. */
  burst(car: Car, intensity: number): void {
    const v = car.body.linvel();
    const base = new THREE.Vector3(v.x * 0.4, 2.2, v.z * 0.4);
    const at = car.group.position.clone().addScaledVector(car.forwardDir(), 1.2);
    at.y -= 0.28;
    for (let i = 0; i < 10 + intensity * 26; i++) this.sparks.emit(at, base, 9, 1.4);
  }

  /** Mendarat dari lompatan: debu mengepul di keempat roda, percikan kalau hentakannya keras. */
  touchdown(car: Car, seconds: number): void {
    const v = car.body.linvel();
    const spread = new THREE.Vector3(v.x * 0.3, 1.2, v.z * 0.3);
    for (const side of [0, 1] as const) {
      for (let i = 0; i < 6 + seconds * 10; i++) this.dust.emit(car.rearWheelWorld(side), spread, 5, 0.7);
    }
    if (seconds > 0.6) this.burst(car, 0.25);
  }

  /** Asap dari kap mesin mobil yang mogok. */
  engineSmoke(car: Car, dt: number): void {
    if (Math.random() > dt * 22) return;
    const hood = car.group.position.clone().addScaledVector(car.forwardDir(), 1.3);
    this.smoke.emit(hood, new THREE.Vector3(0, 2.1, 0), 0.9);
  }

  update(dt: number, player: Car, state: FxState, rivals: Car[], cameraPos: THREE.Vector3): void {
    const v = player.body.linvel();
    const velocity = new THREE.Vector3(v.x, 0, v.z);
    if (state.drifting && !state.onGrass) {
      for (const side of [0, 1] as const) {
        const wheel = player.rearWheelWorld(side);
        if (Math.random() < dt * 50) this.smoke.emit(wheel, velocity.clone().multiplyScalar(0.18).add(UP_SLOW), 1.6);
        this.skids.stamp(wheel, velocity);
      }
    }
    if (state.onGrass && state.speedKmh > 25) this.trail(this.dust, player, dt * 34, 1.8);
    if (player.nitroActive || player.boostTime > 0) this.exhaust(player, velocity);
    for (const rival of rivals) {
      if (!rival.nitroActive) continue;
      const rv = rival.body.linvel();
      this.exhaust(rival, new THREE.Vector3(rv.x, 0, rv.z));
    }

    if (this.spray && this.weather.wetness > 0.35) {
      for (const car of [player, ...rivals]) {
        if (car.speedKmh() > 45) this.trail(this.spray, car, dt * 38, 1.4);
      }
    }
    this.advance(dt, cameraPos);
  }

  private advance(dt: number, rainAround: THREE.Vector3): void {
    for (const pool of [this.smoke, this.dust, this.flame, this.sparks, this.spray]) pool?.update(dt);
    if (this.rain) {
      this.rain.amount = this.weather.rainfall;
      this.rain.update(dt, rainAround);
    }
  }

  /** Efek dari rekaman: badan fisikanya diam, jadi arah dan laju diambil dari keadaan yang terekam. */
  replay(dt: number, actors: readonly ActorState[], track: TrackData): void {
    for (const { car, position, forward, speed, visible, nitro, drifting, airTime } of actors) {
      if (!visible) continue;
      const velocity = forward.clone().multiplyScalar(speed);
      const grounded = airTime === 0;
      if (nitro) this.exhaust(car, velocity);
      if (drifting && grounded) {
        for (const side of [0, 1] as const) {
          if (Math.random() < dt * 50) this.smoke.emit(car.rearWheelWorld(side), velocity.clone().multiplyScalar(0.18).add(UP_SLOW), 1.6);
        }
      }
      if (grounded && speed > 7 && !track.isOnRoad(position)) this.trail(this.dust, car, dt * 34, 1.8, velocity);
      if (this.spray && grounded && speed > 12 && this.weather.wetness > 0.35) this.trail(this.spray, car, dt * 38, 1.4, velocity);
    }
    this.advance(dt, actors[0].position);
  }

  private trail(pool: ParticlePool, car: Car, chance: number, jitter: number, motion?: THREE.Vector3): void {
    const v = motion ?? car.body.linvel();
    const velocity = new THREE.Vector3(v.x * 0.35, 1.3, v.z * 0.35);
    for (const side of [0, 1] as const) {
      if (Math.random() < chance) pool.emit(car.rearWheelWorld(side), velocity, jitter);
    }
  }

  private exhaust(car: Car, velocity: THREE.Vector3): void {
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(car.group.quaternion);
    for (const side of [1, -1] as const) {
      this.flame.emit(car.visual.exhaustWorld(side), velocity.clone().addScaledVector(back, -4), 0.8, 0.08);
    }
  }
}
