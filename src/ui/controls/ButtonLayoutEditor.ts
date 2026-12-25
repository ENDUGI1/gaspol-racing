import { t } from '../../core/i18n';
import { saveSettings, settings } from '../../data/settings';
import { usingTouch } from './device';
import { layoutKey, type Input } from './Input';
import { TOUCH_CONTROL_IDS } from './TouchControls';

/** Seret tombol sentuh ke posisi favorit; posisi disimpan ke Setelan (persen layar). */
export class ButtonLayoutEditor {
  constructor(private input: Input) {}

  start(onDone: () => void): void {
    const byTouch = usingTouch();
    const midRace = document.body.classList.contains('racing'); // dibuka dari menu Jeda
    this.input.touch.suspended = true;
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
      settings.btnLayout[layoutKey(dragging.id)] = { x: +x.toFixed(1), y: +y.toFixed(1) };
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
      document.body.classList.remove('btnedit');
      if (!midRace) document.body.classList.remove('racing');
      if (!byTouch) document.body.classList.remove('touch');
      this.input.touch.suspended = false;
      saveSettings();
      onDone();
    };

    bar.querySelector('.btnedit-reset')!.addEventListener('click', () => {
      for (const id of TOUCH_CONTROL_IDS) delete settings.btnLayout[layoutKey(id)];
      this.input.applyButtonLayout();
    });
    bar.querySelector('.btnedit-done')!.addEventListener('click', finish);
  }
}
