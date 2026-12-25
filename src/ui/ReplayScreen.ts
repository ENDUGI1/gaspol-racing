import { formatDecimal } from '../core/format';
import { t } from '../core/i18n';
import { rivalName, type Moment } from '../game/replay/Highlights';
import { icon } from './icons';

export interface ReplayActions {
  onNext: () => void;
  onSave: () => void;
  onExit: () => void;
}

/** Bingkai tayangan ulang: judul momen, penanda klip, dan tombol. */
export class ReplayScreen {
  private readonly title = document.getElementById('replay-title')!;
  private readonly ticks = document.getElementById('replay-ticks')!;
  private readonly next = document.getElementById('replay-next')!;
  private readonly save = document.getElementById('replay-save') as HTMLButtonElement;
  private readonly exit = document.getElementById('replay-exit')!;
  private open = false;

  constructor(private readonly actions: ReplayActions) {
    this.next.addEventListener('click', () => actions.onNext());
    this.save.addEventListener('click', () => actions.onSave());
    this.exit.addEventListener('click', () => actions.onExit());
    window.addEventListener('keydown', (e) => {
      if (!this.open || e.repeat) return;
      if (e.code === 'Escape') this.actions.onExit();
      if (e.code === 'ArrowRight') this.actions.onNext();
    });
  }

  show(clips: number, canSave: boolean): void {
    this.open = true;
    document.body.classList.add('replay');
    this.ticks.innerHTML = '<i></i>'.repeat(clips);
    this.next.innerHTML = `${t('replay_next')}${icon('right')}`;
    this.exit.textContent = t('replay_exit');
    this.save.hidden = !canSave;
    this.setSaving(false);
    this.next.focus({ preventScroll: true });
  }

  setSaving(on: boolean): void {
    this.save.disabled = on;
    this.next.hidden = on;
    this.save.innerHTML = on ? t('replay_saving') : `${icon('photo')}${t('replay_save')}`;
  }

  clip(moment: Moment, index: number): void {
    this.title.textContent = t(`moment_${moment.kind}`, { name: rivalName(moment), s: formatDecimal(moment.seconds ?? 0) });
    [...this.ticks.children].forEach((tick, i) => tick.classList.toggle('on', i <= index));
  }

  hide(): void {
    this.open = false;
    document.body.classList.remove('replay');
  }
}
