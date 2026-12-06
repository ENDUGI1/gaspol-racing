import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Car, type Surface } from '../entities/Car';
import { BOT_PRESETS, type CarPreset } from '../entities/carPresets';
import { Bot, type BotSkill } from '../entities/Bot';
import { createTrack, type Cone } from '../world/trackBuilder';
import type { TrackData } from '../world/TrackData';
import type { TrackDef, TrackTheme } from '../world/tracks';
import type { InputState } from '../ui/input';
import { LapTimer } from '../world/LapTimer';
import { VehicleFx } from './systems/VehicleFx';
import { FIXED_DT } from '../core/constants';
import { settings } from '../data/settings';

export interface SessionSpec {
  def: TrackDef;
  preset: CarPreset;
  /** Posisi grid pemain; undefined = mulai di garis start biasa. */
  gridSlot?: number;
  bots: BotSkill[];
}

const SUN_OFFSET = new THREE.Vector3(40, 55, 15);

/**
 * Dunia satu balapan: scene, fisika, sirkuit, mobil pemain, bot, efek.
 * Tidak tahu soal aturan mode (skor, lap target, menang/kalah).
 */
export class RaceSession {
  readonly world: RAPIER.World;
  readonly scene: THREE.Scene;
  readonly track: TrackData;
  readonly car: Car;
  readonly bots: Bot[] = [];
  readonly lapTimer: LapTimer;
  readonly fx: VehicleFx;

  private readonly sun: THREE.DirectionalLight;
  private readonly cones: Cone[];
  /** Pemain di indeks 0, lalu bot. */
  private readonly cars: Car[];
  private accumulator = 0;
  private playerSlipstream = false;

  constructor(spec: SessionSpec) {
    const theme = spec.def.theme;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;
    this.scene = createScene(theme);
    this.sun = createSun(theme);
    this.scene.add(this.sun, this.sun.target);

    const built = createTrack(this.world, this.scene, spec.def);
    this.track = built.track;
    this.cones = built.cones;

    const spawn = spec.gridSlot !== undefined ? this.track.gridSlot(spec.gridSlot) : undefined;
    this.car = new Car(this.world, this.scene, this.track, spec.preset, spawn);
    if (theme.night) addHeadlight(this.car);

    const freeSlots = [0, 1, 2, 3].filter((s) => s !== spec.gridSlot);
    spec.bots.forEach((skill, i) => {
      const preset = BOT_PRESETS[i % BOT_PRESETS.length];
      this.bots.push(new Bot(this.world, this.scene, this.track, preset, skill, freeSlots[i]));
    });

    this.cars = [this.car, ...this.bots.map((b) => b.car)];
    this.lapTimer = new LapTimer(this.track);
    this.fx = new VehicleFx(this.scene, !!theme.rain);
  }

  get gripMul(): number { return this.track.def.theme.gripMul; }
  get slipstream(): boolean { return this.playerSlipstream; }

  playerOnGrass(): boolean { return !this.track.isOnRoad(this.car.group.position); }

  /** Lap sah + fraksi lintasan — untuk urutan posisi balapan (rumus sama dengan Bot). */
  playerProgress(): number {
    return this.lapTimer.raceProgress(this.car.group.position);
  }

  playerRank(): number {
    const mine = this.playerProgress();
    return 1 + this.bots.filter((b) => b.totalProgress() > mine).length;
  }

  /**
   * Jalankan fisika dengan langkah tetap, lalu sinkronkan visual dengan interpolasi.
   * @param botsRacing false = bot diam di grid (countdown)
   */
  simulate(dt: number, readInput: () => InputState, botsRacing: boolean): void {
    const slip = this.computeSlipstream();
    this.playerSlipstream = slip[0];
    const playerSurface: Surface = { onGrass: this.playerOnGrass(), gripMul: this.gripMul, slipstream: slip[0] };
    const playerProgress = this.playerProgress();

    this.accumulator += dt;
    while (this.accumulator >= FIXED_DT) {
      this.car.update(FIXED_DT, readInput(), playerSurface);
      this.bots.forEach((bot, i) => {
        const surface: Surface = {
          onGrass: !this.track.isOnRoad(bot.car.group.position),
          gripMul: this.gripMul,
          slipstream: slip[i + 1],
        };
        bot.update(FIXED_DT, surface, botsRacing, playerProgress, this.cars);
      });
      this.world.step();
      this.car.postPhysics();
      for (const bot of this.bots) bot.car.postPhysics();
      this.accumulator -= FIXED_DT;
    }

    const alpha = this.accumulator / FIXED_DT;
    this.car.visualSync(alpha, dt);
    for (const bot of this.bots) bot.car.visualSync(alpha, dt);
    this.syncCones();
  }

  /** Matahari & area bayangan mengikuti mobil pemain. */
  followSun(): void {
    this.sun.position.copy(this.car.group.position).add(SUN_OFFSET);
    this.sun.target.position.copy(this.car.group.position);
  }

  dispose(): void {
    this.world.free();
  }

  /** Drafting: mobil 3–15 m tepat di belakang mobil lain mendapat dorongan. */
  private computeSlipstream(): boolean[] {
    return this.cars.map((a) => {
      const fa = a.forwardDir();
      return this.cars.some((b) => {
        if (b === a) return false;
        const dx = b.group.position.x - a.group.position.x;
        const dz = b.group.position.z - a.group.position.z;
        const ahead = dx * fa.x + dz * fa.z;
        if (ahead < 3 || ahead > 15) return false;
        return Math.abs(dx * -fa.z + dz * fa.x) < 2.4;
      });
    });
  }

  private syncCones(): void {
    for (const c of this.cones) {
      const p = c.body.translation();
      // Jatuh ke void / terlempar terlalu jauh -> kembalikan ke tempatnya
      if (p.y < -2 || Math.abs(p.x) > 350 || Math.abs(p.z) > 350) {
        c.body.setTranslation({ x: c.home.x, y: c.home.y, z: c.home.z }, true);
        c.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        c.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      const q = c.body.rotation();
      c.mesh.position.set(p.x, p.y, p.z);
      c.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    }
  }
}

function createScene(theme: TrackTheme): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.sky);
  scene.fog = new THREE.Fog(theme.sky, theme.fogFar * 0.4, theme.fogFar);
  scene.add(new THREE.HemisphereLight(theme.night ? 0x25324a : 0xcfe8ff, theme.ground, theme.night ? 0.5 : 0.9));
  return scene;
}

function createSun(theme: TrackTheme): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(theme.sunColor, theme.night ? 0.3 : theme.rain ? 1.0 : 1.6);
  sun.castShadow = settings.quality === 'high';
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.5; // cegah shadow acne yang bikin permukaan kelihatan bergetar
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, far: 220 });
  return sun;
}

/** Lampu depan fungsional (sirkuit malam, hanya mobil pemain demi performa). */
function addHeadlight(car: Car): void {
  const head = new THREE.SpotLight(0xfff3d0, 260, 60, 0.52, 0.5, 1.1);
  head.position.set(0, 1.5, 1.0);
  const target = new THREE.Object3D();
  target.position.set(0, 0, 22);
  car.group.add(head, target);
  head.target = target;
}
