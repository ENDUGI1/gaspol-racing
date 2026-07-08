export interface InputState {
  throttle: number;   // 0..1
  brake: number;      // 0..1
  steer: number;      // -1 (kanan) .. 1 (kiri)
  handbrake: boolean;
}

export class Input {
  private keys = new Set<string>();
  private touch = { left: false, right: false, gas: false, brake: false };

  constructor(onReset: () => void) {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyR') onReset();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    document.getElementById('btn-reset')!.addEventListener('click', onReset);

    // Kontrol sentuh untuk HP
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      document.body.classList.add('touch');
      this.bindTouch('btn-left', 'left');
      this.bindTouch('btn-right', 'right');
      this.bindTouch('btn-gas', 'gas');
      this.bindTouch('btn-brake', 'brake');
    }
  }

  private bindTouch(id: string, prop: keyof Input['touch']) {
    const el = document.getElementById(id)!;
    const set = (v: boolean) => (e: Event) => {
      e.preventDefault();
      this.touch[prop] = v;
      el.classList.toggle('active', v);
    };
    el.addEventListener('touchstart', set(true), { passive: false });
    el.addEventListener('touchend', set(false));
    el.addEventListener('touchcancel', set(false));
  }

  get(): InputState {
    const k = this.keys;
    let steer = 0;
    if (k.has('ArrowLeft') || k.has('KeyA') || this.touch.left) steer += 1;
    if (k.has('ArrowRight') || k.has('KeyD') || this.touch.right) steer -= 1;

    return {
      throttle: k.has('ArrowUp') || k.has('KeyW') || this.touch.gas ? 1 : 0,
      brake: k.has('ArrowDown') || k.has('KeyS') || this.touch.brake ? 1 : 0,
      steer,
      handbrake: k.has('Space'),
    };
  }
}
