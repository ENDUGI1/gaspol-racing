import { settings } from './config';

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
}

export class Input {
  private keys = new Set<string>();
  private touch = { left: false, right: false, gas: false, brake: false, nitro: false };
  private tiltSteer = 0;
  private tiltActive = false;
  private joySteer = 0;
  private prevPadButtons: boolean[] = [];
  private handlers: InputHandlers;
  enabled = true; // dimatikan saat countdown/menu

  constructor(handlers: InputHandlers) {
    this.handlers = handlers;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR') handlers.onReset();
      if (e.code === 'KeyC') handlers.onCamera();
      if (e.code === 'Escape') handlers.onPause();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    document.getElementById('btn-reset')?.addEventListener('click', handlers.onReset);
    document.getElementById('btn-cam')?.addEventListener('click', handlers.onCamera);
    document.getElementById('btn-pause')?.addEventListener('click', handlers.onPause);

    if (isTouchDevice()) {
      document.body.classList.add('touch');
      this.bindTouch('btn-left', 'left');
      this.bindTouch('btn-right', 'right');
      this.bindTouch('btn-gas', 'gas');
      this.bindTouch('btn-brake', 'brake');
      this.bindTouch('btn-nitro', 'nitro');
      this.bindJoystick();
    }
    this.applyControlScheme();

    window.addEventListener('deviceorientation', (e) => {
      if (settings.controls !== 'tilt') return;
      // Landscape: gunakan beta (miring kiri-kanan saat HP dipegang landscape)
      const angle = (screen.orientation?.angle ?? 0) === 90 ? (e.beta ?? 0) : -(e.beta ?? 0);
      const raw = (screen.orientation?.angle ?? 0) % 180 === 0 ? (e.gamma ?? 0) : angle;
      this.tiltSteer = Math.max(-1, Math.min(1, -raw / 22)); // miring 22° = full steer
      this.tiltActive = true;
    });

    window.addEventListener('gamepadconnected', () => { /* polling di get() */ });
  }

  /** iOS butuh izin eksplisit untuk sensor — panggil dari klik di Setelan */
  static async requestTiltPermission(): Promise<boolean> {
    const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof DOE.requestPermission === 'function') {
      try { return (await DOE.requestPermission()) === 'granted'; } catch { return false; }
    }
    return true;
  }

  /** Tampilkan kontrol kiri sesuai skema: tombol / joystick / tilt */
  applyControlScheme() {
    document.body.classList.toggle('joy', settings.controls === 'joystick');
    document.body.classList.toggle('tilt', settings.controls === 'tilt');
  }

  /** Joystick analog: geser knob horizontal = steer analog */
  private bindJoystick() {
    const base = document.getElementById('joystick');
    const knob = document.getElementById('joy-knob');
    if (!base || !knob) return;
    const RANGE = 44;
    let activeId: number | null = null;

    const move = (clientX: number) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const dx = Math.max(-RANGE, Math.min(RANGE, clientX - cx));
      knob.style.transform = `translateX(${dx}px)`;
      this.joySteer = -dx / RANGE; // geser kanan = belok kanan (steer negatif)
    };
    const end = () => {
      activeId = null;
      knob.style.transform = 'translateX(0)';
      this.joySteer = 0;
    };
    base.addEventListener('touchstart', (e) => {
      e.preventDefault();
      activeId = e.changedTouches[0].identifier;
      move(e.changedTouches[0].clientX);
    }, { passive: false });
    base.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === activeId) move(t.clientX);
    }, { passive: false });
    base.addEventListener('touchend', end);
    base.addEventListener('touchcancel', end);
  }

  private bindTouch(id: string, prop: keyof Input['touch']) {
    const el = document.getElementById(id);
    if (!el) return;
    const set = (v: boolean) => (e: Event) => {
      e.preventDefault();
      this.touch[prop] = v;
      el.classList.toggle('active', v);
    };
    el.addEventListener('touchstart', set(true), { passive: false });
    el.addEventListener('touchend', set(false));
    el.addEventListener('touchcancel', set(false));
    // fallback mouse buat testing di desktop
    el.addEventListener('mousedown', set(true));
    el.addEventListener('mouseup', set(false));
  }

  get(): InputState {
    if (!this.enabled) {
      return { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, lookBack: false };
    }
    const k = this.keys;
    let steer = 0;
    let throttle = 0;
    let brake = 0;
    let handbrake = k.has('Space');
    let nitro = k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.nitro;
    const lookBack = k.has('KeyV');

    // Keyboard
    if (k.has('ArrowLeft') || k.has('KeyA')) steer += 1;
    if (k.has('ArrowRight') || k.has('KeyD')) steer -= 1;
    if (k.has('ArrowUp') || k.has('KeyW')) throttle = 1;
    if (k.has('ArrowDown') || k.has('KeyS')) brake = 1;

    // Touch
    if (settings.controls === 'tilt' && this.tiltActive) {
      steer += this.tiltSteer;
    } else if (settings.controls === 'joystick') {
      steer += this.joySteer;
    } else {
      if (this.touch.left) steer += 1;
      if (this.touch.right) steer -= 1;
    }
    if (this.touch.gas) throttle = 1;
    if (this.touch.brake) brake = 1;

    // Gamepad (stik pertama yang terhubung)
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const pad = pads && pads[0];
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      if (Math.abs(ax) > 0.12) steer -= ax; // kiri stik = steer kiri (+)
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (rt > 0.05) throttle = Math.max(throttle, rt);
      if (lt > 0.05) brake = Math.max(brake, lt);
      if (pad.buttons[0]?.pressed) nitro = true;          // A
      if (pad.buttons[1]?.pressed) handbrake = true;      // B
      this.padEdge(pad, 2, () => this.handlers.onReset()); // X
      this.padEdge(pad, 3, () => this.handlers.onCamera()); // Y
      this.padEdge(pad, 9, () => this.handlers.onPause()); // Start
    }

    return {
      throttle,
      brake,
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake,
      nitro,
      lookBack,
    };
  }

  private padEdge(pad: Gamepad, idx: number, fn: () => void) {
    const pressed = pad.buttons[idx]?.pressed ?? false;
    if (pressed && !this.prevPadButtons[idx]) fn();
    this.prevPadButtons[idx] = pressed;
  }
}

export function isTouchDevice(): boolean {
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}
