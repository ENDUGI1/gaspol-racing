// Harness tes otomatis — hanya dimuat dengan ?dev di URL.
// Pakai dari konsol browser:
//   __harness.race('gp', 'med', 2)      -> balapan vs AI dengan autopilot, kembalikan selisih progres bot
//   await __harness.lap('malam', { laps: 2 }) -> waktu lap AI, lompatan, benturan (push: 1.2 = nekat + nitro)
//   __harness.drive(60)                 -> kemudikan pemain 60 detik waktu-game
// Semua berjalan lewat fastForward (60 FPS tetap), jadi hasilnya tak bergantung kecepatan browser.

import { carSheet, planSheet } from './contactSheet';
import { runLab } from './handlingLab';
import { freeze, lap, thaw, view } from './probe';

interface DebugGame {
  state: string;
  session: {
    track: { samples: { x: number; z: number }[]; nearestIndex(p: unknown): number; lapLength: number };
    car: { group: { position: { x: number; z: number } }; forwardDir(): { x: number; z: number }; speedKmh(): number; consumeCrash(): number };
    bots: { totalProgress(): number; car: { consumeCrash(): number } }[];
    playerProgress(): number;
    lapTimer: { lapCount: number; last: number | null };
  } | null;
  start(request: object): void;
  fastForward(seconds: number): void;
}

const game = () => (window as unknown as { __game: DebugGame }).__game;
const held = new Set<string>();
let stuckTicks = 0;

function setKey(code: string, on: boolean): void {
  if (on === held.has(code)) return;
  if (on) held.add(code); else held.delete(code);
  window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code }));
}

/** Satu keputusan autopilot: ikuti garis tengah lintasan, jaga kecepatan target. */
function steer(targetKmh: number, driftOnCorners: boolean): void {
  const g = game();
  const s = g.session;
  if (!s || g.state !== 'racing') {
    ['ArrowUp', 'ArrowLeft', 'ArrowRight', 'Space'].forEach((c) => setKey(c, false));
    return;
  }
  const p = s.car.group.position;
  const n = s.track.samples.length;
  const aim = s.track.samples[(s.track.nearestIndex(p) + 12) % n];
  const dx = aim.x - p.x;
  const dz = aim.z - p.z;
  const f = s.car.forwardDir();
  const err = Math.atan2(f.z * dx - f.x * dz, f.x * dx + f.z * dz);
  setKey('ArrowLeft', err > 0.06);
  setKey('ArrowRight', err < -0.06);
  setKey('Space', driftOnCorners && Math.abs(err) > 0.18 && s.car.speedKmh() > 35);
  setKey('ArrowUp', s.car.speedKmh() < targetKmh);

  // Seperti pemain sungguhan: tersangkut 2 detik -> tekan R
  stuckTicks = s.car.speedKmh() < 3 ? stuckTicks + 1 : 0;
  if (stuckTicks > 20) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' }));
    stuckTicks = 0;
  }
}

function drive(seconds: number, targetKmh = 70, driftOnCorners = false): void {
  for (let k = 0; k < Math.round(seconds * 10); k++) {
    steer(targetKmh, driftOnCorners);
    game().fastForward(0.1);
    if (game().state === 'finished') break;
  }
}

function race(trackId: string, difficulty: string, laps = 2, targetKmh = 70) {
  const g = game();
  g.start({ trackId, carId: 'merah', mode: 'race', opts: { laps, difficulty, quali: false } });
  g.fastForward(3.6);
  let botCrashes = 0;
  for (let k = 0; k < laps * 600 && g.state !== 'finished'; k++) {
    steer(targetKmh, false);
    g.fastForward(0.1);
    for (const b of g.session!.bots) if (b.car.consumeCrash() > 0.4) botCrashes++;
  }
  const s = g.session!;
  return {
    track: trackId,
    difficulty,
    finished: g.state === 'finished',
    botGap: s.bots.map((b) => +(b.totalProgress() - s.playerProgress()).toFixed(2)),
    botCrashes,
  };
}

/** Ukur AI: kemajuan, kecepatan rata-rata (m/s), dan daftar tabrakan "bot detik keras fraksi-lap". */
function bots(trackId: string, seconds = 45, weather = 'dry', difficulty = 'hard'): string {
  const g = game();
  g.start({ trackId, carId: 'merah', mode: 'race', opts: { laps: 9, difficulty, quali: false, weather } });
  g.fastForward(3.6);
  const s = g.session!;
  // Pemain juga dikemudikan AI: pengemudi uji yang tak pernah mengerem akan menabraki lawan dan merusak hasil ukur
  (s as unknown as { engageAutopilot(): void }).engageAutopilot();
  const crashes: string[] = [];
  for (let k = 0; k < seconds * 20; k++) {
    g.fastForward(0.05);
    s.bots.forEach((b, i) => {
      const c = b.car.consumeCrash();
      if (c > 0.3) crashes.push(`${i} ${(k / 20).toFixed(1)}s ${c.toFixed(1)} @${(b.totalProgress() % 1).toFixed(2)}`);
    });
  }
  const mps = s.bots.map((b) => ((b.totalProgress() * s.track.lapLength) / seconds).toFixed(1));
  return `${trackId} ${weather} ${difficulty} | m/s ${mps.join(' ')} | ${crashes.join(', ') || 'tanpa tabrakan'}`;
}

/** Ukur kejar-kejaran; targetKmh 0 = dikemudikan AI lawan. Hasil: berapa lama autopilot bertahan, denda, dan kejadian patroli. */
function chase(trackId: string, targetKmh = 95, seconds = 160, drift = false, carId = 'merah'): string {
  const g = game() as unknown as DebugGame & { mode: ChaseProbe };
  g.start({ trackId, carId, mode: 'chase' });
  g.fastForward(3.6);
  if (targetKmh === 0) (g.session as unknown as { engageAutopilot(): void }).engageAutopilot();
  const gaps: number[] = [];
  let k = 0;
  for (; k < seconds * 10 && (g.state as string) !== 'finished'; k++) {
    if (targetKmh) steer(targetKmh, drift);
    g.fastForward(0.1);
    gaps.push(Math.min(200, g.mode.squad.nearest()));
  }
  steer(0, false);
  const near = gaps.filter((d) => d < 15).length / gaps.length;
  const status = g.mode.hudStatus();
  const lines = g.mode.fines.lines.map((l) => `${l.violation}${l.count ? `x${l.count}` : ''} ${l.amount / 1000}k`).join(', ');
  return `${trackId} ${targetKmh}km/h | ${(k / 10).toFixed(0)}s ${g.state} level ${status.pursuit.level} | dekat ${(near * 100).toFixed(0)}% | ${status.main} | ${lines}`;
}

interface ChaseProbe {
  squad: { nearest(): number };
  fines: { lines: { violation: string; amount: number; count: number }[] };
  hudStatus(): { main: string; pursuit: { level: number } };
}

(window as unknown as Record<string, unknown>).__harness = { setKey, steer, drive, race, bots, chase, lap, freeze, thaw, view, carSheet, planSheet };
(window as unknown as Record<string, unknown>).__lab = runLab;
