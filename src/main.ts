import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Car, CARS, CarPreset } from './car';
import { createTrack, TRACKS, TrackData, Cone, medalTargets, trackDataOf, getDailyChallenge } from './track';
import { Input, isTouchDevice } from './input';
import { LapTimer } from './lap';
import { Hud, MapDot } from './hud';
import { GameAudio } from './audio';
import { Menu, RaceMode, ResultData } from './menu';
import { GhostRecorder, GhostPlayer } from './ghost';
import { Bot, BOT_SKILLS } from './bots';
import { ParticlePool, Rain } from './particles';
import { SkidMarks } from './skidmarks';
import {
  settings, saveSettings, stats, progress, trackProgress, saveProgress, markStatsDirty,
  unlockAchievement, onAchievement, dailySeed, todayStr, t,
} from './config';
import { submitTime, fetchTopGhost, leaderboardAvailable } from './leaderboard';
import type { GhostData } from './config';
import { inject as injectAnalytics } from '@vercel/analytics';

if (import.meta.env.PROD) injectAnalytics();

const DEV = new URLSearchParams(location.search).has('dev');
const FIXED_DT = 1 / 60;
const RACE_LAPS = 3;
const CAM_MODES = ['chase', 'near', 'hood', 'cockpit'] as const;

type GameState = 'boot' | 'menu' | 'countdown' | 'racing' | 'finished' | 'paused';

interface Session {
  world: RAPIER.World;
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  track: TrackData;
  cones: Cone[];
  car: Car;
  bots: Bot[];
  lapTimer: LapTimer;
  ghostRec: GhostRecorder;
  ghostPlayer: GhostPlayer | null;
  smoke: ParticlePool;
  dust: ParticlePool;
  rain: Rain | null;
  skids: SkidMarks;
  mode: RaceMode;
  trackId: string;
  lapTimes: number[];
  countdownEnd: number;
  lastBeep: number;
  finishStandings: ResultData['standings'];
  finishAt: number;
  // Mode drift
  driftScore: number;
  driftComboTime: number;
  driftIdle: number;
  driftEnd: number;
  ghostName: string | null;
  composer: EffectComposer | null;
  lastCheer: number;
}

const DRIFT_DURATION_MS = 120_000;
const DRIFT_GRADES: [number, string][] = [[30000, 'S'], [16000, 'A'], [8000, 'B'], [3000, 'C'], [0, 'D']];

