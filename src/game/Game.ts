import RAPIER from '@dimforge/rapier3d-compat';
import { loadFonts } from '../core/fonts';
import { hydrateIcons, icon } from '../ui/icons';
import { CAR_TUNING } from '../entities/carTuning';
import { RenderPipeline } from './RenderPipeline';
import { CameraRig } from './CameraRig';
import { PhotoMode } from './PhotoMode';
import { TvDirector } from './TvDirector';
import { Showroom } from './Showroom';
import { Podium } from './Podium';
import { MirrorView } from './MirrorView';
import type { MenuStage } from './studio';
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
import { SectorTimer } from './systems/SectorTimer';
import { Hud, type MapDot } from '../ui/hud';
import { Menu, type MenuBackdrop } from '../ui/menu';
import { ButtonLayoutEditor } from '../ui/controls/ButtonLayoutEditor';
import { usingTouch } from '../ui/controls/device';
import { Input, type InputState } from '../ui/controls/Input';
import { GameAudio } from '../services/audio';
import { haptic } from '../services/haptics';
import { fetchTopGhost } from '../services/leaderboard';
import { BOT_PRESETS, CARS } from '../entities/carPresets';
import { BOT_SKILLS } from '../entities/Bot';
import { equippedCar } from '../data/garage';
import { findTrack, TRACKS, type TrackDef } from '../world/tracks';
import { trackSelfTooClose } from '../world/TrackData';
import { progress, saveProgress, trackProgress } from '../data/progress';
import { nextRound, playerGridSlot, ROUND_LAPS, seasonTable } from '../data/championship';
import { settings } from '../data/settings';
import { Recording } from './replay/Recording';
import { Highlights, type Ending } from './replay/Highlights';
import { Replay } from './replay/Replay';
import { ReplayScreen } from '../ui/ReplayScreen';
import { VideoCapture, videoCaptureAvailable } from '../services/videoCapture';
import { downloadBlob } from '../core/download';
import { onAchievement } from '../data/achievements';
import { trackFromCurrentUrl, type TrackPoints } from '../core/trackLink';
import { CUSTOM_TRACK_HALF_WIDTH, DEV } from '../core/constants';
import { formatDecimal } from '../core/format';
import { localizeMarkup, t } from '../core/i18n';

type GameState = 'boot' | 'menu' | 'countdown' | 'racing' | 'finished' | 'paused' | 'photo' | 'replay';

