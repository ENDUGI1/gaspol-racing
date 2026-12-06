import RAPIER from '@dimforge/rapier3d-compat';
import { RenderPipeline } from './RenderPipeline';
import { CameraRig } from './CameraRig';
import { PhotoMode } from './PhotoMode';
import { RaceSession } from './RaceSession';
import { createMode } from './modes/createMode';
import type { GameMode, ModeHost } from './modes/GameMode';
import type { RaceRequest, ResultData } from './types';
import { readTelemetry, type Telemetry } from './systems/Telemetry';
import { AudioDirector } from './systems/AudioDirector';
import { ProgressTracker } from './systems/ProgressTracker';
import { QualityGovernor } from './systems/QualityGovernor';
import { Countdown } from './systems/Countdown';
import { DeviceComfort } from './systems/DeviceComfort';
import { StuckHint } from './systems/StuckHint';
import { Hud, type MapDot } from '../ui/hud';
import { Menu } from '../ui/menu';
import { Input } from '../ui/input';
import { ButtonLayoutEditor } from '../ui/ButtonLayoutEditor';
import { GameAudio } from '../services/audio';
import { haptic } from '../services/haptics';
import { fetchTopGhost } from '../services/leaderboard';
import { findCar } from '../entities/carPresets';
import { findTrack, TRACKS, type TrackDef } from '../world/tracks';
import { trackSelfTooClose } from '../world/TrackData';
import { preloadAssets, resolveKitModels } from '../world/models';
import { progress } from '../data/progress';
import { settings } from '../data/settings';
import { onAchievement } from '../data/achievements';
import { trackFromCurrentUrl, type TrackPoints } from '../core/trackLink';
import { CUSTOM_TRACK_HALF_WIDTH, DEV } from '../core/constants';
import { t } from '../core/i18n';

type GameState = 'boot' | 'menu' | 'countdown' | 'racing' | 'finished' | 'paused' | 'photo';

const MAX_FRAME_DT = 0.05;
const HITSTOP_MS = 70;         // jeda sesaat pada benturan keras: memberi "bobot"
const HITSTOP_TIME_SCALE = 0.05;
const HEAVY_CRASH = 0.7;
const FLIP_RESET_S = 2.5;


/**
 * Orkestrator: state machine (menu -> countdown -> balapan -> hasil) dan game loop.
 * Aturan tiap mode ada di kelas GameMode; dunia balapan di RaceSession.
 */
export class Game implements ModeHost {
  readonly hud = new Hud();
  readonly audio = new GameAudio();

  private readonly pipeline: RenderPipeline;
  private readonly cameraRig: CameraRig;
  private readonly photo: PhotoMode;
  private readonly input: Input;
  private readonly menu: Menu;
  private readonly buttonEditor: ButtonLayoutEditor;
  private readonly countdown: Countdown;
  private readonly audioDirector: AudioDirector;
  private readonly tracker = new ProgressTracker();
  private readonly quality: QualityGovernor;
  private readonly device = new DeviceComfort();
  private readonly stuckHint = new StuckHint(this.hud);

  private state: GameState = 'boot';
  private session: RaceSession | null = null;
  private mode: GameMode | null = null;
  private lastFrame = performance.now();
  private clockOffset = 0;
  private timers: number[] = [];
  private hitstopLeft = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.pipeline = new RenderPipeline(canvas);
    this.cameraRig = new CameraRig(this.pipeline.camera);
    this.countdown = new Countdown(this.hud, this.audio);
    this.audioDirector = new AudioDirector(this.audio);
    this.quality = new QualityGovernor(() => {
      this.pipeline.applyQuality();
      this.hud.showToast(t('quality_auto'));
    });
    this.photo = new PhotoMode(canvas, this.pipeline.camera, {
      onSave: () => this.pipeline.saveScreenshot(`gaspol-racing-${Date.now()}.png`),
      onExit: () => this.exitPhoto(),
    });
    this.input = new Input({
      onReset: () => { if (this.state === 'racing') this.session?.car.reset(); },
      onCamera: () => this.cycleCamera(),
      onPause: () => this.togglePause(),
    });
    this.buttonEditor = new ButtonLayoutEditor(this.input);
    this.menu = this.createMenu();

