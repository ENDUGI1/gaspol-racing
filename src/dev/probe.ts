// Alat ukur & potret untuk tes otomatis (hanya dimuat dengan ?dev): lap AI, lompatan, dan pembekuan adegan.
import type { PerspectiveCamera } from 'three';
import type { RaceSession } from '../game/RaceSession';

type Internals = {
  instance: {
    tick: (now: number, render?: boolean) => void;
    lastFrame: number;
    pipeline: { render(): void; camera: PerspectiveCamera };
  };
  session: RaceSession | null;
  state: string;
  start(request: object): void;
  fastForward(seconds: number): void;
};
const game = () => (window as unknown as { __game: Internals }).__game;
let liveTick: Internals['instance']['tick'] | null = null;

/** Hentikan waktu tapi tetap menggambar, supaya layar bisa dipotret. */
export function freeze(): void {
  const { instance } = game();
  liveTick ??= instance.tick.bind(instance);
  instance.tick = (now, render) => {
    instance.lastFrame = now;
    if (render) instance.pipeline.render();
  };
}

export function thaw(): void {
  if (liveTick) game().instance.tick = liveTick;
}

/** Arahkan kamera adegan beku: posisi & sasaran relatif mobil pemain (m: ke depan, ke atas, ke kiri). */
export function view(from: [number, number, number], at: [number, number, number] = [0, 0, 0], fov = 50): void {
  const { car } = game().session!;
  const { camera } = game().instance.pipeline;
  const f = car.forwardDir().setY(0).normalize();
  const place = ([ahead, up, left]: [number, number, number]) => {
    const p = car.group.position.clone().addScaledVector(f, ahead);
    return p.set(p.x + f.z * left, p.y + up, p.z - f.x * left);
  };
  camera.position.copy(place(from));
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(place(at));
}

interface LapOptions {
  laps?: number;
  car?: string;
  /** > 0: gas + nitro terus, dengan batas kecepatan AI dikali sekian — meniru pemain nekat. */
  push?: number;
  /** Berhenti & bekukan saat melayang di sekitar fraksi lap ini. */
  freezeAirAt?: number;
  /** Berhenti & bekukan saat melewati fraksi lap ini. */
  freezeAt?: number;
}

/** Kemudikan satu sesi time trial dengan AI; laporkan waktu lap, lompatan, benturan, dan reset. */
export async function lap(trackId: string, o: LapOptions = {}): Promise<string> {
  const { laps = 1, car: carId = 'merah', push = 0 } = o;
  const g = game();
  thaw();
  g.start({ trackId, carId, mode: 'trial' });
  g.fastForward(3.6);
  const s = g.session!;
  const { car, track, lapTimer } = s;
  s.engageAutopilot();
  if (push > 0) {
    const pilot = (s as unknown as { autopilot: { drive(k: number): { throttle: number; nitro: boolean } } }).autopilot;
    const drive = pilot.drive.bind(pilot);
    pilot.drive = () => {
      const input = drive(push);
      car.nitroCharge = 1;
      return { ...input, nitro: input.throttle > 0 };
    };
  }
  let resets = 0;
  const reset = car.reset.bind(car);
  car.reset = (traffic) => { resets++; reset(traffic); };

  const times: string[] = [];
  const jumps: string[] = [];
  let crashes = 0;
  let air = 0;
  let peak = 0;
  let upright = 1;
  let lastLap = lapTimer.last;
  for (let k = 0; k < laps * 80 * 20 && times.length < laps; k++) {
    g.fastForward(0.05);
    const p = car.group.position;
    const at = track.progressOf(p);
    const q = car.body.rotation();
    upright = Math.min(upright, 1 - 2 * (q.x * q.x + q.z * q.z));
    if (car.consumeCrash() > 0.3) crashes++;
    if (car.airTime > 0) peak = Math.max(peak, p.y - track.roadHeightAt(p.x, p.z) - 0.78);
    if (car.airTime < air && air > 0.2) {
      jumps.push(`${air.toFixed(2)}s ${peak.toFixed(1)}m@${at.toFixed(2)}`);
      peak = 0;
    }
    air = car.airTime;
    const caught = (o.freezeAirAt !== undefined && air > 0.18 && Math.abs(at - o.freezeAirAt) < 0.04)
      || (o.freezeAt !== undefined && lapTimer.started && Math.abs(at - o.freezeAt) < 0.006);
    if (caught) {
      await new Promise((done) => setTimeout(done, 60)); // beri kamera satu frame untuk menyusul
      freeze();
      return `beku @${at.toFixed(3)} ${car.speedKmh().toFixed(0)} km/h, melayang ${air.toFixed(2)}s`;
    }
    if (lapTimer.last !== lastLap) {
      lastLap = lapTimer.last;
      times.push((lastLap! / 1000).toFixed(2));
    }
  }
  return `${trackId} ${carId}${push ? ` nekat ${push}` : ''} ${times.join('/')} | loncat ${jumps.join(', ') || '-'} | tabrak ${crashes} reset ${resets} tegak>=${upright.toFixed(2)}`;
}