const MAX_FRAME_DT = 0.05;
const HITSTOP_MS = 70;         // jeda sesaat pada benturan keras: memberi "bobot"
const HITSTOP_TIME_SCALE = 0.05;
const HEAVY_CRASH = 0.7;
const SLOW_MOTION_SCALE = 0.28;
const FLIP_RESET_S = 2.5;
const RECORD_PAST_FINISH_S = 1.6;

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
  private readonly replayScreen: ReplayScreen;
  private readonly tv: TvDirector;
  private readonly showroom: Showroom;
  private readonly mirror: MirrorView;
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
  private sectors: SectorTimer | null = null;
  private recording: Recording | null = null;
  private highlights: Highlights | null = null;
  private replay: Replay | null = null;
  private video: VideoCapture | null = null;
  private result: ResultData | null = null;
  private recordLeft = 0;
  private lastFrame = performance.now();
  /** Lama frame sebenarnya; simulasinya sendiri dibatasi MAX_FRAME_DT. */
  private frameSeconds = 0;
  private clockOffset = 0;
  private timers: number[] = [];
  private hitstopLeft = 0;
  private slowMotionLeft = 0;
  private blur = 0;
  /** Latar menu: balapan demo di sirkuit acak, ruang pamer garasi, atau podium juara. */
  private backdrop: MenuBackdrop | null = null;
  /** Panggung di balik menu kalau latarnya bukan balapan. */
  private stage: MenuStage | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.pipeline = new RenderPipeline(canvas);
    this.cameraRig = new CameraRig(this.pipeline.camera);
    this.tv = new TvDirector(this.pipeline.camera);
    this.showroom = new Showroom(canvas, this.pipeline.camera);
    this.mirror = new MirrorView(this.pipeline.renderer);
    this.countdown = new Countdown(this.hud, this.audio);
    this.audioDirector = new AudioDirector(this.audio);
    this.quality = new QualityGovernor({
      setRenderScale: (scale) => this.pipeline.setRenderScale(scale),
      onDowngrade: () => {
        this.pipeline.applyQuality();
        this.fitMirror();
        this.hud.showToast(t('quality_auto'));
      },
    });
    this.photo = new PhotoMode(canvas, this.pipeline.camera, {
      onSave: () => this.pipeline.saveScreenshot(`gaspol-racing-${Date.now()}.png`),
      onExit: () => this.exitPhoto(),
    });
    this.replayScreen = new ReplayScreen({
      onNext: () => this.replay?.next(),
      onSave: () => this.recordVideo(),
      onExit: () => this.exitReplay(),
    });
    this.input = new Input({
      onReset: () => { if (this.state === 'racing') this.session?.recoverPlayer(); },
      onCamera: () => this.cycleCamera(),
      onPause: () => this.togglePause(),
      onFullscreen: () => void this.device.toggleFullscreen(),
    });
    this.buttonEditor = new ButtonLayoutEditor(this.input);
    this.menu = this.createMenu();

    onAchievement((text, icon) => this.hud.showToast(text, icon));
    this.bindGlobalUi();
    if (DEV) this.exposeDebugHook();
  }

  /** Muat fisika + aset, lalu tunggu pemain mengetuk MULAI. */
  async boot(): Promise<void> {
    const overlay = document.getElementById('overlay')!;
    const button = document.getElementById('overlay-go')!;
    await Promise.all([RAPIER.init(), loadFonts()]);
    hydrateIcons();
    localizeMarkup(usingTouch());
    button.textContent = t('setup_go');
    button.classList.remove('loading');
    overlay.addEventListener('click', () => {
      this.audio.start();
      this.audio.applyVolumes();
      overlay.classList.add('hidden');
      this.state = 'menu';
      this.device.immerse();
      this.input.prepareSensor();
      this.menu.showMain();
      if (usingTouch() && !settings.controlsChosen) this.menu.showControls('first');
    }, { once: true });
    this.scheduleFrame();
  }

  // ---------- ModeHost ----------

  finish(banner: string, result: ResultData, delayMs: number): void {
    if (this.state !== 'racing') return;
    this.state = 'finished';
    this.result = result;
    this.recordLeft = RECORD_PAST_FINISH_S;
    if (this.recording && !this.recording.full) this.highlights?.finish(this.recording.time, endingOf(result));
    this.input.enabled = false;
    this.hud.showCenterText(banner);
    const arrested = result.ticket !== undefined && !result.ticket.escaped;
    if (!arrested) this.session?.engageAutopilot();
    this.session?.car.setFirstPerson(false);
    this.session?.setNameplatesVisible(false);
    this.tv.reset(arrested);
    if (result.playerWon) {
      this.session?.celebrate(Infinity);
      this.audio.fanfare();
    }
    document.body.classList.add('broadcast');
    this.later(delayMs, () => {
      this.hud.showCenterText('');
      this.menu.showResults(result, this.replayable);
    });
  }

  slowMotion(seconds: number): void {
    if (!settings.reduceFx) this.slowMotionLeft = seconds;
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
    this.leaveBackdrop();
    this.disposeSession();

    const mode = createMode(this, request);
    const needs = mode.sessionNeeds();
    const session = new RaceSession({
      def: request.customDef ?? findTrack(request.trackId),
      preset: equippedCar(request.carId),
      gridSlot: needs.gridSlot,
      bots: needs.bots,
      rollingStart: needs.rollingStart,
      weather: request.opts?.weather,
    });
    mode.attach(session);
    // Sirkuit buatan berganti-ganti bentuk, jadi rekor sektornya tidak disimpan
    const sectorRecords = request.customDef ? [] : (trackProgress(request.trackId).bestSectors ??= []);
    const sectors = new SectorTimer(sectorRecords, saveProgress);
    session.lapTimer.onLapStart = (now) => {
      sectors.onLapStart();
      mode.onLapStart(now);
    };
    session.lapTimer.onLapComplete = (ms) => {
      this.tracker.onLapComplete();
      sectors.onLapComplete(ms);
      mode.onLapComplete(ms);
    };
    this.session = session;
    this.mode = mode;
    this.recording = new Recording(session.allCars);
    this.highlights = new Highlights(session);
    this.result = null;
    this.sectors = sectors;
    this.fitCockpit();
    this.fitMirror();
    this.pipeline.attach(session.scene, session.look);
    this.audioDirector.reset();
    this.hud.setTrack(session.track);
    this.pipeline.frameBesidePanel({ width: 0, height: 0 });
    this.cameraRig.snapBehind(session.car);
    if (!request.customDef) this.tracker.markTrackPlayed(request.trackId);

    document.body.classList.remove('broadcast');
    document.body.classList.add('racing');
    document.body.classList.toggle('chase', request.mode === 'chase');
    this.menu.hide();
    this.input.enabled = false;
    this.state = 'countdown';
    this.countdown.begin(this.clock(), needs.rollingStart);
    if (needs.rollingStart) this.hud.showToast(t('rolling_hint'), 'flag');
    this.device.enterRace();
    void this.input.checkSensor().then((sensor) => { if (sensor === 'missing') this.hud.showToast(t('tilt_missing'), 'alert'); });
  }

  private quitToMenu(): void {
    this.clearTimers();
    this.disposeSession();
    this.countdown.cancel();
    this.audio.silenceDriving();
    this.hud.showCenterText('');
    document.body.classList.remove('racing', 'broadcast');
    this.state = 'menu';
    this.input.enabled = false;
    this.device.leaveRace();
  }

  private disposeSession(): void {
    this.closeReplay();
    this.recording = null;
    this.highlights = null;
    this.pipeline.detach();
    this.session?.dispose();
    this.session = null;
    this.mode = null;
    this.sectors = null;
  }

  // ---------- Latar menu ----------

  private showBackdrop(kind: MenuBackdrop): void {
    if (this.state !== 'menu' || this.backdrop === kind) return;
    this.leaveBackdrop();
    this.backdrop = kind;
    this.stage = this.buildStage(kind);
    if (this.stage) {
      this.pipeline.attach(this.stage.scene, this.stage.look);
      return;
    }
    this.session ??= createDemoRace();
    this.pipeline.attach(this.session.scene, this.session.look);
    this.tv.reset();
  }

  private buildStage(kind: MenuBackdrop): MenuStage | null {
    if (kind === 'garage') {
      this.showroom.show(equippedCar(progress.car));
      return this.showroom;
    }
    if (kind === 'podium' && progress.season) {
      return new Podium(this.pipeline.camera, seasonTable(progress.season).map((row) => ({
        name: row.name,
        preset: row.you ? equippedCar(progress.car) : BOT_PRESETS[Number(row.id.slice(3))],
      })));
    }
    return null;
  }

  private leaveBackdrop(): void {
    this.stage?.leave();
    this.stage = null;
    this.backdrop = null;
  }

  private updateBackdrop(dt: number): void {
    if (this.stage) {
      this.stage.update(dt, this.menu.dock);
      this.pipeline.frameBesidePanel(this.menu.dock);
      return;
    }
    const session = this.session;
    if (!session) return;
    session.simulate(dt, IDLE_INPUT, true);
    this.updateBroadcast(dt, session);
    session.fx.update(dt, session.car, { drifting: false, onGrass: false, speedKmh: session.car.speedKmh() },
      session.rivals, this.pipeline.camera.position);
  }

  /** Kamera siaran TV: dipakai demo di menu dan setelah finis. */
  private updateBroadcast(dt: number, session: RaceSession): void {
    this.tv.update(dt, session.car, session.track);
    this.pipeline.frameBesidePanel(this.menu.dock);
    session.updateWorld(dt);
    this.pipeline.setSpeedBlur(0);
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
    this.device.immerse();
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

  // ---------- Tayangan ulang ----------

  private get replayable(): boolean { return (this.highlights?.best().length ?? 0) > 0; }

  private enterReplay(): void {
    const { session, recording, highlights } = this;
    if (this.state !== 'finished' || !session || !recording || !highlights) return;
    this.state = 'replay';
    this.menu.hide();
    this.audio.silenceDriving();
    session.celebrate(0);
    const moments = highlights.best();
    this.replayScreen.show(moments.length, videoCaptureAvailable());
    this.replay = new Replay(session, recording, moments, this.pipeline.camera, (moment, i) => this.replayScreen.clip(moment, i));
  }

  private updateReplay(replay: Replay, dt: number): void {
    const hero = replay.update(dt);
    if (!hero) {
      this.exitReplay();
      return;
    }
    this.pipeline.frameBesidePanel(this.menu.dock);
    this.pipeline.setSpeedBlur(0);
    // Gerak lambat terdengar juga: nada mesin ikut turun
    const pitch = (hero.car.preset.pitch ?? 1) * (0.55 + 0.45 * replay.rate);
    this.audio.updateEngine(hero.rpm, 0.7, hero.nitro, pitch);
    this.audio.setScreech(hero.drifting && hero.airTime === 0 ? 0.6 * replay.rate : 0);
  }

  /** Putar dari awal sambil merekam layar; disimpan begitu klip terakhir selesai. */
  private recordVideo(): void {
    if (!this.replay || this.video) return;
    try {
      this.video = new VideoCapture(this.pipeline.canvas, this.audio.stream());
    } catch {
      this.hud.showToast(t('replay_failed'), 'alert');
      return;
    }
    this.replayScreen.setSaving(true);
    this.replay.restart();
  }

  private async saveVideo(video: VideoCapture): Promise<void> {
    const { blob, extension } = await video.finish();
    if (blob.size === 0) {
      this.hud.showToast(t('replay_failed'), 'alert');
      return;
    }
    downloadBlob(blob, `gaspol-racing-${Date.now()}.${extension}`);
    this.hud.showToast(t('replay_saved'), 'check');
  }

  private exitReplay(): void {
    if (this.state !== 'replay' || !this.result) return;
    const finished = this.replay?.done === true;
    const video = this.video;
    this.video = null;
    if (video && finished) void this.saveVideo(video);
    else video?.cancel();
    this.closeReplay();
    this.state = 'finished';
    this.tv.reset(this.result.ticket !== undefined && !this.result.ticket.escaped);
    if (this.result.playerWon) this.session?.celebrate(Infinity);
    this.menu.showResults(this.result, true);
  }

  private closeReplay(): void {
    if (!this.replay) return;
    this.replay.leave();
    this.replay = null;
    this.video?.cancel();
    this.video = null;
    this.replayScreen.hide();
    this.audio.silenceDriving();
  }

  private cycleCamera(): void {
    const mode = this.cameraRig.cycle();
    this.fitCockpit();
    this.hud.showToast(t(`cam_${mode}`), 'camera');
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
    this.frameSeconds = Math.max(0, now - this.lastFrame) / 1000;
    const dt = Math.min(this.frameSeconds, MAX_FRAME_DT);
    this.lastFrame = now;

    const session = this.session;
    const mode = this.mode;
    if (session && this.state === 'photo') {
      this.photo.aim(session.car.group.position);
    } else if (this.replay && this.state === 'replay') {
      this.updateReplay(this.replay, dt);
    } else if (session && mode && this.isSimulating()) {
      this.step(session, mode, dt, now);
    } else if (this.state === 'menu') {
      this.updateBackdrop(dt);
    }
    if (!render) return;
    if (session && this.mirrorInView()) this.mirror.render(session);
    this.pipeline.render();
  }

  /** Spion hanya digambar saat terlihat, dan hanya di kualitas tinggi (menggambar dunia dua kali itu mahal). */
  private mirrorInView(): boolean {
    return this.pipeline.highQuality && this.cameraRig.firstPerson && (this.state === 'countdown' || this.state === 'racing');
  }

  /** Interior mobil & tata letak HUD mengikuti kamera yang dipilih. */
  private fitCockpit(): void {
    this.session?.car.setFirstPerson(this.cameraRig.firstPerson);
    document.body.classList.toggle('cockpit', this.cameraRig.firstPerson);
  }

  private fitMirror(): void {
    this.session?.car.visual.setMirror(this.pipeline.highQuality ? this.mirror.texture : null);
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
    if (this.state === 'countdown' && this.countdown.update(now, session.readyToStart)) {
      this.state = 'racing';
      this.input.enabled = true;
      mode.onGo(now);
    }

    // Hitstop: hanya simulasi yang melambat; kamera, HUD & efek tetap pakai waktu nyata
    const simDt = dt * (this.hitstopLeft > 0 ? HITSTOP_TIME_SCALE : this.slowMotionLeft > 0 ? SLOW_MOTION_SCALE : 1);
    this.hitstopLeft = Math.max(0, this.hitstopLeft - dt);
    this.slowMotionLeft = Math.max(0, this.slowMotionLeft - dt);
    session.simulate(simDt, () => this.input.get(), this.state !== 'countdown');
    const tm = readTelemetry(session, this.input.get(), dt, now);
    const racing = this.state === 'racing';

    this.record(tm, simDt);
    if (racing) this.updateRace(session, mode, tm);
    mode.afterFrame(simDt);
    this.updateFeedback(session, tm, racing);
    if (this.state === 'finished') {
      this.updateBroadcast(dt, session);
      return;
    }
    this.updateHud(session, mode, tm);
    this.cameraRig.update(dt, session.car, tm.speedKmh, { lookBack: tm.input.lookBack });
    session.updateWorld(dt);
    this.pipeline.setSpeedBlur(this.speedBlur(session, tm));
  }

  /** Rekam untuk tayangan ulang, sampai sesaat setelah garis finis. */
  private record(tm: Telemetry, simDt: number): void {
    if (!this.recording || this.recording.full || this.state === 'countdown') return;
    if (this.state === 'finished' && (this.recordLeft -= simDt) < 0) return;
    this.recording.capture(simDt);
    if (this.state === 'racing') this.highlights?.update(tm, this.recording.time);
  }

  /** Tepi layar tertarik saat nitro / boost, dan tipis-tipis di kecepatan puncak. */
  private speedBlur(session: RaceSession, tm: Telemetry): number {
    const target = Math.max(0, (tm.speedKmh - 90) / 110) + (session.car.boosting ? 0.6 : 0);
    this.blur += (Math.min(1, target) - this.blur) * Math.min(1, tm.dt * 5);
    return this.blur;
  }

  private updateRace(session: RaceSession, mode: GameMode, tm: Telemetry): void {
    const car = session.car;
    if (car.flippedTime > FLIP_RESET_S) {
      session.recoverPlayer();
      this.hud.showToast(t('back_on_track'), 'reset');
    }
    const lap = session.lapTimer;
    lap.update(car.group.position, tm.now, tm.speedKmh / 3.6, tm.dt);
    if (lap.started) this.sectors?.update(lap.fraction, lap.current);
    const change = session.weather.consumeEvent();
    if (change) this.hud.showToast(t(change === 'rain' ? 'weather_rain_start' : 'weather_rain_stop'), change === 'rain' ? 'rain' : 'clouds');
    this.tracker.update(car, tm);
    this.stuckHint.update(tm);
    mode.update(tm);
    this.quality.update(this.frameSeconds);
  }

  /** Suara, partikel, guncangan, getar HP. */
  private updateFeedback(session: RaceSession, tm: Telemetry, racing: boolean): void {
    const car = session.car;
    this.audioDirector.update(session, tm, racing);
    session.fx.update(tm.dt, car, tm, session.rivals, this.pipeline.camera.position);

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
      this.session?.fx.burst(car, tm.crash);
      this.cameraRig.addTrauma(0.15 + tm.crash * 0.55);
      haptic(120 + tm.crash * 160, tm.crash, tm.crash * 0.5);
      if (tm.crash > 0.35) car.applyDamage(tm.crash);
      if (tm.crash > HEAVY_CRASH && !settings.reduceFx) this.hitstopLeft = HITSTOP_MS / 1000;
    }
    if (tm.miniTurbo) {
      this.hud.showBurst(t('mini_turbo'));
      this.audio.whoosh();
      this.cameraRig.punchFov(6);
      this.cameraRig.addTrauma(0.12);
      haptic(120, 0.3, 0.5);
    }
    if (tm.landing > 0) {
      const weight = Math.min(1, tm.landing);
      this.hud.showBurst(t('jump', { s: formatDecimal(tm.landing) }));
      this.audio.thud(weight);
      this.session?.fx.touchdown(car, tm.landing);
      this.cameraRig.addTrauma(0.15 + weight * 0.3);
      haptic(110, 0.3 + weight * 0.5, 0.2);
    }
    if (tm.nitroStarted) {
      this.cameraRig.punchFov(8);
      this.cameraRig.addTrauma(0.3);
      this.audio.whoosh();
      haptic(140, 0.4, 0.7);
    }
  }

  private updateHud(session: RaceSession, mode: GameMode, tm: Telemetry): void {
    const car = session.car;
    const dots: MapDot[] = [{ pos: car.group.position, color: '#ff5f4d' }, ...mode.extraMapDots()];
    this.hud.update({
      speedKmh: tm.speedKmh,
      gear: tm.gear,
      rpm: tm.rpm,
      lap: session.lapTimer,
      totalLaps: mode.hudLaps,
      status: mode.hudStatus(tm.now),
      nitroCharge: car.nitroCharge,
      nitroActive: car.nitroActive,
      driftCharge: car.drifting ? car.driftTime / CAR_TUNING.driftBoost.fullAt : null,
      driftReadyAt: CAR_TUNING.driftBoost.minDrift / CAR_TUNING.driftBoost.fullAt,
      dots,
      standings: mode.liveStandings(),
      sectors: mode.showSectors && this.sectors ? this.sectors.splits : [],
    });
  }

  // ---------- Wiring UI ----------

  private createMenu(): Menu {
    const menu = new Menu({
      onStart: (trackId, carId, mode, opts) => this.wipeTo(() => this.start({ trackId, carId, mode, opts })),
      onStartRound: () => this.wipeTo(() => this.startRound()),
      onPlayCustom: (points) => this.playCustomTrack(points),
      onStartGhost: (trackId) => this.raceWorldRecordGhost(trackId),
      onBackdrop: (kind) => this.showBackdrop(kind),
      onPreviewCar: (carId) => this.showroom.show(equippedCar(carId)),
      onPhoto: () => this.enterPhoto(),
      controls: {
        onChanged: () => this.input.applyControlScheme(),
        onSchemePicked: () => this.input.prepareSensor(),
        onCenter: () => {
          this.input.tilt.center();
          this.hud.showToast(t('tilt_centered'), 'check');
        },
      },
      onEditButtons: (from) => {
        menu.hide();
        this.buttonEditor.start(() => menu.showControls(from));
      },
      fullscreen: this.device.fullscreenAvailable
        ? { active: () => this.device.isFullscreen, toggle: () => this.device.toggleFullscreen() }
        : null,
      onResume: () => this.resume(),
      onQuit: () => this.quitToMenu(),
      onReplay: () => this.wipeTo(() => this.enterReplay()),
      onSettingsChanged: () => {
        this.audio.applyVolumes();
        this.pipeline.applyQuality();
        this.fitMirror();
        localizeMarkup(usingTouch());
      },
    });
    menu.linkedTrack = trackFromCurrentUrl();
    return menu;
  }

  /** Seri berikutnya dari musim kejuaraan yang sedang berjalan. */
  private startRound(): void {
    const { season } = progress;
    const round = season && nextRound(season);
    if (!season || !round) return;
    this.start({
      trackId: round.trackId, carId: progress.car, mode: 'race', championship: true, gridSlot: playerGridSlot(season),
      opts: { laps: ROUND_LAPS, difficulty: season.difficulty, quali: false, weather: round.weather, start: round.start },
    });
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

  /** Tirai papan catur menutup layar selagi dunia baru dibangun (~setengah detik). */
  private wipeTo(build: () => void): void {
    const wipe = document.getElementById('wipe')!;
    wipe.className = 'cover';
    setTimeout(() => {
      build();
      requestAnimationFrame(() => { wipe.className = 'reveal'; });
    }, 260);
  }

  private bindGlobalUi(): void {
    document.getElementById('btn-mute')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).innerHTML = icon(this.audio.toggleMute() ? 'mute' : 'sound');
    });
    const rotate = document.getElementById('rotate')!;
    rotate.querySelector('button')!.addEventListener('click', () => document.body.classList.add('upright'));
    // Ajakan memutar HP menutupi jalan, jadi balapannya menunggu
    matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
      if (e.matches && getComputedStyle(rotate).display !== 'none') this.pause();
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

function endingOf({ mode, ticket }: ResultData): Ending {
  if (ticket) return ticket.escaped ? 'escaped' : 'caught';
  return mode === 'race' ? 'finish' : 'time_up';
}

const IDLE_INPUT = (): InputState => ({ steer: 0, throttle: 0, brake: 0, handbrake: false, nitro: false, lookBack: false });

/** Balapan demo untuk latar menu: sirkuit & mobil acak, semuanya dikemudikan AI. */
function createDemoRace(): RaceSession {
  const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
  const session = new RaceSession({ def: pick(TRACKS), preset: equippedCar(pick(CARS).id), gridSlot: 0, bots: BOT_SKILLS, weather: pick(['dry', 'dry', 'rain']) });
  session.engageAutopilot();
  session.setNameplatesVisible(false);
  return session;
}
