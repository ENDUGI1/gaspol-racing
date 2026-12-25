import { settings } from '../../data/settings';
import { followInputDevice, usingTouch } from './device';
import { TiltSteering } from './TiltSteering';
import { TOUCH_CONTROL_IDS, TouchControls } from './TouchControls';

export interface InputState {
  throttle: number;   // 0..1
  brake: number;      // 0..1
  steer: number;      // -1 (kanan) .. 1 (kiri)
  handbrake: boolean;
  nitro: boolean;
  lookBack: boolean;
}

export interface InputHandlers {
  onReset: () => void;
  onCamera: () => void;
  onPause: () => void;
  onFullscreen: () => void;
}

/** Selama ini setelah balapan dibuka, sensor yang diam dianggap tidak ada. */
const SENSOR_WAIT_MS = 1500;

/** Gabungkan keyboard, sentuhan, kemiringan HP, dan gamepad jadi satu keadaan kemudi. */
export class Input {
  readonly touch = new TouchControls();
  readonly tilt = new TiltSteering();
  private readonly keys = new Set<string>();
  private prevPadButtons: boolean[] = [];
  private active = true;
  private tiltMissing = false;

  constructor(private readonly handlers: InputHandlers) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR') handlers.onReset();
      if (e.code === 'KeyC') handlers.onCamera();
      if (e.code === 'KeyF') handlers.onFullscreen();
      if (e.code === 'Escape') handlers.onPause();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Pindah aplikasi / alt-tab: keyup & pointerup tidak pernah datang -> lepaskan semua
    // input, kalau tidak mobil terus ngegas/belok sendiri saat pemain kembali
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });

    document.getElementById('btn-reset')?.addEventListener('click', handlers.onReset);
    document.getElementById('btn-cam')?.addEventListener('click', handlers.onCamera);
    document.getElementById('btn-pause')?.addEventListener('click', handlers.onPause);

    followInputDevice();
    const marker = document.querySelector<HTMLElement>('#tilt-gauge i');
    this.tilt.onSteer = (steer) => {
      if (this.steersByTilt) marker?.style.setProperty('transform', `translateX(${(-steer * 50).toFixed(1)}%)`);
    };
    this.applyControlScheme();
  }

  /** Dimatikan saat hitung mundur & menu; selama itu titik tengah setir miring menyesuaikan diri. */
  get enabled(): boolean { return this.active; }
  set enabled(on: boolean) {
    this.active = on;
    this.tilt.settling = !on;
  }

  /** Dari ketukan pemain: iOS baru memberi izin sensor di sini. */
  prepareSensor(): void {
    if (settings.controls === 'tilt') void TiltSteering.requestPermission();
  }

  /** Awal balapan: pastikan sensornya hidup, kalau tidak kembalikan tombol belok. */
  async checkSensor(): Promise<'ok' | 'missing'> {
    if (settings.controls !== 'tilt' || !usingTouch()) return 'ok';
    this.tilt.center();
    if (!this.tilt.available) await new Promise((done) => setTimeout(done, SENSOR_WAIT_MS));
    this.tiltMissing = !this.tilt.available;
    this.applyControlScheme();
    return this.tiltMissing ? 'missing' : 'ok';
  }

  private get steersByTilt(): boolean { return settings.controls === 'tilt' && !this.tiltMissing; }

  /** Tampilkan kontrol sesuai skema: tombol / joystick / miring, ukurannya, dan gas otomatis. */
  applyControlScheme(): void {
    const { classList, style } = document.body;
    classList.toggle('joy', settings.controls === 'joystick');
    classList.toggle('tilt', this.steersByTilt);
    classList.toggle('autogas', settings.autoGas);
    style.setProperty('--touch-size', String(settings.touchSize));
    this.applyButtonLayout();
  }

  /** Terapkan posisi tombol kustom dari Setelan */
  applyButtonLayout(): void {
    for (const id of TOUCH_CONTROL_IDS) {
      const spot = settings.btnLayout[layoutKey(id)];
      const place = spot ? { left: `${spot.x}%`, top: `${spot.y}%`, right: 'auto', bottom: 'auto' } : { left: '', top: '', right: '', bottom: '' };
      Object.assign(document.getElementById(id)!.style, place);
    }
  }

  /** Lepaskan semua tombol keyboard, sentuhan, dan joystick. */
  releaseAll(): void {
    this.keys.clear();
    this.touch.releaseAll();
  }

  get(): InputState {
    const state: InputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, lookBack: false };
    if (!this.active) return state;
    this.readKeyboard(state);
    if (usingTouch()) this.readTouch(state);
    this.readGamepad(state);
    state.steer = Math.max(-1, Math.min(1, state.steer));
    return state;
  }

  private readKeyboard(s: InputState): void {
    const k = this.keys;
    if (k.has('ArrowLeft') || k.has('KeyA')) s.steer += 1;
    if (k.has('ArrowRight') || k.has('KeyD')) s.steer -= 1;
    if (k.has('ArrowUp') || k.has('KeyW')) s.throttle = 1;
    if (k.has('ArrowDown') || k.has('KeyS')) s.brake = 1;
    s.handbrake = k.has('Space');
    s.nitro = k.has('ShiftLeft') || k.has('ShiftRight');
    s.lookBack = k.has('KeyV');
  }

  private readTouch(s: InputState): void {
    const { touch } = this;
    if (this.steersByTilt) s.steer += this.tilt.steer;
    else s.steer += touch.stick + Number(touch.isDown('left')) - Number(touch.isDown('right'));
    if (touch.isDown('brake')) s.brake = 1;
    if (touch.isDown('drift')) s.handbrake = true;
    if (touch.isDown('nitro')) s.nitro = true;
    // Nitro tanpa gas tidak ada gunanya, jadi menekannya berarti ngegas juga
    if (touch.isDown('gas') || ((settings.autoGas || s.nitro) && s.brake === 0)) s.throttle = 1;
  }

  /** Stik pertama yang terhubung. */
  private readGamepad(s: InputState): void {
    const pad = navigator.getGamepads?.()[0];
    if (!pad) return;
    const ax = pad.axes[0] ?? 0;
    if (Math.abs(ax) > 0.12) s.steer -= ax; // kiri stik = steer kiri (+)
    const rt = pad.buttons[7]?.value ?? 0;
    const lt = pad.buttons[6]?.value ?? 0;
    if (rt > 0.05) s.throttle = Math.max(s.throttle, rt);
    if (lt > 0.05) s.brake = Math.max(s.brake, lt);
    if (pad.buttons[0]?.pressed) s.nitro = true;          // A
    if (pad.buttons[1]?.pressed) s.handbrake = true;      // B
    this.padEdge(pad, 2, this.handlers.onReset);          // X
    this.padEdge(pad, 3, this.handlers.onCamera);         // Y
    this.padEdge(pad, 9, this.handlers.onPause);          // Start
  }

  private padEdge(pad: Gamepad, idx: number, fn: () => void): void {
    const pressed = pad.buttons[idx]?.pressed ?? false;
    if (pressed && !this.prevPadButtons[idx]) fn();
    this.prevPadButtons[idx] = pressed;
  }
}

/** Tiap skema punya tata letaknya sendiri; posisi lama milik skema tombol. */
export const layoutKey = (id: string): string => (settings.controls === 'buttons' ? id : `${settings.controls}:${id}`);