async function boot() {
  // --- Renderer & kamera (persisten antar sesi) ---
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 900);
  const camTarget = new THREE.Vector3();
  let camModeIdx = 0;
  let shake = 0;

  function applyQuality() {
    const high = settings.quality === 'high';
    renderer.shadowMap.enabled = high;
    renderer.setPixelRatio(high ? Math.min(window.devicePixelRatio, 2) : 1);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  applyQuality();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    session?.composer?.setSize(window.innerWidth, window.innerHeight);
  });

  const audio = new GameAudio();
  const hud = new Hud();
  onAchievement((text) => hud.showToast(text));

  let state: GameState = 'boot';
  let session: Session | null = null;
  let nitroWasActive = false;
  let wakeLock: { release(): Promise<void> } | null = null;

  // --- Input ---
  const input = new Input({
    onReset: () => { if (state === 'racing' && session) session.car.reset(); },
    onCamera: () => {
      camModeIdx = (camModeIdx + 1) % CAM_MODES.length;
      session?.car.setFirstPerson(CAM_MODES[camModeIdx] === 'cockpit');
      hud.showToast(`🎥 ${t('camera')}: ${CAM_MODES[camModeIdx]}`);
    },
    onPause: () => {
      if (state === 'racing') pauseGame();
      else if (state === 'paused') resumeGame();
    },
  });

  // --- Menu ---
  const menu = new Menu({
    onStart: (trackId, carId, mode) => startRace(trackId, carId, mode),
    onStartGhost: (trackId) => {
      hud.showToast(t('ghost_loading'));
      fetchTopGhost(trackId)
        .then((entry) => {
          if (entry?.ghost) {
            startRace(trackId, progress.car, 'trial', { data: entry.ghost, name: entry.name });
          } else {
            hud.showToast(t('ghost_none'));
          }
        })
        .catch(() => hud.showToast(t('lb_offline')));
    },
    onResume: () => resumeGame(),
    onQuit: () => quitToMenu(),
    onSettingsChanged: () => { audio.applyVolumes(); applyQuality(); input.applyControlScheme(); },
  });

  document.getElementById('btn-mute')!.addEventListener('click', function (this: HTMLElement) {
    this.innerHTML = audio.toggleMute() ? '&#128263;' : '&#128266;';
  });

  // Pause otomatis kalau tab disembunyikan (kecuali mode dev)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'racing' && !DEV) pauseGame();
  });

  // --- Fisika siap -> overlay jadi tombol MULAI ---
  await RAPIER.init();
  const overlay = document.getElementById('overlay')!;
  const overlayGo = document.getElementById('overlay-go')!;
  overlayGo.textContent = 'MULAI 🏁';
  overlayGo.classList.remove('loading');
  overlay.addEventListener('click', () => {
    overlay.classList.add('hidden');
    audio.start();
    audio.applyVolumes();
    state = 'menu';
    menu.showMain();
  }, { once: true });

  // ---------- Sesi balapan ----------
  function buildScene(track: TrackDataDef): { scene: THREE.Scene; sun: THREE.DirectionalLight } {
    const th = track.def.theme;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(th.sky);
    scene.fog = new THREE.Fog(th.sky, th.fogFar * 0.4, th.fogFar);

    scene.add(new THREE.HemisphereLight(0xcfe8ff, th.ground, 0.9));
    const sun = new THREE.DirectionalLight(th.sunColor, th.rain ? 1.0 : 1.6);
    sun.castShadow = settings.quality === 'high';
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.5; // hindari shadow acne yang bikin permukaan kelihatan bergetar
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -45;
    sun.shadow.camera.right = 45;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    sun.shadow.camera.far = 220;
    scene.add(sun, sun.target);
    return { scene, sun };
  }
  type TrackDataDef = TrackData;

  function startRace(trackId: string, carId: string, mode: RaceMode, ghostOverride?: { data: GhostData; name: string }) {
    destroySession();
    const def = TRACKS.find((d) => d.id === trackId)!;
    const preset = CARS.find((c) => c.id === carId) ?? CARS[0];

    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = FIXED_DT;
    const tmp = buildScene(trackDataOf(def));
    const { track, cones } = createTrack(world, tmp.scene, def);

    const car = new Car(world, tmp.scene, track, preset,
      mode === 'race' ? track.gridSlot(0) : undefined);
    car.setFirstPerson(CAM_MODES[camModeIdx] === 'cockpit');

    const bots: Bot[] = [];
    if (mode === 'race') {
      const others = CARS.filter((c) => c.id !== preset.id).concat(CARS);
      for (let i = 0; i < 3; i++) {
        bots.push(new Bot(world, tmp.scene, track, others[i % others.length], BOT_SKILLS[i % BOT_SKILLS.length], i + 1));
      }
    }

    const lapTimer = new LapTimer(track);
    const ghostRec = new GhostRecorder();
    let ghostPlayer: GhostPlayer | null = null;
    const saved = trackProgress(trackId);
    if (mode === 'trial') {
      if (ghostOverride) ghostPlayer = new GhostPlayer(tmp.scene, ghostOverride.data);
      else if (saved.ghost) ghostPlayer = new GhostPlayer(tmp.scene, saved.ghost);
    }

    session = {
      world, scene: tmp.scene, sun: tmp.sun, track, cones, car, bots,
      lapTimer, ghostRec, ghostPlayer,
      smoke: new ParticlePool(tmp.scene, 0xdddddd, 0.9),
      dust: new ParticlePool(tmp.scene, 0xa5885c, 0.8),
      rain: def.theme.rain ? new Rain(tmp.scene) : null,
      skids: new SkidMarks(tmp.scene),
      mode, trackId, lapTimes: [],
      countdownEnd: performance.now() + 3400,
      lastBeep: 4,
      finishStandings: undefined,
      finishAt: 0,
      driftScore: 0,
      driftComboTime: 0,
      driftIdle: 0,
      driftEnd: 0,
      ghostName: ghostOverride?.name ?? null,
      composer: null,
      lastCheer: 0,
    };

    // Post-processing bloom (hanya kualitas Tinggi — hemat performa HP kentang)
    if (settings.quality === 'high') {
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(tmp.scene, camera));
      composer.addPass(new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.32,  // strength: halus, cuma bikin lampu & langit "bernafas"
        0.5,   // radius
        0.78   // threshold: hanya area terang
      ));
      session.composer = composer;
    }
    if (ghostOverride) hud.showToast(`👻 ${t('ghost_vs')} ${ghostOverride.name}`);

    lapTimer.onLapStart = (now) => { if (mode === 'trial') session!.ghostRec.start(now); };
    lapTimer.onLapComplete = (ms) => onLapComplete(ms);

    hud.setTrack(track);
    document.body.classList.add('racing');
    menu.hide();
    input.enabled = false;
    state = 'countdown';

    // Tandai sirkuit pernah dimainkan (untuk achievement all_tracks)
    trackProgress(trackId).played = true;
    saveProgress();
    if (TRACKS.every((d) => progress.tracks[d.id]?.played)) unlockAchievement('all_tracks');

    // Kenyamanan HP: fullscreen + landscape + biarkan layar nyala
    if (isTouchDevice()) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => {});
      (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } })
        .wakeLock?.request('screen').then((wl) => { wakeLock = wl; }).catch(() => {});
    }

    // Posisi kamera awal
    const fwd = car.forwardDir();
    camera.position.copy(car.group.position).addScaledVector(fwd, -9).add(new THREE.Vector3(0, 4.5, 0));
    camTarget.copy(car.group.position);
  }

  function onLapComplete(ms: number) {
    if (!session) return;
    stats.laps++;
    markStatsDirty();
    unlockAchievement('first_lap');
    session.lapTimes.push(ms);

    if (session.mode === 'trial') {
      const tp = trackProgress(session.trackId);
      const isRecord = !tp.bestMs || ms < tp.bestMs;
      if (isRecord) {
        tp.bestMs = ms;
        tp.ghost = session.ghostRec.stop();
        session.ghostPlayer?.dispose(session.scene);
        session.ghostPlayer = new GhostPlayer(session.scene, tp.ghost);
        hud.showToast(`⭐ ${t('new_record')} ${formatMs(ms)}`);
        if (leaderboardAvailable()) {
          void submitTime(session.trackId, settings.playerName || 'Racer', ms, tp.ghost).catch(() => {});
        }
      }
      // Medali
      const targets = medalTargets(session.track);
      const medal = ms <= targets.gold ? 'gold' : ms <= targets.silver ? 'silver' : ms <= targets.bronze ? 'bronze' : null;
      if (medal) {
        const order = { gold: 3, silver: 2, bronze: 1 } as const;
        if (!tp.medal || order[medal] > order[tp.medal]) {
          tp.medal = medal;
          hud.showToast(medal === 'gold' ? '🥇' : medal === 'silver' ? '🥈' : '🥉');
        }
        if (medal === 'gold') unlockAchievement('gold_medal');
      }
      // Daily challenge
      const daily = getDailyChallenge(dailySeed());
      if (session.trackId === daily.def.id && ms <= daily.targetMs && progress.dailyDone !== todayStr()) {
        progress.dailyDone = todayStr();
        hud.showToast(`🔥 ${t('daily_challenge')} ✔`);
      }
      saveProgress();
    } else if (session.mode === 'race' && session.lapTimer.lapCount >= RACE_LAPS) {
      finishRace();
    }
  }

  function finishDrift() {
    if (!session) return;
    const s = session;
    state = 'finished';
    input.enabled = false;
    const score = Math.round(s.driftScore);
    const tp = trackProgress(s.trackId);
    const best = Math.max(tp.bestDrift ?? 0, score);
    tp.bestDrift = best;
    saveProgress();
    const grade = DRIFT_GRADES.find(([min]) => score >= min)?.[1] ?? 'D';
    hud.showCenterText(`${t('grade')} ${grade}`);
    setTimeout(() => {
      hud.showCenterText('');
      menu.showResults({
        mode: 'drift', trackId: s.trackId, lapTimes: [], newRecord: score >= best && score > 0,
        medal: null, driftScore: score, driftGrade: grade, driftBest: best,
      });
    }, 2600);
  }

  function finishRace() {
    if (!session) return;
    state = 'finished';
    input.enabled = false;
    session.finishAt = performance.now();

    const playerProg = session.lapTimer.lapCount + session.track.progressOf(session.car.group.position);
    const entries = [
      { name: settings.playerName || t('you'), you: true, prog: playerProg + 100, finished: true }, // player finis duluan dari sudut pandangnya
      ...session.bots.map((b, i) => ({
        name: `Bot ${['Rio', 'Sena', 'Dika'][i] ?? i + 1}`,
        you: false,
        prog: b.totalProgress(),
        finished: b.laps >= RACE_LAPS,
      })),
    ].sort((a, b) => b.prog - a.prog);
    session.finishStandings = entries.map(({ name, you, finished }) => ({ name, you, finished }));

    const playerWon = entries[0]?.you === true;
    if (playerWon) {
      stats.racesWon++;
      markStatsDirty();
      unlockAchievement('race_win');
    }
    hud.showCenterText(t('finish'));
    setTimeout(() => {
      hud.showCenterText('');
      menu.showResults({
        mode: 'race',
        trackId: session!.trackId,
        lapTimes: session!.lapTimes,
        newRecord: false,
        medal: null,
        standings: session!.finishStandings,
        playerWon,
      });
    }, 1800);
  }

  function destroySession() {
    if (!session) return;
    session.composer?.dispose();
    session.world.free();
    session = null;
  }

  function quitToMenu() {
    destroySession();
    document.body.classList.remove('racing');
    hud.showCenterText('');
    state = 'menu';
    input.enabled = false;
    void wakeLock?.release().catch(() => {});
    wakeLock = null;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }

  function pauseGame() {
    if (state !== 'racing') return;
    state = 'paused';
    menu.showPause();
  }

  function resumeGame() {
    if (state !== 'paused') return;
    state = 'racing';
    menu.hide();
  }

  // ---------- Game loop ----------
  let accumulator = 0;
  let lastTime = performance.now();
  let lastGear = 1;
  let orbitAngle = 0;
  let tutStep = 0;
  let tutToastAt = 0;
  let fpsSmooth = 60;
  let lowFpsTime = 0;
  let qualityAutoDone = false;

  function schedule() {
    if (document.hidden && DEV) setTimeout(() => loop(performance.now()), 1000 / 60);
    else requestAnimationFrame(loop);
  }

  function loop(now: number) {
    schedule();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    if (!session || state === 'paused' || state === 'menu' || state === 'boot') {
      renderFrame();
      return;
    }

    const s = session;
    const simActive = state === 'racing' || state === 'finished' || state === 'countdown';

    // Countdown
    if (state === 'countdown') {
      const remain = Math.max(0, s.countdownEnd - now);
      const num = Math.ceil(remain / 1000);
      if (num !== s.lastBeep) {
        s.lastBeep = num;
        audio.beep(num === 0);
        if (navigator.vibrate && num > 0) navigator.vibrate(30);
      }
      hud.showCenterText(num > 0 ? String(num) : t('countdown_go'));
      if (remain <= 0) {
        state = 'racing';
        input.enabled = true;
        if (s.mode === 'drift') s.driftEnd = now + DRIFT_DURATION_MS;
        setTimeout(() => hud.showCenterText(''), 800);
      }
    }

    // --- Fisika fixed timestep ---
    const surfacePlayer = {
      onGrass: !s.track.isOnRoad(s.car.group.position),
      gripMul: s.track.def.theme.gripMul,
    };
    if (simActive) {
      const playerProgress = s.lapTimer.lapCount + s.track.progressOf(s.car.group.position);
      accumulator += dt;
      while (accumulator >= FIXED_DT) {
        const inp = input.get();
        s.car.update(FIXED_DT, inp, surfacePlayer);
        for (const b of s.bots) {
          b.update(
            FIXED_DT,
            { onGrass: !s.track.isOnRoad(b.car.group.position), gripMul: s.track.def.theme.gripMul },
            state === 'racing' || state === 'finished',
            playerProgress
          );
        }
        s.world.step();
        s.car.postPhysics();
        for (const b of s.bots) b.car.postPhysics();
        accumulator -= FIXED_DT;
      }
    }

    // --- Interpolasi visual (fix getar) ---
    const alpha = accumulator / FIXED_DT;
    s.car.visualSync(alpha, dt);
    for (const b of s.bots) b.car.visualSync(alpha, dt);
    for (const c of s.cones) {
      const p = c.body.translation();
      const q = c.body.rotation();
      c.mesh.position.set(p.x, p.y, p.z);
      c.mesh.quaternion.set(q.x, q.y, q.z, q.w);
    }

    const speedKmh = s.car.speedKmh();
    const { gear, rpm } = s.car.gearInfo();

    // Blip suara pindah gigi
    if (gear !== lastGear) {
      if (state === 'racing' && speedKmh > 10 && s.car.throttleNow > 0.2) audio.gearShift();
      lastGear = gear;
    }

    if (state === 'racing') {
      // Auto-reset kalau mobil terbalik kelamaan
      if (s.car.flippedTime > 2.5) {
        s.car.reset();
        hud.showToast('🔄');
      }
      s.lapTimer.update(s.car.group.position, now, speedKmh / 3.6, dt);
      s.ghostRec.sample(s.car, now);
      s.ghostPlayer?.update(s.lapTimer.started ? s.lapTimer.current : 0);

      // Statistik & achievements
      stats.distanceM += (speedKmh / 3.6) * dt;
      stats.playMs += dt * 1000;
      if (speedKmh > stats.topSpeedKmh) stats.topSpeedKmh = speedKmh;
      markStatsDirty();
      if (speedKmh >= 120) unlockAchievement('speed_120');
      if (stats.distanceM >= 100_000) unlockAchievement('dist_100km');
      if (s.car.driftTime > 3) unlockAchievement('drift_3s');
      if (s.car.nitroActive && !nitroWasActive) {
        stats.nitroUses++;
        if (stats.nitroUses >= 10) unlockAchievement('nitro_10');
      }
      nitroWasActive = s.car.nitroActive;

      // Tutorial interaktif sekali saja (di time trial)
      if (!progress.tutorialDone && s.mode === 'trial') {
        const inpNow = input.get();
        const steps: [string, boolean][] = [
          ['tut_gas', speedKmh > 20],
          ['tut_steer', Math.abs(inpNow.steer) > 0.3 && speedKmh > 10],
          ['tut_handbrake', s.car.driftTime > 0.4],
          ['tut_nitro', s.car.nitroActive],
        ];
        if (tutStep < steps.length && steps[tutStep][1]) {
          tutStep++;
          tutToastAt = 0;
        }
        if (tutStep >= steps.length) {
          progress.tutorialDone = true;
          saveProgress();
          hud.showToast(t('tut_done'));
        } else if (now - tutToastAt > 5000) {
          hud.showToast(t(steps[tutStep][0]));
          tutToastAt = now;
        }
      }
    }

    // --- Efek: decit, asap, debu, skid, tabrakan ---
    const slip = Math.abs(s.car.lateralSlip());
    const drifting = slip > 1.8 && speedKmh > 22;
    audio.setScreech(!surfacePlayer.onGrass && slip > 1.4 ? Math.min(1, (slip - 1.4) / 3) : 0);
    audio.updateEngine(rpm, s.car.throttleNow, s.car.nitroActive);

    if (simActive) {
      const velDir = new THREE.Vector3(s.car.body.linvel().x, 0, s.car.body.linvel().z);
      if (drifting && !surfacePlayer.onGrass) {
        for (const side of [0, 1] as const) {
          const wp = s.car.rearWheelWorld(side);
          if (Math.random() < dt * 45) s.smoke.emit(wp, 0.35, 1.4);
          s.skids.stamp(wp, velDir);
        }
      }
      if (surfacePlayer.onGrass && speedKmh > 25) {
        for (const side of [0, 1] as const) {
          if (Math.random() < dt * 30) s.dust.emit(s.car.rearWheelWorld(side), 0.5, 1.0);
        }
      }
      s.smoke.update(dt);
      s.dust.update(dt);
      s.rain?.update(dt, camera.position);

      const crash = s.car.consumeCrash();
      if (crash > 0) {
        audio.crash(crash);
        navigator.vibrate?.(Math.round(crash * 90));
        if (!settings.reduceFx) shake = Math.min(0.5, crash * 0.5);
        if (crash > 0.35) s.car.applyDamage(crash); // bodi penyok
      }

      // Sorak penonton saat melintas dekat tribun
      if (state === 'racing' && now - s.lastCheer > 9000 && speedKmh > 20 &&
          s.car.group.position.distanceTo(s.track.grandstandPos) < 26) {
        s.lastCheer = now;
        audio.crowdCheer();
      }

      // Mode drift: skor = slip × kecepatan × combo; nabrak = combo hangus
      if (s.mode === 'drift' && state === 'racing') {
        if (drifting && !surfacePlayer.onGrass) {
          s.driftComboTime += dt;
          s.driftIdle = 0;
          const combo = 1 + Math.min(4, s.driftComboTime * 0.7);
          s.driftScore += slip * (speedKmh / 3.6) * dt * 10 * combo;
        } else {
          s.driftIdle += dt;
          if (s.driftIdle > 1.2) s.driftComboTime = 0;
        }
        if (crash > 0.3) s.driftComboTime = 0;
        if (s.driftEnd > 0 && now >= s.driftEnd) finishDrift();
      }
    }

    // --- HUD ---
    let posText: string | null = null;
    if (s.mode === 'race') {
      const playerProg = s.lapTimer.lapCount + s.track.progressOf(s.car.group.position);
      const rank = 1 + s.bots.filter((b) => b.totalProgress() > playerProg).length;
      posText = `P${rank}/${s.bots.length + 1}`;
    } else if (s.mode === 'drift') {
      const left = s.driftEnd > 0 ? Math.max(0, s.driftEnd - now) : DRIFT_DURATION_MS;
      const combo = 1 + Math.min(4, s.driftComboTime * 0.7);
      posText = `💨 ${Math.round(s.driftScore).toLocaleString('id')} ×${combo.toFixed(1)} ⏱${Math.ceil(left / 1000)}`;
    }
    const dots: MapDot[] = [
      { pos: s.car.group.position, color: '#ff5f4d' },
      ...s.bots.map((b) => ({ pos: b.car.group.position, color: '#ffffff' })),
    ];
    if (s.ghostPlayer?.group.visible) dots.push({ pos: s.ghostPlayer.group.position, color: '#58c4ff' });
    hud.update(
      speedKmh, gear, s.lapTimer,
      s.mode === 'race' ? RACE_LAPS : null,
      posText, s.car.nitroCharge, s.car.nitroActive, dots
    );

    // Auto-turunkan kualitas grafis kalau FPS rendah berkepanjangan
    fpsSmooth = fpsSmooth * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    if (settings.quality === 'high' && !qualityAutoDone && state === 'racing') {
      lowFpsTime = fpsSmooth < 38 ? lowFpsTime + dt : 0;
      if (lowFpsTime > 6) {
        qualityAutoDone = true;
        settings.quality = 'low';
        saveSettings();
        applyQuality();
        hud.showToast(t('quality_auto'));
      }
    }

    // --- Kamera ---
    updateCamera(dt, speedKmh);

    // Matahari mengikuti mobil
    s.sun.position.copy(s.car.group.position).add(new THREE.Vector3(40, 55, 15));
    s.sun.target.position.copy(s.car.group.position);

    renderFrame();
  }

  function renderFrame() {
    if (!session) return;
    if (session.composer && settings.quality === 'high') session.composer.render();
    else renderer.render(session.scene, camera);
  }

  function updateCamera(dt: number, speedKmh: number) {
    const s = session!;
    const mode = CAM_MODES[camModeIdx];
    const lookBack = input.get().lookBack;
    const carPos = s.car.group.position;
    const carQuat = s.car.group.quaternion;

    // Replay sinematik: kamera drone mengorbit mobil setelah finish
    if (state === 'finished') {
      orbitAngle += dt * 0.45;
      const desired = new THREE.Vector3(
        carPos.x + Math.cos(orbitAngle) * 11,
        carPos.y + 5.5,
        carPos.z + Math.sin(orbitAngle) * 11
      );
      camera.position.lerp(desired, Math.min(1, dt * 2.5));
      camera.lookAt(carPos);
      return;
    }

    if (mode === 'hood' || mode === 'cockpit') {
      // Kokpit: posisi kursi kanan (setir kanan ala Indonesia)
      const local = mode === 'hood' ? new THREE.Vector3(0, 0.85, 1.25) : new THREE.Vector3(-0.35, 1.0, -0.45);
      camera.position.copy(local.applyQuaternion(carQuat).add(carPos));
      const ahead = new THREE.Vector3(0, 0.8, lookBack ? -30 : 30).applyQuaternion(carQuat).add(carPos);
      camera.lookAt(ahead);
    } else {
      const dist = mode === 'near' ? 6.2 : 9;
      const height = mode === 'near' ? 3.1 : 4.5;
      const fwd = s.car.forwardDir();
      fwd.y = 0;
      if (fwd.lengthSq() > 0.001) fwd.normalize();
      const dir = lookBack ? 1 : -1;
      const desired = carPos.clone().addScaledVector(fwd, dir * dist).add(new THREE.Vector3(0, height, 0));
      const k = 1 - Math.exp(-4.5 * dt);
      camera.position.lerp(desired, k);
      camTarget.lerp(carPos.clone().add(new THREE.Vector3(0, 1.5, 0)), Math.min(1, k * 1.5));
      camera.lookAt(camTarget);
    }

    // Guncangan tabrakan
    if (shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-6 * dt);
    }

    // FOV dinamis: makin ngebut makin lebar
    const targetFov = settings.reduceFx
      ? 65
      : 65 + Math.min(1, speedKmh / 130) * 12 + (session!.car.nitroActive ? 6 : 0);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5);
      camera.updateProjectionMatrix();
    }
  }

  // Hook debug (dev)
  if (DEV) {
    const dbg = window as unknown as Record<string, unknown>;
    dbg.__game = {
      get session() { return session; },
      get state() { return state; },
      startRace, quitToMenu,
      input,
    };
  }

  schedule();
}

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${String(Math.floor(ms % 1000)).padStart(3, '0')}`;
}

boot().catch((err) => {
  console.error('Gagal memulai game:', err);
  const go = document.getElementById('overlay-go');
  if (go) go.textContent = '⚠ Error: ' + (err as Error).message;
});
