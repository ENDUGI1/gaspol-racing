import { settings, saveSettings, t } from './config';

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
  private touch = { left: false, right: false, gas: false, brake: false, nitro: false, drift: false };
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

    if (isTouchDevice()) document.body.classList.add('touch');
    // Bind selalu (aman di desktop — event touch tidak akan pernah muncul)
    this.bindTouchArea();
    this.bindJoystick();
    // Fallback mouse buat testing tombol sentuh di desktop
    for (const [id, prop] of BUTTON_MAP) this.bindMouse(id, prop);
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
    this.applyButtonLayout();
  }

  /** Terapkan posisi tombol kustom dari Setelan */
  applyButtonLayout() {
    for (const id of [...BUTTON_MAP.map(([i]) => i), 'joystick']) {
      const el = document.getElementById(id);
      if (!el) continue;
      const p = settings.btnLayout[id];
      if (p) {
        el.style.left = p.x + '%';
        el.style.top = p.y + '%';
        el.style.right = 'auto';
        el.style.bottom = 'auto';
      } else {
        el.style.left = el.style.top = el.style.right = el.style.bottom = '';
      }
    }
  }

  private editingLayout = false;

  /** Mode geser-tombol: seret tombol sentuh ke posisi favorit, simpan ke Setelan */
  startLayoutEditor(onDone: () => void) {
    this.editingLayout = true;
    document.body.classList.add('touch', 'racing', 'btnedit');
    this.applyControlScheme();

    const bar = document.createElement('div');
    bar.id = 'btnedit-bar';
    bar.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:50;display:flex;gap:8px;align-items:center;background:rgba(11,21,32,.92);padding:10px 14px;border-left:3px solid #ffd166;color:#fff;font-size:13px';
    bar.innerHTML = `<span>${t('btn_layout_hint')}</span>
      <button id="btnedit-reset" style="padding:8px 14px;border:none;background:rgba(255,255,255,.15);color:#fff;cursor:pointer">${t('btn_reset')}</button>
      <button id="btnedit-done" style="padding:8px 14px;border:none;background:#ff4438;color:#fff;font-weight:700;cursor:pointer">${t('done_btn')}</button>`;
    document.body.appendChild(bar);

    const targets = [...BUTTON_MAP.map(([i]) => i), 'joystick']
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);

    let dragging: HTMLElement | null = null;
    const onDown = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.('.tbtn, #joystick') as HTMLElement | null;
      if (el) { dragging = el; e.preventDefault(); }
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const x = ((e.clientX - dragging.offsetWidth / 2) / window.innerWidth) * 100;
      const y = ((e.clientY - dragging.offsetHeight / 2) / window.innerHeight) * 100;
      settings.btnLayout[dragging.id] = { x: +x.toFixed(1), y: +y.toFixed(1) };
      dragging.style.left = x + '%';
      dragging.style.top = y + '%';
      dragging.style.right = 'auto';
      dragging.style.bottom = 'auto';
    };
    const onUp = () => { dragging = null; };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const cleanup = () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      bar.remove();
      document.body.classList.remove('racing', 'btnedit');
      if (!isTouchDevice()) document.body.classList.remove('touch');
      this.editingLayout = false;
      saveSettings();
      onDone();
    };
    bar.querySelector('#btnedit-reset')!.addEventListener('click', () => {
      settings.btnLayout = {};
      this.applyButtonLayout();
    });
    bar.querySelector('#btnedit-done')!.addEventListener('click', cleanup);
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

  /**
   * Multi-touch terpusat: semua jari di-hit-test tiap event, jadi bisa
   * menekan beberapa tombol sekaligus DAN menggeser jempol antar tombol
   * (mis. dari gas ke DRIFT) tanpa harus angkat jari.
   */
  private bindTouchArea() {
    const area = document.getElementById('touch');
    if (!area) return;
    const active = new Map<number, string | null>(); // touch id -> id tombol

    const apply = () => {
      const pressed = new Set(active.values());
      for (const [id, prop] of BUTTON_MAP) {
        const on = pressed.has(id);
        this.touch[prop] = on;
        document.getElementById(id)?.classList.toggle('active', on);
      }
    };
    const hit = (x: number, y: number): string | null => {
      const el = document.elementFromPoint(x, y);
      const btn = el?.closest?.('.tbtn') as HTMLElement | null;
      return btn?.id ?? null;
    };
    const onTouch = (e: TouchEvent) => {
      if (this.editingLayout) return; // sedang mengatur posisi tombol
      if ((e.target as HTMLElement).closest?.('#joystick')) return; // joystick urus sendiri
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (e.type === 'touchend' || e.type === 'touchcancel') active.delete(t.identifier);
        else active.set(t.identifier, hit(t.clientX, t.clientY));
      }
      apply();
    };
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      area.addEventListener(ev, onTouch, { passive: false });
    }
  }

  private bindMouse(id: string, prop: keyof Input['touch']) {
    const el = document.getElementById(id);
    if (!el) return;
    const set = (v: boolean) => () => {
      this.touch[prop] = v;
      el.classList.toggle('active', v);
    };
    el.addEventListener('mousedown', set(true));
    el.addEventListener('mouseup', set(false));
    el.addEventListener('mouseleave', set(false));
  }

  get(): InputState {
    if (!this.enabled) {
      return { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, lookBack: false };
    }
    const k = this.keys;
    let steer = 0;
    let throttle = 0;
    let brake = 0;
    let handbrake = k.has('Space') || this.touch.drift;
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

const BUTTON_MAP: [string, keyof Input['touch']][] = [
  ['btn-left', 'left'],
  ['btn-right', 'right'],
  ['btn-gas', 'gas'],
  ['btn-brake', 'brake'],
  ['btn-nitro', 'nitro'],
  ['btn-drift', 'drift'],
];
