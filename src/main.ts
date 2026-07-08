import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Car } from './car';
import { createTrack, ROAD_HALF_WIDTH } from './track';
import { Input } from './input';
import { LapTimer } from './lap';
import { Hud } from './hud';
import { GameAudio } from './audio';

async function main() {
  await RAPIER.init();

  // --- Renderer & scene ---
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 120, 320);

  const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 700);

  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3d6b3d, 0.9);
  scene.add(hemi);
  // Matahari mengikuti mobil biar bayangan selalu tajam di sekitar pemain
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  sun.shadow.camera.far = 200;
  scene.add(sun, sun.target);

  // --- Physics & dunia game ---
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const track = createTrack(world, scene);
  const car = new Car(world, scene, track);
  const input = new Input(() => car.reset());
  const lapTimer = new LapTimer(track);
  const hud = new Hud();
  const audio = new GameAudio();

  // Hook debug (dipakai saat pengembangan saja)
  const dbg = window as unknown as Record<string, unknown>;
  dbg.__car = car;
  dbg.__track = track;
  dbg.__audio = audio;

  // Layar pembuka: klik/ketuk untuk mulai (sekalian unlock audio browser)
  const overlay = document.getElementById('overlay')!;
  overlay.addEventListener('click', () => {
    overlay.classList.add('hidden');
    audio.start();
  }, { once: true });

  const muteBtn = document.getElementById('btn-mute')!;
  muteBtn.addEventListener('click', () => {
    muteBtn.innerHTML = audio.toggleMute() ? '&#128263;' : '&#128266;';
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // --- Game loop dengan fixed timestep untuk fisika ---
  const FIXED_DT = 1 / 60;
  world.timestep = FIXED_DT;
  let accumulator = 0;
  let lastTime = performance.now();
  const camTarget = car.group.position.clone();
  const sunOffset = new THREE.Vector3(40, 55, 15);

  // Posisikan kamera awal di belakang mobil
  camera.position.copy(car.group.position)
    .addScaledVector(car.forwardDir(), -9)
    .add(new THREE.Vector3(0, 4.5, 0));

  // Kalau tab tersembunyi, rAF berhenti — pakai timer supaya simulasi tetap jalan
  function schedule() {
    if (document.hidden) setTimeout(() => loop(performance.now()), 1000 / 60);
    else requestAnimationFrame(loop);
  }

  function loop(now: number) {
    schedule();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    const onGrass = track.distToCenter(car.group.position) > ROAD_HALF_WIDTH + 0.3;

    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      car.update(FIXED_DT, input.get(), onGrass);
      world.step();
      accumulator -= FIXED_DT;
    }

    car.syncVisuals(dt);
    lapTimer.update(car.group.position, now);
    hud.update(car.speedKmh(), lapTimer);
    audio.updateEngine(car.speedKmh(), car.throttleNow);

    // Matahari & bayangan mengikuti mobil
    sun.position.copy(car.group.position).add(sunOffset);
    sun.target.position.copy(car.group.position);

    // Kamera chase: di belakang mobil (pakai yaw saja biar nggak ikut oleng)
    const fwd = car.forwardDir();
    fwd.y = 0;
    if (fwd.lengthSq() > 0.001) fwd.normalize();
    const desired = car.group.position.clone()
      .addScaledVector(fwd, -9)
      .add(new THREE.Vector3(0, 4.5, 0));
    const k = 1 - Math.exp(-4 * dt);
    camera.position.lerp(desired, k);
    camTarget.lerp(car.group.position.clone().add(new THREE.Vector3(0, 1.5, 0)), k * 1.5);
    camera.lookAt(camTarget);

    renderer.render(scene, camera);
  }
  schedule();
}

main().catch((err) => {
  console.error('Gagal memulai game:', err);
});
