import { t } from '../../core/i18n';
import { saveSettings, settings, type Settings } from '../../data/settings';
import { icon, type IconName } from '../icons';
import { isIphoneBrowser } from './device';

type Scheme = Settings['controls'];

export interface ControlsActions {
  onChanged(): void;
  onCenter(): void;
  onEditButtons(): void;
  /** Dipanggil di dalam ketukan: izin sensor iOS harus diminta di situ. */
  onSchemePicked(): void;
}

const SCHEMES: [scheme: Scheme, icon: IconName][] = [['tilt', 'tilt'], ['buttons', 'buttons'], ['joystick', 'stick']];

/**
 * Isi layar kontrol HP: tiga cara menyetir, lalu penyesuaian yang relevan untuk pilihannya.
 * @param brief perkenalan pertama: cukup pilih, penyesuaian halusnya nanti
 */
export function controlsHtml(brief: boolean): string {
  const { controls } = settings;
  return `
    <div class="schemes">
      ${SCHEMES.map(([scheme, glyph]) => `
        <button data-scheme="${scheme}" aria-pressed="${scheme === controls}">
          ${icon(glyph)}<b>${t(`ctrl_${scheme}`)}</b><span>${t(`ctrl_${scheme}_hint`)}</span>
        </button>`).join('')}
    </div>
    ${controls === 'tilt' && !brief ? `
      <label>${t('tilt_sensitivity')} <input id="c-tilt" type="range" min="0" max="1" step="0.05" value="${settings.tiltSensitivity}" /></label>
      <button class="mbtn" data-control="center">${icon('target')}${t('tilt_center')}</button>` : ''}
    <label class="chk"><input id="c-gas" type="checkbox" ${settings.autoGas ? 'checked' : ''} /> ${t('auto_gas')}</label>
    ${brief ? '' : `<label>${t('touch_size')} <input id="c-size" type="range" min="0.8" max="1.3" step="0.05" value="${settings.touchSize}" /></label>
    <button class="mbtn" data-control="layout">${icon('move')}${t('btn_layout')}</button>`}
    ${isIphoneBrowser() ? `<div class="note">${t('iphone_fullscreen')}</div>` : ''}`;
}

/** @param redraw gambar ulang layar setelah skema berganti */
export function bindControls(root: HTMLElement, actions: ControlsActions, redraw: () => void): void {
  const changed = () => { saveSettings(); actions.onChanged(); };
  root.querySelectorAll<HTMLElement>('[data-scheme]').forEach((button) => button.addEventListener('click', () => {
    settings.controls = button.dataset.scheme as Scheme;
    changed();
    actions.onSchemePicked();
    redraw();
    root.querySelector<HTMLElement>(`[data-scheme="${settings.controls}"]`)?.focus({ preventScroll: true });
  }));
  const on = (id: string, event: string, apply: (el: HTMLInputElement) => void) => {
    const el = root.querySelector<HTMLInputElement>(`#${id}`);
    el?.addEventListener(event, () => { apply(el); changed(); });
  };
  on('c-tilt', 'input', (el) => { settings.tiltSensitivity = Number(el.value); });
  on('c-size', 'input', (el) => { settings.touchSize = Number(el.value); });
  on('c-gas', 'change', (el) => { settings.autoGas = el.checked; });
  root.querySelector('[data-control="center"]')?.addEventListener('click', actions.onCenter);
  root.querySelector('[data-control="layout"]')?.addEventListener('click', actions.onEditButtons);
}
