import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Car, type Surface } from '../entities/Car';
import { BOT_PRESETS, type CarPreset } from '../entities/carPresets';
import { Bot, BOT_SKILLS, type BotSkill } from '../entities/Bot';
import { createTrack, type Cone } from '../world/trackBuilder';
import type { TrackData } from '../world/TrackData';
import type { TrackDef, TrackTheme } from '../world/tracks';
import { buildEnvironmentScene, buildSky } from '../world/sky';
import { nameplateTexture } from '../world/textures';
import { worldTime } from '../world/worldClock';
import type { NightLights } from '../world/trackside';
import { disposeGeometries, type SceneLook } from './RenderPipeline';
import type { InputState } from '../ui/input';
import { LapTimer } from '../world/LapTimer';
import { VehicleFx } from './systems/VehicleFx';
import { BOT_NAMES, FIXED_DT } from '../core/constants';
import { settings } from '../data/settings';

export interface SessionSpec {
  def: TrackDef;
  preset: CarPreset;
  /** Posisi grid pemain; undefined = mulai di garis start biasa. */
  gridSlot?: number;
  bots: BotSkill[];
}

const SUN_DISTANCE = 90;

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
  private readonly sunOffset: THREE.Vector3;
  private readonly nightLights: NightLights | null;
  private readonly cones: Cone[];
  /** Pemain di indeks 0, lalu bot. */
  private readonly cars: Car[];
  private readonly nameplates: THREE.Sprite[] = [];
  private autopilot: Bot | null = null;
  private accumulator = 0;
  private playerSlipstream = false;

  constructor(spec: SessionSpec) {
    const theme = spec.def.theme;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;
    this.scene = createScene(theme);
    this.sun = createSun(theme);
    this.sunOffset = new THREE.Vector3(...theme.sun.dir).normalize().multiplyScalar(SUN_DISTANCE);
    this.scene.add(this.sun, this.sun.target, buildSky(theme));

    const detailed = settings.quality === 'high';
    const built = createTrack(this.world, this.scene, spec.def, detailed);
    this.track = built.track;
    this.cones = built.cones;
    this.nightLights = built.nightLights;

    const spawn = spec.gridSlot !== undefined ? this.track.gridSlot(spec.gridSlot) : undefined;
    this.car = new Car(this.world, this.scene, this.track, spec.preset, spawn);
    if (theme.night || theme.rain) addHeadlight(this.car);

    const freeSlots = [0, 1, 2, 3].filter((s) => s !== spec.gridSlot);
    spec.bots.forEach((skill, i) => {
      const preset = BOT_PRESETS[i % BOT_PRESETS.length];
      const car = new Car(this.world, this.scene, this.track, preset, this.track.gridSlot(freeSlots[i]));
      this.bots.push(new Bot(car, this.track, skill));
      this.nameplates.push(addNameplate(car, BOT_NAMES[i], preset.color));
    });

    this.cars = [this.car, ...this.bots.map((b) => b.car)];
    if (theme.night || theme.rain) this.cars.forEach((c) => c.visual.setNight(true));
    this.lapTimer = new LapTimer(this.track);
    this.fx = new VehicleFx(this.scene, theme);
  }

  /** Resep pencahayaan sirkuit ini untuk RenderPipeline. */
  get look(): SceneLook {
    const { theme } = this.track.def;
    return { exposure: theme.exposure, ambient: theme.ambient, buildEnvironment: () => buildEnvironmentScene(theme) };
  }

  /** AI mengambil alih mobil pemain (setelah finis, atau demo di menu). */
  engageAutopilot(): void {
    this.autopilot ??= new Bot(this.car, this.track, BOT_SKILLS[1]);
  }

  setNameplatesVisible(on: boolean): void {
    for (const plate of this.nameplates) plate.visible = on;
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
      if (this.autopilot) {
        this.autopilot.update(FIXED_DT, playerSurface, true, this.autopilot.totalProgress(), this.cars);
      } else {
        this.car.update(FIXED_DT, readInput(), playerSurface);
      }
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

  /** Majukan jam dunia (awan, ombak, angin) dan geser matahari + lampu mengikuti titik fokus. */
  updateWorld(dt: number, focus: THREE.Vector3 = this.car.group.position): void {
    worldTime.value += dt;
    this.sun.position.copy(focus).add(this.sunOffset);
    this.sun.target.position.copy(focus);
    this.nightLights?.update(focus);
    this.bots.forEach((bot, i) => {
      const d = bot.car.group.position.distanceTo(focus);
      this.nameplates[i].material.opacity = THREE.MathUtils.smoothstep(d, 4, 9) * (1 - THREE.MathUtils.smoothstep(d, 45, 70));
    });
  }

  dispose(): void {
    disposeGeometries(this.scene);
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
  scene.background = new THREE.Color(theme.sky.horizon); // tertutup kubah langit; cadangan saja
  scene.fog = new THREE.Fog(theme.sky.horizon, ...theme.fog);
  return scene; // cahaya sekitar datang dari environment map langit (lihat RenderPipeline.attach)
}

function createSun(theme: TrackTheme): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
  sun.castShadow = settings.quality === 'high';
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.08;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 240 });
  return sun;
}

/** Pelat nama melayang di atas mobil lawan. */
function addNameplate(car: Car, name: string, color: number): THREE.Sprite {
  const accent = `#${color.toString(16).padStart(6, '0')}`;
  const plate = new THREE.Sprite(new THREE.SpriteMaterial({
    map: nameplateTexture(name, accent), depthWrite: false, toneMapped: false, fog: false,
  }));
  plate.scale.set(1.9, 0.475, 1);
  plate.position.y = 1.25;
  car.group.add(plate);
  return plate;
}

/** Lampu depan fungsional (malam & hujan, hanya mobil pemain demi performa). */
function addHeadlight(car: Car): void {
  const head = new THREE.SpotLight(0xfff3d0, 130, 70, 0.62, 1, 1.05);
  head.position.set(0, 0.55, 1.6);
  const target = new THREE.Object3D();
  target.position.set(0, -0.6, 26);
  car.group.add(head, target);
  head.target = target;
}
