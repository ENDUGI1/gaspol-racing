import { Input, TOUCH_CONTROL_IDS, isTouchDevice } from './input';
import { settings, saveSettings } from '../data/settings';
import { t } from '../core/i18n';

/** Seret tombol sentuh ke posisi favorit; posisi disimpan ke Setelan (persen layar). */
export class ButtonLayoutEditor {
  constructor(private input: Input) {}

  start(onDone: () => void): void {
    this.input.touchSuspended = true;
    document.body.classList.add('touch', 'racing', 'btnedit');
    this.input.applyControlScheme();

    const bar = document.createElement('div');
    bar.id = 'btnedit-bar';
    bar.innerHTML = `<span>${t('btn_layout_hint')}</span>
      <button class="btnedit-reset">${t('btn_reset')}</button>
      <button class="btnedit-done">${t('done_btn')}</button>`;
    document.body.appendChild(bar);

    let dragging: HTMLElement | null = null;
    const onDown = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.('.tbtn, #joystick') as HTMLElement | null;
      if (!el || !TOUCH_CONTROL_IDS.includes(el.id)) return;
      dragging = el;
      e.preventDefault();
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const x = ((e.clientX - dragging.offsetWidth / 2) / window.innerWidth) * 100;
      const y = ((e.clientY - dragging.offsetHeight / 2) / window.innerHeight) * 100;
      settings.btnLayout[dragging.id] = { x: +x.toFixed(1), y: +y.toFixed(1) };
      Object.assign(dragging.style, { left: `${x}%`, top: `${y}%`, right: 'auto', bottom: 'auto' });
    };
    const onUp = () => { dragging = null; };

    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const finish = () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      bar.remove();
      document.body.classList.remove('racing', 'btnedit');
      if (!isTouchDevice()) document.body.classList.remove('touch');
      this.input.touchSuspended = false;
      saveSettings();
      onDone();
    };

    bar.querySelector('.btnedit-reset')!.addEventListener('click', () => {
      settings.btnLayout = {};
      this.input.applyButtonLayout();
    });
    bar.querySelector('.btnedit-done')!.addEventListener('click', finish);
  }
}