    onAchievement((text) => this.hud.showToast(text));
    this.bindGlobalUi();
    if (DEV) this.exposeDebugHook();
  }

  /** Muat fisika + aset, lalu tunggu pemain mengetuk MULAI. */
  async boot(): Promise<void> {
    const overlay = document.getElementById('overlay')!;
    const button = document.getElementById('overlay-go')!;
    await RAPIER.init();
    await preloadAssets((done, total) => {
      button.textContent = `MEMUAT ASET ${Math.round((done / total) * 100)}%`;
    });
    await resolveKitModels();
    button.textContent = 'MULAI 🏁';
    button.classList.remove('loading');
    overlay.addEventListener('click', () => {
      overlay.classList.add('hidden');
      this.audio.start();
      this.audio.applyVolumes();
      this.state = 'menu';
      this.menu.showMain();
    }, { once: true });
    this.scheduleFrame();
  }

  // ---------- ModeHost ----------

  finish(banner: string, result: ResultData, delayMs: number): void {
    if (this.state !== 'racing') return;
    this.state = 'finished';
    this.input.enabled = false;
    this.hud.showCenterText(banner);
    this.later(delayMs, () => {
      this.hud.showCenterText('');
      this.menu.showResults(result);
    });
  }

  restart(request: RaceRequest, delayMs: number): void {
    this.later(delayMs, () => {
      this.hud.showCenterText('');
      this.start(request);
    });
  }

  // ---------- Siklus sesi ----------

  start(request: RaceRequest): void {
    this.clearTimers();
    this.disposeSession();

    const mode = createMode(this, request);
    const needs = mode.sessionNeeds();
    const session = new RaceSession({
      def: request.customDef ?? findTrack(request.trackId),
      preset: findCar(request.carId),
      gridSlot: needs.gridSlot,
      bots: needs.bots,
    });
    mode.attach(session);
    session.lapTimer.onLapStart = (now) => mode.onLapStart(now);
    session.lapTimer.onLapComplete = (ms) => {
      this.tracker.onLapComplete();
      mode.onLapComplete(ms);
    };
    session.car.setFirstPerson(this.cameraRig.firstPerson);

    this.session = session;
    this.mode = mode;
    this.pipeline.attach(session.scene);
    this.audioDirector.reset();
    this.hud.setTrack(session.track);
    this.cameraRig.snapBehind(session.car);
    if (!request.customDef) this.tracker.markTrackPlayed(request.trackId);

    document.body.classList.add('racing');
    this.menu.hide();
    this.input.enabled = false;
    this.state = 'countdown';
    this.countdown.begin(this.clock());
    this.device.enterRace();
  }

  private quitToMenu(): void {
    this.clearTimers();
    this.disposeSession();
    this.countdown.cancel();
    this.audio.silenceDriving();
    this.hud.showCenterText('');
    document.body.classList.remove('racing');
    this.state = 'menu';
    this.input.enabled = false;
    this.device.leaveRace();
  }

  private disposeSession(): void {
    this.pipeline.detach();
    this.session?.dispose();
    this.session = null;
    this.mode = null;
  }

  private togglePause(): void {
    if (this.state === 'racing') this.pause();
    else if (this.state === 'paused') this.resume();
  }

  private pause(): void {
    if (this.state !== 'racing') return;
    this.state = 'paused';
    this.audio.silenceDriving();
    this.menu.showPause();
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'racing';
    this.menu.hide();
  }

  private enterPhoto(): void {
    if (!this.session) return;
    this.state = 'photo';
    this.audio.silenceDriving();
    this.menu.hide();
    this.photo.enter();
  }

  private exitPhoto(): void {
    this.photo.exit();
    this.state = 'paused';
    this.menu.showPause();
  }

  private cycleCamera(): void {
    const mode = this.cameraRig.cycle();
    this.session?.car.setFirstPerson(this.cameraRig.firstPerson);
    this.hud.showToast(`🎥 ${t('camera')}: ${mode}`);
  }

  // ---------- Game loop ----------

  private scheduleFrame(): void {
    // Mode dev: simulasi tetap jalan walau tab tersembunyi (untuk tes otomatis)
    if (document.hidden && DEV) setTimeout(() => this.frame(performance.now()), 1000 / 60);
    else requestAnimationFrame((now) => this.frame(now));
  }

  /** Jam game = jam browser + waktu yang di-fast-forward (hanya bergeser di mode dev). */
  private clock(): number {
    return performance.now() + this.clockOffset;
  }

  private frame(rafNow: number): void {
    this.scheduleFrame();
    this.tick(rafNow + this.clockOffset, true);
  }

  private tick(now: number, render: boolean): void {
    const dt = Math.max(0, Math.min((now - this.lastFrame) / 1000, MAX_FRAME_DT));
    this.lastFrame = now;

    const session = this.session;
    const mode = this.mode;
    if (session && this.state === 'photo') {
      this.photo.aim(session.car.group.position);
    } else if (session && mode && this.isSimulating()) {
      this.step(session, mode, dt, now);
    }
    if (render) this.pipeline.render();
  }

  /**
   * DEV: majukan simulasi `seconds` detik dengan langkah 60 FPS tetap,
   * tak bergantung kecepatan browser (tab ter-throttle tetap bisa dites).
   */
  private fastForward(seconds: number): void {
    const stepMs = 1000 / 60;
    const steps = Math.round(seconds * 60);
    // Mulai dari waktu terbaru: frame terakhir bisa tertinggal jauh kalau tab ter-throttle
    this.lastFrame = Math.max(this.lastFrame, this.clock());
    for (let i = 0; i < steps; i++) this.tick(this.lastFrame + stepMs, false);
    this.clockOffset = this.lastFrame - performance.now();
  }

  private isSimulating(): boolean {
    return this.state === 'countdown' || this.state === 'racing' || this.state === 'finished';
  }

  private step(session: RaceSession, mode: GameMode, dt: number, now: number): void {
    if (this.state === 'countdown' && this.countdown.update(now)) {
      this.state = 'racing';
      this.input.enabled = true;
      mode.onGo(now);
    }

    // Hitstop: hanya simulasi yang melambat; kamera, HUD & efek tetap pakai waktu nyata
    const simDt = this.hitstopLeft > 0 ? dt * HITSTOP_TIME_SCALE : dt;
    this.hitstopLeft = Math.max(0, this.hitstopLeft - dt);
    session.simulate(simDt, () => this.input.get(), this.state !== 'countdown');
    const tm = readTelemetry(session, this.input.get(), dt, now);
    const racing = this.state === 'racing';

    if (racing) this.updateRace(session, mode, tm);
    this.updateFeedback(session, tm, racing);
    this.updateHud(session, mode, tm);
    this.cameraRig.update(dt, session.car, tm.speedKmh, {
      lookBack: tm.input.lookBack,
      finished: this.state === 'finished',
    });
    session.followSun();
  }

  private updateRace(session: RaceSession, mode: GameMode, tm: Telemetry): void {
    const car = session.car;
    if (car.flippedTime > FLIP_RESET_S) {
      car.reset();
      this.hud.showToast('🔄');
    }
    session.lapTimer.update(car.group.position, tm.now, tm.speedKmh / 3.6, tm.dt);
    this.tracker.update(car, tm);
    this.stuckHint.update(tm);
    mode.update(tm);
    this.quality.update(tm.dt);
  }

  /** Suara, partikel, guncangan, getar HP. */
  private updateFeedback(session: RaceSession, tm: Telemetry, racing: boolean): void {
    const car = session.car;
    this.audioDirector.update(session, tm, racing);
    session.fx.update(tm.dt, car, tm, this.pipeline.camera.position);

    this.playFeedback(car, tm);
  }

  /**
   * Tabel feedback per event — makin kuat event-nya, makin banyak lapisan:
   * tabrakan = suara + trauma kamera + getar (+ hitstop & penyok kalau keras);
   * boost = FOV punch + whoosh + getar ringan.
   */
  private playFeedback(car: RaceSession['car'], tm: Telemetry): void {
    if (tm.crash > 0) {
      this.audio.crash(tm.crash);
      this.cameraRig.addTrauma(0.15 + tm.crash * 0.55);
      haptic(120 + tm.crash * 160, tm.crash, tm.crash * 0.5);
      if (tm.crash > 0.35) car.applyDamage(tm.crash);
      if (tm.crash > HEAVY_CRASH && !settings.reduceFx) this.hitstopLeft = HITSTOP_MS / 1000;
    }
    if (tm.miniTurbo) {
      this.hud.showBoost();
      this.audio.whoosh();
      this.cameraRig.punchFov(6);
      this.cameraRig.addTrauma(0.12);
      haptic(120, 0.3, 0.5);
    }
    if (tm.nitroStarted) {
      this.cameraRig.punchFov(4);
      haptic(90, 0.2, 0.4);
    }
  }

  private updateHud(session: RaceSession, mode: GameMode, tm: Telemetry): void {
    const car = session.car;
    const dots: MapDot[] = [{ pos: car.group.position, color: '#ff5f4d' }, ...mode.extraMapDots()];
    this.hud.update(
      tm.speedKmh, tm.gear, session.lapTimer, mode.hudLaps,
      mode.hudStatus(tm.now), car.nitroCharge, car.nitroActive, dots
    );
  }

  // ---------- Wiring UI ----------

  private createMenu(): Menu {
    const menu = new Menu({
      onStart: (trackId, carId, mode, opts) => this.start({ trackId, carId, mode, opts }),
      onPlayCustom: (points) => this.playCustomTrack(points),
      onStartGhost: (trackId) => this.raceWorldRecordGhost(trackId),
      onPhoto: () => this.enterPhoto(),
      onEditButtons: () => {
        menu.hide();
        this.buttonEditor.start(() => menu.showSettings());
      },
      onResume: () => this.resume(),
      onQuit: () => this.quitToMenu(),
      onSettingsChanged: () => {
        this.audio.applyVolumes();
        this.pipeline.applyQuality();
        this.input.applyControlScheme();
      },
    });
    menu.linkedTrack = trackFromCurrentUrl();
    return menu;
  }

  private playCustomTrack(points: TrackPoints): void {
    if (trackSelfTooClose(points, CUSTOM_TRACK_HALF_WIDTH)) {
      this.hud.showToast(t('ed_too_close'));
      return;
    }
    const customDef: TrackDef = {
      id: 'custom', name: t('custom_track'), halfWidth: CUSTOM_TRACK_HALF_WIDTH,
      points, theme: TRACKS[0].theme,
    };
    this.start({ trackId: 'custom', carId: progress.car, mode: 'trial', customDef });
  }

  private raceWorldRecordGhost(trackId: string): void {
    this.hud.showToast(t('ghost_loading'));
    fetchTopGhost(trackId)
      .then((entry) => {
        if (entry?.ghost) {
          this.start({ trackId, carId: progress.car, mode: 'trial', ghost: { data: entry.ghost, name: entry.name } });
        } else {
          this.hud.showToast(t('ghost_none'));
        }
      })
      .catch(() => this.hud.showToast(t('lb_offline')));
  }

  private bindGlobalUi(): void {
    document.getElementById('btn-mute')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).innerHTML = this.audio.toggleMute() ? '&#128263;' : '&#128266;';
    });
    // Pause otomatis saat tab disembunyikan (kecuali mode dev)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'racing' && !DEV) this.pause();
    });
  }

  /** setTimeout yang ikut dibatalkan saat sesi berganti / keluar ke menu. */
  private later(delayMs: number, fn: () => void): void {
    this.timers.push(window.setTimeout(fn, delayMs));
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  private exposeDebugHook(): void {
    const game = this;
    (window as unknown as Record<string, unknown>).__game = {
      get session() { return game.session; },
      get mode() { return game.mode; },
      get state() { return game.state; },
      start: (request: RaceRequest) => game.start(request),
      quitToMenu: () => game.quitToMenu(),
      pause: () => game.pause(),
      fastForward: (seconds: number) => game.fastForward(seconds),
      /** Instance mentah untuk inspeksi state privat saat debugging. */
      instance: game,
      input: game.input,
      audio: game.audio,
    };
  }
}
