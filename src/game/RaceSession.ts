import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Car, type Surface } from '../entities/Car';
import { BOT_PRESETS, PATROL_PRESET, type CarPreset } from '../entities/carPresets';
import { Bot, BOT_SKILLS, type BotSkill } from '../entities/Bot';
import { Patrol, type PursuitOrders } from '../entities/Patrol';
import { createTrack, type Cone } from '../world/trackBuilder';
import type { TrackData } from '../world/TrackData';
import type { TrackDef, TrackTheme } from '../world/tracks';
import { Atmosphere } from '../world/atmosphere';
import { Confetti } from '../world/confetti';
import { rainyTheme, Weather, type WeatherPlan } from '../world/weather';
import { buildEnvironmentScene } from '../world/sky';
import { nameplateTexture } from '../world/textures';
import { roadWetness, worldTime } from '../world/worldClock';
import type { NightLights } from '../world/trackside';
import { disposeGeometries, type SceneLook } from './RenderPipeline';
import type { InputState } from '../ui/controls/Input';
import { LapTimer } from '../world/LapTimer';
import { VehicleFx } from './systems/VehicleFx';
import { Formation, runUpFor } from './systems/Formation';
import { countdownSeconds } from './systems/Countdown';
import { BOT_NAMES, FIXED_DT } from '../core/constants';
import { settings } from '../data/settings';

export interface SessionSpec {
  def: TrackDef;
  preset: CarPreset;
  /** Posisi grid pemain; undefined = mulai di garis start biasa. */
  gridSlot?: number;
  bots: BotSkill[];
  /** Mulai sebagai barisan yang sudah melaju; mobil pemain dipandu sampai balapan dimulai. */
  rollingStart?: boolean;
  /** Diabaikan di sirkuit yang memang selalu hujan. */
  weather?: WeatherPlan;
}

/** Jalur khas tiap patroli (m) supaya regu mengepung, bukan berbaris. */
const PATROL_FLANKS = [0, 2.6, -2.6];
const HEADLIGHT_POWER = 130;
/** Diredupkan saat disorot kamera TV: pantulannya di aspal basah menyilaukan lensa. */
const HEADLIGHT_POWER_ON_TV = 14;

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
  readonly patrols: Patrol[] = [];
  /** Perintah untuk semua patroli; diubah mode seiring naiknya level siaga. */
  pursuit: PursuitOrders = { topSpeed: 34, grip: 15, ram: 4, restraint: 3 };
  readonly lapTimer: LapTimer;
  readonly fx: VehicleFx;

  readonly weather: Weather;

  private readonly atmosphere: Atmosphere;
  private readonly dryTheme: TrackTheme;
  private readonly wetTheme: TrackTheme;
  private readonly headlight: THREE.SpotLight | null;
  private confetti: Confetti | null = null;
  private lampsOn = false;
  private readonly nightLights: NightLights | null;
  private readonly cones: Cone[];
  /** Pemain di indeks 0, lalu bot, lalu patroli. */
  private readonly cars: Car[];
  private readonly nameplates: THREE.Sprite[] = [];
  private autopilot: Bot | null = null;
  /** Ada hanya selama iring-iringan start bergulir. */
  private formation: Formation | null = null;
  private playerParked = false;
  private accumulator = 0;
  private playerSlipstream = false;

  constructor(spec: SessionSpec) {
    const theme = spec.def.theme;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = FIXED_DT;
    this.dryTheme = theme;
    this.wetTheme = rainyTheme(theme);
    this.weather = new Weather(theme.rain ? 'rain' : spec.weather ?? 'dry');
    const detailed = settings.quality === 'high';
    this.scene = new THREE.Scene(); // cahaya sekitar datang dari environment map langit (RenderPipeline.attach)
    this.atmosphere = new Atmosphere(this.scene, theme, this.wetTheme, detailed);
    const built = createTrack(this.world, this.scene, spec.def, detailed);
    this.track = built.track;
    this.cones = built.cones;
    this.nightLights = built.nightLights;

    const runUp = spec.rollingStart ? runUpFor(this.track) : 0;
    const spawn = spec.gridSlot !== undefined ? this.track.gridSlot(spec.gridSlot, runUp) : undefined;
    this.car = new Car(this.world, this.scene, this.track, spec.preset, spawn);
    // Lampu dipasang sejak awal walau belum menyala: menambah lampu di tengah balapan memaksa kompilasi ulang shader
    this.headlight = theme.night || this.weather.canRain ? addHeadlight(this.car) : null;

    const freeSlots = [0, 1, 2, 3].filter((s) => s !== spec.gridSlot);
    spec.bots.forEach((skill, i) => {
      const preset = BOT_PRESETS[i % BOT_PRESETS.length];
      const car = new Car(this.world, this.scene, this.track, preset, this.track.gridSlot(freeSlots[i], runUp));
      this.bots.push(new Bot(car, this.track, skill));
      this.nameplates.push(addNameplate(car, BOT_NAMES[i], preset.color));
    });

    this.cars = [this.car, ...this.bots.map((b) => b.car)];
    if (spec.rollingStart) this.formation = this.lineUp(spec.gridSlot ?? 0, freeSlots, runUp / countdownSeconds(true));
    this.lapTimer = new LapTimer(this.track);
    this.fx = new VehicleFx(this.scene, this.track, this.weather);
    this.applyWeather();
  }

  /** Semua mobil langsung melaju dalam barisan; mobil pemain dipandu pengemudi sementara. */
  private lineUp(playerSlot: number, botSlots: number[], speed: number): Formation {
    for (const car of this.cars) car.launch(speed);
    const escort = new Bot(this.car, this.track, BOT_SKILLS[1]);
    return new Formation(this.track, [escort, ...this.bots].map((pilot, i) => {
      const slot = i === 0 ? playerSlot : botSlots[i - 1];
      return { pilot, slot, lane: this.track.gridLane(slot) };
    }), speed);
  }

  /** Boleh mulai? Di start bergulir: setelah barisan sampai di dekat garis. */
  get readyToStart(): boolean { return this.formation?.ready ?? true; }

  /** Resep pencahayaan sirkuit ini untuk RenderPipeline. */
  get look(): SceneLook {
    const theme = this.weather.plan === 'rain' ? this.wetTheme : this.dryTheme;
    return { exposure: theme.exposure, ambient: theme.ambient, buildEnvironment: () => buildEnvironmentScene(theme) };
  }

  /** AI mengambil alih mobil pemain (setelah finis, atau demo di menu). */
  engageAutopilot(): void {
    this.autopilot ??= new Bot(this.car, this.track, BOT_SKILLS[1]);
    this.applyWeather();
  }

  /** Siapkan patroli cadangan. Panggil sebelum balapan mulai supaya shader-nya ikut terkompilasi. */
  addPatrols(count: number): void {
    for (let i = 0; i < count; i++) {
      const car = new Car(this.world, this.scene, this.track, PATROL_PRESET);
      car.visual.setNight(this.lampsOn);
      this.patrols.push(new Patrol(car, this.track, PATROL_FLANKS[i % PATROL_FLANKS.length], this.dryTheme.night === true));
      this.cars.push(car);
    }
  }

  /** Semua mobil sesi ini, pemain di indeks 0, termasuk patroli cadangan yang belum terlihat. */
  get allCars(): readonly Car[] { return this.cars; }

  /** Mobil lain yang sedang ada di lintasan. */
  get rivals(): Car[] {
    return [...this.bots, ...this.patrols.filter((p) => p.onRoad)].map((r) => r.car);
  }

  /** Kembalikan mobil pemain ke lintasan, tidak di atas mobil lain. */
  recoverPlayer(): void { this.car.reset(this.cars); }

  /** Mobil pemain direm sampai diam dan kemudinya dilepas (tertangkap patroli). */
  parkPlayer(): void { this.playerParked = true; }

  setNameplatesVisible(on: boolean): void {
    for (const plate of this.nameplates) plate.visible = on;
  }

  /** Pesta konfeti di sekitar mobil pemain. */
  celebrate(seconds: number): void {
    this.confetti ??= new Confetti(this.scene);
    this.confetti.play(seconds);
  }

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
   * @param botsRacing false = belum mulai (countdown): lawan diam di tempat atau beriringan
   */
  simulate(dt: number, readInput: () => InputState, botsRacing: boolean): void {
    if (botsRacing) this.formation = null;
    const slip = this.computeSlipstream();
    this.playerSlipstream = slip[0];
    const playerSurface: Surface = { onGrass: this.playerOnGrass(), gripMul: this.track.grip, slipstream: slip[0] };
    const playerProgress = this.playerProgress();

    this.accumulator += dt;
    while (this.accumulator >= FIXED_DT) {
      if (this.formation) {
        this.formation.drive(FIXED_DT, () => ({ onGrass: false, gripMul: this.track.grip }));
        this.stepPhysics();
        continue;
      }
      if (this.playerParked) {
        this.car.update(FIXED_DT, PARKED, playerSurface);
      } else if (this.autopilot) {
        this.autopilot.update(FIXED_DT, playerSurface, true, this.autopilot.totalProgress(), this.cars);
      } else {
        this.car.update(FIXED_DT, readInput(), playerSurface);
      }
      this.bots.forEach((bot, i) => {
        const surface: Surface = {
          onGrass: !this.track.isOnRoad(bot.car.group.position),
          gripMul: this.track.grip,
          slipstream: slip[i + 1],
        };
        bot.update(FIXED_DT, surface, botsRacing, playerProgress, this.cars);
      });
      for (const patrol of this.patrols) {
        if (!patrol.onRoad) continue;
        const surface = { onGrass: !this.track.isOnRoad(patrol.car.group.position), gripMul: this.track.grip };
        patrol.update(FIXED_DT, surface, this.car, this.pursuit, botsRacing);
      }
      this.stepPhysics();
    }

    const alpha = this.accumulator / FIXED_DT;
    this.car.visualSync(alpha, dt);
    for (const bot of this.bots) bot.car.visualSync(alpha, dt);
    for (const patrol of this.patrols) patrol.sync(alpha, dt);
    this.syncCones();
  }

  private stepPhysics(): void {
    this.world.step();
    this.car.postPhysics();
    for (const patrol of this.patrols) if (patrol.onRoad) patrol.car.postPhysics();
    for (const bot of this.bots) bot.car.postPhysics();
    this.accumulator -= FIXED_DT;
  }

  /** Majukan jam dunia (awan, ombak, angin) dan geser matahari + lampu mengikuti titik fokus. */
  updateWorld(dt: number, focus: THREE.Vector3 = this.car.group.position): void {
    worldTime.value += dt;
    this.weather.update(dt);
    if (this.weather.plan === 'dynamic') this.applyWeather();
    this.atmosphere.follow(focus);
    this.confetti?.update(dt, focus);
    this.nightLights?.update(focus);
    this.bots.forEach((bot, i) => {
      const d = bot.car.group.position.distanceTo(focus);
      this.nameplates[i].material.opacity = THREE.MathUtils.smoothstep(d, 4, 9) * (1 - THREE.MathUtils.smoothstep(d, 45, 70));
    });
  }

  /** Terapkan cuaca saat ini ke langit, aspal, cengkeraman, dan lampu mobil. */
  private applyWeather(): void {
    const { rainfall, wetness } = this.weather;
    const night = this.dryTheme.night === true;
    this.atmosphere.setOvercast(rainfall);
    roadWetness.value = wetness;
    this.track.grip = THREE.MathUtils.lerp(this.dryTheme.gripMul, this.wetTheme.gripMul, wetness);
    const headlightPower = this.autopilot ? HEADLIGHT_POWER_ON_TV : HEADLIGHT_POWER;
    if (this.headlight) this.headlight.intensity = headlightPower * (night ? 1 : rainfall);
    const lampsOn = night || rainfall > 0.3;
    if (lampsOn !== this.lampsOn) this.cars.forEach((c) => c.visual.setNight(lampsOn));
    this.lampsOn = lampsOn;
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
        if (b === a || !b.group.visible) return false;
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

const PARKED: InputState = { steer: 0, throttle: 0, brake: 0, handbrake: true, nitro: false, lookBack: false };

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
function addHeadlight(car: Car): THREE.SpotLight {
  const head = new THREE.SpotLight(0xfff3d0, HEADLIGHT_POWER, 70, 0.62, 1, 1.05);
  head.position.set(0, 0.55, 1.6);
  const target = new THREE.Object3D();
  target.position.set(0, -0.6, 26);
  car.group.add(head, target);
  head.target = target;
  return head;
}
