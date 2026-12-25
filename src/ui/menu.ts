import { baseTrackId, findTrack, reverseTrack, TRACKS } from '../world/tracks';
import { trackDataOf } from '../world/TrackData';
import { medalTargets } from '../data/medals';
import { BOT_PRESETS, CARS, findCar } from '../entities/carPresets';
import { formatClock, formatRupiah, formatTime, escapeHtml } from '../core/format';
import { t } from '../core/i18n';
import { PAINT_SWATCHES } from '../entities/carPaint';
import { choosePaint, paintOf } from '../data/garage';
import { trackLinkUrl, type TrackPoints } from '../core/trackLink';
import { settings, saveSettings } from '../data/settings';
import { progress, saveProgress, stats } from '../data/progress';
import { ACHIEVEMENTS } from '../data/achievements';
import { careerState } from '../data/career';
import { CALENDAR, driverName, nextRound, ROUND_LAPS, seasonTable, startSeason, type Season } from '../data/championship';
import { rivalMood, type RivalNews } from '../data/rivalry';
import { rivalLine } from '../data/rivalLines';
import { BOT_NAMES } from '../core/constants';
import { dailySeed, todayStr, getDailyChallenge } from '../data/daily';
import type { WeatherPlan } from '../world/weather';
import { fetchTop, leaderboardAvailable } from '../services/leaderboard';
import type { Difficulty, RaceMode, RaceOpts, ResultData, Standing, StartStyle, Ticket } from '../game/types';
import { icon, medalIcon, moodIcon, type IconName } from './icons';
import { bindControls, controlsHtml, type ControlsActions } from './controls/controlsView';
import { usingTouch } from './controls/device';
import { TrackEditor } from './TrackEditor';

export type MenuBackdrop = 'race' | 'garage' | 'podium';

/** Dari mana layar kontrol dibuka; menentukan ke mana ia kembali. */
export type ControlsOrigin = 'first' | 'settings' | 'pause';

export interface Dock { width: number; height: number }
const NO_DOCK: Dock = { width: 0, height: 0 };

export interface MenuCallbacks {
  onStart: (trackId: string, carId: string, mode: RaceMode, opts?: RaceOpts) => void;
  /** Balap seri berikutnya di musim kejuaraan. */
  onStartRound: () => void;
  onStartGhost: (trackId: string) => void;
  onPlayCustom: (points: TrackPoints) => void;
  /** Ganti pemandangan di balik menu utama. */
  onBackdrop: (kind: MenuBackdrop) => void;
  onPreviewCar: (carId: string) => void;
  onPhoto: () => void;
  controls: Omit<ControlsActions, 'onEditButtons'>;
  onEditButtons: (from: ControlsOrigin) => void;
  /** Kosong kalau browsernya tidak bisa layar penuh. */
  fullscreen: { active: () => boolean; toggle: () => Promise<void> } | null;
  onResume: () => void;
  onQuit: () => void;
  onReplay: () => void;
  onSettingsChanged: () => void;
}

export class Menu {
  private el = document.getElementById('menu')!;
  private cb: MenuCallbacks;
  visible = false;

  constructor(cb: MenuCallbacks) {
    this.cb = cb;
  }

  hide() {
    this.el.style.display = 'none';
    this.visible = false;
  }

  /** Area layar yang ditutup panel (px): pemandangan 3D digeser ke sisanya. */
  get dock(): Dock {
    return this.visible ? this.panelSize : NO_DOCK;
  }

  private panelSize: Dock = NO_DOCK;
  private lastView = '';

  /** @param view nama layar; panel hanya beranimasi masuk saat layarnya benar-benar berganti */
  private show(html: string, view = '') {
    const still = view !== '' && view === this.lastView && this.visible;
    this.el.innerHTML = `<div class="panel ${view && `view-${view}`} ${still ? 'still' : ''}">${html}</div>`;
    this.el.style.display = 'flex';
    this.visible = true;
    this.lastView = view;
    const panel = this.el.firstElementChild as HTMLElement;
    this.panelSize = { width: panel.offsetWidth, height: panel.offsetHeight };
  }

  showMain() {
    this.cb.onBackdrop('race');
    const daily = getDailyChallenge(dailySeed());
    const done = progress.dailyDone === todayStr();
    this.show(`
      <h1 class="logo painted" aria-label="Gaspol Racing"><span>Gaspol</span><span>Racing</span></h1>
      <nav class="modes">
        ${modeRow('race', t('play_race'), t('desc_race'))}
        ${modeRow('championship', t('play_championship'), t('desc_championship'))}
        ${modeRow('chase', t('play_chase'), t('desc_chase'))}
        ${modeRow('trial', t('play_timetrial'), t('desc_trial'))}
        ${modeRow('drift', t('play_drift'), t('desc_drift'))}
        ${modeRow('rush', t('play_rush'), t('desc_rush'))}
      </nav>
      <button class="ticket ${done ? 'done' : ''}" data-act="daily">
        <b>${t('daily_challenge')}</b>
        <span>${done ? t('daily_done') : t('daily_target', { track: daily.def.name, time: formatTime(daily.targetMs) })}</span>
        ${icon(done ? 'check' : 'flag')}
      </button>
      ${this.linkedTrack ? `<button class="mbtn primary" data-act="custom">${icon('link')}${t('play_custom')}</button>` : ''}
      <div class="subnav">
        ${navItem('garage', 'wrench', t('garage'))}
        ${navItem('career', 'medal', t('career'))}
        ${navItem('scoreboard', 'trophy', t('scoreboard'))}
        ${navItem('stats', 'chart', t('statistics'))}
        ${navItem('editor', 'road', t('editor'))}
        ${navItem('settings', 'gear', t('settings'))}
      </div>
      <div class="credit">© 2026 DREZANTARA, dibuat oleh anfauzan_</div>
    `);
    this.bind({
      trial: () => this.showTracks('trial'),
      race: () => this.showTracks('race'),
      championship: () => this.showSeason(),
      drift: () => this.showTracks('drift'),
      rush: () => this.showTracks('rush'),
      chase: () => this.showTracks('chase'),
      daily: () => this.cb.onStart(daily.def.id, progress.car, 'trial'),
      custom: () => { if (this.linkedTrack) this.cb.onPlayCustom(this.linkedTrack); },
      garage: () => this.showGarage(),
      career: () => this.showCareer(),
      settings: () => this.showSettings(),
      scoreboard: () => this.showScoreboard(TRACKS[0].id),
      stats: () => this.showStats(),
      editor: () => this.showEditor(),
    });
  }

  /** Titik sirkuit dari URL ?track= (di-set main saat boot) */
  linkedTrack: TrackPoints | null = null;

  private reversed = false;

  showTracks(mode: RaceMode) {
    const cards = TRACKS.map((original) => {
      const def = this.reversed ? reverseTrack(original) : original;
      const tp = progress.tracks[def.id] ?? {};
      const targets = medalTargets(trackDataOf(def));
      const info = mode === 'drift'
        ? `<span>${t('drift_best')}: ${tp.bestDrift ? tp.bestDrift.toLocaleString('id') : t('no_record')}</span>`
        : mode === 'rush'
        ? `<span>${t('rush_best')}: ${tp.bestRush ?? t('no_record')}</span>`
        : mode === 'chase'
        ? `<span>${t('chase_best')}: ${tp.bestFine ? formatRupiah(tp.bestFine) : t('no_record')}</span>`
        : `<span>${t('best')}: ${tp.bestMs ? formatTime(tp.bestMs) : t('no_record')} ${tp.medal ? medalIcon(tp.medal) : ''}</span>
           <span class="targets">${(['gold', 'silver', 'bronze'] as const).map((m) => `<span>${medalIcon(m)} ${fmtShort(targets[m])}</span>`).join('')}</span>`;
      return `
        <button class="card track biome-${def.theme.biome}" data-track="${def.id}">
          ${hillSilhouette(def)}
          ${trackOutline(def)}
          <b>${def.name}</b>
          <span>${t('track_' + original.id)}</span>
          <span>${t('climb', { n: String(Math.round(trackDataOf(def).climb)) })}</span>
          ${info}
        </button>`;
    }).join('');
    this.show(`
      <h2 class="painted">${t('pick_track')}</h2>
      <div class="tabs">
        <button class="tab ${this.reversed ? '' : 'on'}" data-act="normal">${t('dir_normal')}</button>
        <button class="tab ${this.reversed ? 'on' : ''}" data-act="reversed">${t('dir_reversed')}</button>
      </div>
      <div class="cards">${cards}</div>
      ${backButton()}
    `, `tracks-${mode}`);
    this.el.querySelectorAll<HTMLElement>('[data-track]').forEach((b) =>
      b.addEventListener('click', () => {
        if (mode === 'race') this.showRaceSetup(b.dataset.track!);
        else this.cb.onStart(b.dataset.track!, progress.car, mode);
      })
    );
    const face = (reversed: boolean) => () => {
      this.reversed = reversed;
      this.showTracks(mode);
    };
    this.bind({ back: () => this.showMain(), normal: face(false), reversed: face(true) });
  }

  /** Layar pengaturan balapan: jumlah lap, kesulitan AI, kualifikasi */
  private raceOpts: RaceOpts = { laps: 3, difficulty: 'med', quali: false, weather: 'dry' };

  showRaceSetup(trackId: string) {
    const o = this.raceOpts;
    const alwaysRains = findTrack(trackId).theme.rain === true;
    this.show(`
      <h2 class="painted">${t('setup_title')}</h2>
      <h3>${t('setup_laps')}</h3>
      <div class="tabs">${[1, 3, 5].map((n) => pill('laps', String(n), `${n} Lap`, o.laps === n)).join('')}</div>
      <h3>${t('setup_diff')}</h3>
      <div class="tabs">
        ${DIFFICULTIES.map((d) => pill('diff', d, t('diff_' + d), o.difficulty === d)).join('')}
      </div>
      ${alwaysRains ? '' : `<h3>${t('setup_weather')}</h3>
      <div class="tabs">${WEATHERS.map((w) => pill('weather', w, icon(WEATHER_ICON[w]) + t('weather_' + w), o.weather === w)).join('')}</div>`}
      <h3>${t('setup_quali')}</h3>
      <div class="tabs">
        ${pill('quali', '1', t('yes'), o.quali)}
        ${pill('quali', '0', t('no'), !o.quali)}
      </div>
      <h3>${t('setup_start')}</h3>
      <div class="tabs">
        ${pill('start', 'grid', t('start_grid'), o.start !== 'rolling')}
        ${pill('start', 'rolling', t('start_rolling'), o.start === 'rolling')}
      </div>
      <button class="mbtn primary go" data-act="go">${t('setup_go')}</button>
      ${backButton()}
    `, 'setup');
    this.bindPills((group, val) => {
      if (group === 'laps') o.laps = parseInt(val);
      if (group === 'diff') o.difficulty = val as Difficulty;
      if (group === 'weather') o.weather = val as WeatherPlan;
      if (group === 'quali') o.quali = val === '1';
      if (group === 'start') o.start = val as StartStyle;
      this.showRaceSetup(trackId);
    });
    this.bind({
      go: () => this.cb.onStart(trackId, progress.car, 'race', { ...o }),
      back: () => this.showTracks('race'),
    });
  }

  /** Kejuaraan: atur musim baru, lanjutkan seri berikutnya, atau rayakan juaranya. */
  showSeason() {
    const { season } = progress;
    if (!season) return this.showSeasonSetup();
    const over = !nextRound(season);
    this.cb.onBackdrop(over ? 'podium' : 'race');
    const table = seasonTable(season);
    const n = String(season.results.length + 1);
    this.show(`
      <h2 class="painted">${t('play_championship')}</h2>
      ${over
        ? `<div class="bigmedal">${icon('trophy', 'medal-gold')}${t('season_champion', { name: escapeHtml(table[0].name) })}</div>`
        : `<div class="note">${t('season_resume', { n, total: String(CALENDAR.length) })}. ${t('setup_diff')}: ${t('diff_' + season.difficulty).toLowerCase()}.</div>`}
      <h3>${t('season_table')}</h3>
      <table class="lb">${table.map((r, i) => `<tr class="${r.you ? 'me' : ''}"><td>${i + 1}</td><td>${escapeHtml(r.name)}</td>
        <td>${r.gained ? `<small>+${r.gained}</small> ` : ''}${r.points} ${t('points_short')}</td></tr>`).join('')}</table>
      ${over ? '' : seasonMoods()}
      ${over ? '' : `<button class="mbtn primary" data-act="race">${t('season_next', { n })}</button>`}
      ${calendarTable(season)}
      <button class="mbtn ${over ? 'primary' : ''}" data-act="fresh">${t('season_new')}</button>
      ${backButton()}
    `);
    this.bind({
      race: () => this.cb.onStartRound(),
      fresh: () => this.showSeasonSetup(),
      back: () => this.showMain(),
    });
  }

  private seasonDifficulty: Difficulty = 'med';

  private showSeasonSetup() {
    this.cb.onBackdrop('race');
    this.show(`
      <h2 class="painted">${t('season_new')}</h2>
      <div class="note">${t('season_intro')}</div>
      ${calendarTable({ difficulty: this.seasonDifficulty, results: [] })}
      <h3>${t('setup_diff')}</h3>
      <div class="tabs">${DIFFICULTIES.map((d) => pill('diff', d, t('diff_' + d), this.seasonDifficulty === d)).join('')}</div>
      <button class="mbtn primary" data-act="go">${t('season_start')}</button>
      ${backButton()}
    `, 'season-setup');
    this.bindPills((_, val) => {
      this.seasonDifficulty = val as Difficulty;
      this.showSeasonSetup();
    });
    this.bind({
      go: () => {
        startSeason(this.seasonDifficulty);
        this.cb.onStartRound();
      },
      back: () => this.showMain(),
    });
  }

  /** Garasi: mobil tampil 3D di ruang pamer, panel ini hanya kendali & spesifikasinya. */
  showGarage(viewId = progress.car) {
    this.cb.onBackdrop('garage');
    this.cb.onPreviewCar(viewId);
    const index = CARS.findIndex((c) => c.id === viewId);
    const car = CARS[index];
    const paint = paintOf(car.id);
    const inUse = progress.car === car.id;
    this.show(`
      <h2 class="painted">${t('garage')}</h2>
      <div class="carousel">
        <button class="mbtn" data-act="prev" aria-label="prev">${icon('left')}</button>
        <b>${car.name}</b>
        <button class="mbtn" data-act="next" aria-label="next">${icon('right')}</button>
      </div>
      <div class="platno">${car.plate ?? ''}</div>
      ${specBar(t('spec_speed'), car.speedMul ?? 1, 0.88, 1.09)}
      ${specBar(t('spec_power'), car.engineMul, 0.8, 1.25)}
      ${specBar(t('spec_grip'), car.gripMul, 0.8, 1.17)}
      ${specBar(t('spec_drift'), car.driftMul ?? 1, 0.6, 1.3)}
      ${specBar(t('spec_offroad'), car.grassImmune ? 1 : 0.25, 0, 1)}
      <h3>${t('paint')}</h3>
      <div class="paints">${PAINT_SWATCHES.map((c) => {
        const hex = `#${c.toString(16).padStart(6, '0')}`;
        return `<button data-paint="${c}" class="${c === paint ? 'on' : ''}" style="background:${hex}" aria-label="${hex}"></button>`;
      }).join('')}</div>
      <button class="mbtn ${inUse ? '' : 'primary'}" data-act="use">${inUse ? icon('check') + t('in_use') : t('drive_this')}</button>
      ${backButton()}
    `, 'garage');
    this.el.querySelectorAll<HTMLElement>('[data-paint]').forEach((b) =>
      b.addEventListener('click', () => {
        choosePaint(car.id, Number(b.dataset.paint));
        this.showGarage(car.id);
      })
    );
    const step = (d: number) => this.showGarage(CARS[(index + d + CARS.length) % CARS.length].id);
    this.bind({
      prev: () => step(-1),
      next: () => step(1),
      use: () => {
        progress.car = car.id;
        saveProgress();
        this.showGarage(car.id);
      },
      back: () => this.showMain(),
    });
  }

  showCareer() {
    const c = careerState();
    const licLabel = c.license === 'none' ? t('lic_none') : t('lic_' + c.license);
    const tierHtml = c.tiers.map((tier) => `
      <h3>${t('lic_' + tier.id)} ${tier.done ? icon('check') : ''}</h3>
      <table class="lb">${tier.items.map((it) =>
        `<tr class="${it.done ? 'good' : ''}"><td>${t(it.key)}</td><td>${it.done ? icon('check') : ''}</td></tr>`).join('')}
      </table>`).join('');
    this.show(`
      <h2 class="painted">${t('career')}</h2>
      <div class="note"><b>${t('license')}:</b> ${licLabel}</div>
      ${tierHtml}
      ${backButton()}
    `);
    this.bind({ back: () => this.showMain() });
  }

  /** Track editor: gambar titik kontrol di kanvas, main, atau bagikan via link. */
  private editor = new TrackEditor();

  showEditor() {
    this.show(`
      <h2 class="painted">${t('editor')}</h2>
      <div class="note">${t('ed_hint')}. ${t('ed_drag_hint')}</div>
      <canvas id="ed-canvas" class="editor-canvas" width="380" height="300"></canvas>
      <div id="ed-warn" class="editor-warn">${t('ed_too_close')}</div>
      <div class="mrow">
        <button class="mbtn" data-act="undo">${icon('undo')}${t('ed_undo')}</button>
        <button class="mbtn" data-act="clear">${icon('trash')}${t('ed_clear')}</button>
      </div>
      <div class="mrow">
        <button class="mbtn primary" data-act="play">${icon('play')}${t('ed_play')}</button>
        <button class="mbtn" data-act="share">${icon('link')}${t('ed_share')}</button>
      </div>
      ${backButton()}
    `);
    const warn = this.el.querySelector<HTMLElement>('#ed-warn')!;
    const playBtn = this.el.querySelector<HTMLElement>('[data-act="play"]')!;
    const shareBtn = this.el.querySelector<HTMLElement>('[data-act="share"]')!;
    this.editor.mount(this.el.querySelector<HTMLCanvasElement>('#ed-canvas')!, ({ ready, tooClose }) => {
      warn.style.display = tooClose ? 'block' : 'none';
      playBtn.classList.toggle('disabled', !ready);
      shareBtn.classList.toggle('disabled', !ready);
    });

    this.bind({
      undo: () => this.editor.undo(),
      clear: () => this.editor.clear(),
      play: () => { if (this.editor.status.ready) this.cb.onPlayCustom(this.editor.worldPoints()); },
      share: () => {
        if (!this.editor.status.ready) return;
        void navigator.clipboard?.writeText(trackLinkUrl(this.editor.worldPoints())).then(() => {
          shareBtn.textContent = t('ed_copied');
        });
      },
      back: () => this.showMain(),
    });
  }

  showSettings() {
    this.show(`
      <h2 class="painted">${t('settings')}</h2>
      <label>${t('set_name')} <input id="s-name" maxlength="20" value="${escapeHtml(settings.playerName)}" /></label>
      <label>${t('set_quality')}
        <select id="s-quality">
          <option value="high" ${settings.quality === 'high' ? 'selected' : ''}>${t('q_high')}</option>
          <option value="low" ${settings.quality === 'low' ? 'selected' : ''}>${t('q_low')}</option>
        </select>
      </label>
      <label>${t('set_music')} <input id="s-music" type="range" min="0" max="1" step="0.05" value="${settings.music}" /></label>
      <label>${t('set_sfx')} <input id="s-sfx" type="range" min="0" max="1" step="0.05" value="${settings.sfx}" /></label>
      <label>${t('set_lang')}
        <select id="s-lang">
          <option value="id" ${settings.lang === 'id' ? 'selected' : ''}>Indonesia</option>
          <option value="en" ${settings.lang === 'en' ? 'selected' : ''}>English</option>
        </select>
      </label>
      <label class="chk"><input id="s-fx" type="checkbox" ${settings.reduceFx ? 'checked' : ''} /> ${t('set_reduce_fx')}</label>
      <label class="chk"><input id="s-banter" type="checkbox" ${settings.banter ? 'checked' : ''} /> ${t('set_banter')}</label>
      <button class="mbtn" data-act="controls">${icon(controlIcon())}${t('set_controls')}</button>
      ${this.fullscreenButton()}
      ${backButton()}
    `);
    const on = (id: string, ev: string, fn: (el: HTMLInputElement) => void) => {
      const el = this.el.querySelector<HTMLInputElement>('#' + id)!;
      el.addEventListener(ev, () => { fn(el); saveSettings(); this.cb.onSettingsChanged(); });
    };
    on('s-name', 'change', (el) => { settings.playerName = el.value.trim(); });
    on('s-quality', 'change', (el) => { settings.quality = el.value as 'high' | 'low'; });
    on('s-music', 'input', (el) => { settings.music = parseFloat(el.value); });
    on('s-sfx', 'input', (el) => { settings.sfx = parseFloat(el.value); });
    on('s-lang', 'change', (el) => { settings.lang = el.value as 'id' | 'en'; this.showSettings(); });
    on('s-fx', 'change', (el) => { settings.reduceFx = el.checked; });
    on('s-banter', 'change', (el) => { settings.banter = el.checked; });
    this.bind({
      back: () => this.showMain(),
      controls: () => this.showControls('settings'),
      fullscreen: () => this.toggleFullscreen(() => this.showSettings()),
    });
  }

  /** Cara menyetir di HP. Ditawarkan sekali di awal, lalu selalu bisa dibuka dari Setelan dan Jeda. */
  showControls(from: ControlsOrigin) {
    const first = from === 'first';
    settings.controlsChosen = true;
    saveSettings();
    this.show(`
      <h2 class="painted">${t(first ? 'controls_first' : 'set_controls')}</h2>
      ${controlsHtml(first)}
      ${first ? `<button class="mbtn primary go" data-act="back">${t('setup_go')}</button>` : backButton()}
    `, 'controls');
    bindControls(this.el, { ...this.cb.controls, onEditButtons: () => this.cb.onEditButtons(from) }, () => this.showControls(from));
    this.bind({
      back: () => {
        if (from === 'pause') this.showPause();
        else if (from === 'settings') this.showSettings();
        else this.showMain();
      },
    });
  }

  private fullscreenButton(): string {
    const { fullscreen } = this.cb;
    return fullscreen ? `<button class="mbtn" data-act="fullscreen">${icon('expand')}${t(fullscreen.active() ? 'fullscreen_exit' : 'fullscreen')}</button>` : '';
  }

  private toggleFullscreen(redraw: () => void): void {
    void this.cb.fullscreen?.toggle().finally(() => { saveSettings(); redraw(); });
  }

  showScoreboard(trackId: string) {
    const original = findTrack(baseTrackId(trackId));
    const mirrored = reverseTrack(original);
    const reversed = trackId === mirrored.id;
    const tab = (id: string, label: string) =>
      `<button class="tab ${id === trackId ? 'on' : ''}" data-tab="${id}">${label}</button>`;
    const tabs = TRACKS.map((d) => tab(reversed ? reverseTrack(d).id : d.id, d.name)).join('');
    const directions = tab(original.id, t('dir_normal')) + tab(mirrored.id, t('dir_reversed'));
    const tp = progress.tracks[trackId] ?? {};
    const localRow = tp.bestMs
      ? `<tr><td>1</td><td>${escapeHtml(settings.playerName || t('you'))}</td><td>${formatTime(tp.bestMs)}</td></tr>`
      : `<tr><td colspan="3">${t('lb_empty')}</td></tr>`;
    this.show(`
      <h2 class="painted">${t('scoreboard')}</h2>
      <div class="tabs">${tabs}</div>
      <div class="tabs">${directions}</div>
      <h3>${t('lb_local')}</h3>
      <table class="lb">${localRow}</table>
      <h3>${t('lb_global')}</h3>
      <div id="lb-global"><i>${leaderboardAvailable() ? '...' : t('lb_offline')}</i></div>
      ${leaderboardAvailable() ? `<button class="mbtn primary" data-act="ghost">${icon('ghost')}${t('ghost_record')}</button>` : ''}
      ${backButton()}
    `);
    this.el.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => this.showScoreboard(b.dataset.tab!))
    );
    this.bind({
      back: () => this.showMain(),
      ghost: () => this.cb.onStartGhost(trackId),
    });
    if (leaderboardAvailable()) {
      fetchTop(trackId).then((rows) => {
        const target = this.el.querySelector('#lb-global');
        if (!target) return;
        target.innerHTML = rows.length
          ? `<table class="lb">${rows.map((r, i) =>
              `<tr><td>${i + 1}</td><td>${escapeHtml(r.name)}</td><td>${formatTime(r.ms)}</td></tr>`).join('')}</table>`
          : `<i>${t('lb_empty')}</i>`;
      }).catch(() => {
        const target = this.el.querySelector('#lb-global');
        if (target) target.innerHTML = `<i>${t('lb_offline')}</i>`;
      });
    }
  }

  showStats() {
    const rows = [
      [t('stat_distance'), `${(stats.distanceM / 1000).toFixed(1)} km`],
      [t('stat_laps'), String(stats.laps)],
      [t('stat_playtime'), `${Math.floor(stats.playMs / 3600000)}j ${Math.floor((stats.playMs % 3600000) / 60000)}m`],
      [t('stat_topspeed'), `${Math.round(stats.topSpeedKmh)} km/h`],
      [t('stat_races_won'), String(stats.racesWon)],
      [t('stat_titles'), String(stats.titles)],
    ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
    const duels = BOT_NAMES.map((name, i) => {
      const duel = stats.duels[`bot${i}`];
      return `<tr><td>${name}</td><td><small>${t(`trait_${name}`)}</small>${rivalMoodLine(i)}</td><td>${duel ? `${duel.won} - ${duel.lost}` : '-'}</td></tr>`;
    }).join('');
    const achs = ACHIEVEMENTS.map((a) => {
      const has = progress.achievements.includes(a.id);
      return `<div class="ach ${has ? 'on' : ''}" title="${t('ach_' + a.id)}">${icon(a.icon)}<span>${t('ach_' + a.id)}</span></div>`;
    }).join('');
    this.show(`
      <h2 class="painted">${t('statistics')}</h2>
      <table class="lb">${rows}</table>
      <h3>${t('stat_duels')}</h3><table class="lb">${duels}</table>
      <h3>${t('achievements_title')} (${progress.achievements.length}/${ACHIEVEMENTS.length})</h3>
      <div class="achs">${achs}</div>
      ${backButton()}
    `);
    this.bind({ back: () => this.showMain() });
  }

  /** @param replayable ada momen yang bisa diputar ulang */
  showResults(d: ResultData, replayable = false) {
    const def = findTrack(d.trackId);
    const { headline, body } = resultView(d);
    this.show(`
      <div class="verdict painted ${headline.length > 8 ? 'long' : ''}">${headline}<small>${def.name}</small></div>
      ${d.newRecord ? `<div class="bigmedal">${icon('star')}${t('new_record')}</div>` : ''}
      ${d.medal ? `<div class="bigmedal">${medalIcon(d.medal)}${t(`medal_${d.medal}`)}</div>` : ''}
      ${body}
      ${d.rivalNews?.length ? rivalNewsCard(d.rivalNews) : ''}
      ${replayable ? `<button class="mbtn" data-act="replay">${icon('play')}${t('replay')}</button>` : ''}
      <div class="mrow">
        ${d.championship
          ? `<button class="mbtn primary" data-act="season">${t('season_continue')}</button>`
          : `<button class="mbtn primary" data-act="retry">${icon('reset')}${t('retry')}</button>
             <button class="mbtn" data-act="menu">${icon('home')}${t('to_menu')}</button>`}
      </div>
    `);
    this.bind({
      retry: () => this.cb.onStart(d.trackId, progress.car, d.mode, d.mode === 'race' ? { ...this.raceOpts } : undefined),
      replay: () => this.cb.onReplay(),
      season: () => { this.cb.onQuit(); this.showSeason(); },
      menu: () => { this.cb.onQuit(); this.showMain(); },
    });
  }

  showPause() {
    this.show(`
      <h2 class="painted">${t('paused')}</h2>
      <button class="mbtn primary" data-act="resume">${icon('play')}${t('resume')}</button>
      ${usingTouch() ? `<button class="mbtn" data-act="controls">${icon(controlIcon())}${t('set_controls')}</button>` : ''}
      <button class="mbtn" data-act="photo">${icon('photo')}${t('photo')}</button>
      ${this.fullscreenButton()}
      <button class="mbtn" data-act="menu">${icon('home')}${t('to_menu')}</button>
    `);
    this.bind({
      resume: () => this.cb.onResume(),
      photo: () => this.cb.onPhoto(),
      controls: () => this.showControls('pause'),
      fullscreen: () => this.toggleFullscreen(() => this.showPause()),
      menu: () => { this.cb.onQuit(); this.showMain(); },
    });
  }

  private bindPills(onPick: (group: string, value: string) => void) {
    this.el.querySelectorAll<HTMLElement>('[data-pill]').forEach((b) =>
      b.addEventListener('click', () => {
        const [group, value] = b.dataset.pill!.split(':');
        onPick(group, value);
      })
    );
  }

  private bind(actions: Record<string, () => void>) {
    this.el.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => {
      const act = b.dataset.act!;
      if (actions[act]) b.addEventListener('click', actions[act]);
    });
  }
}

const DIFFICULTIES: Difficulty[] = ['easy', 'med', 'hard'];
const WEATHERS: WeatherPlan[] = ['dry', 'dynamic', 'rain'];
const WEATHER_ICON: Record<WeatherPlan, IconName> = { dry: 'sun', dynamic: 'clouds', rain: 'rain' };

const pill = (group: string, val: string, label: string, on: boolean) =>
  `<button class="tab ${on ? 'on' : ''}" data-pill="${group}:${val}">${label}</button>`;

const rivalColor = (rival: number) => `#${BOT_PRESETS[rival].color.toString(16).padStart(6, '0')}`;

/** Suasana hati seorang lawan terhadap pemain; kosong kalau biasa saja. */
function rivalMoodLine(rival: number): string {
  const mood = rivalMood(rival);
  return mood === 'calm' ? '' : `<small class="mood">${moodIcon(mood)}${t(`mood_${mood}`)}</small>`;
}

const rivalRow = (rival: number, body: string) => `<li style="--who:${rivalColor(rival)}"><b>${BOT_NAMES[rival]}</b>${body}</li>`;

/** Sesudah balapan: apa kata mereka, dan akibatnya di balapan berikutnya. */
function rivalNewsCard(news: RivalNews[]): string {
  return `<section class="rival-news"><h3>${t('rivals_next')}</h3><ul class="rivals">${news.map(({ rival, memory }) =>
    rivalRow(rival, `<p>${rivalLine(BOT_NAMES[rival], memory, 'after')}</p>${rivalMoodLine(rival) || `<small>${t('mood_calm')}</small>`}`)).join('')}</ul></section>`;
}

/** Sebelum seri berikutnya: siapa saja yang membawa perasaan dari seri lalu. */
function seasonMoods(): string {
  const rows = BOT_NAMES.map((_, i) => ({ i, line: rivalMoodLine(i) })).filter((r) => r.line);
  return rows.length ? `<h3>${t('rivals_mood')}</h3><ul class="rivals">${rows.map((r) => rivalRow(r.i, r.line)).join('')}</ul>` : '';
}

/** Kalender musim: seri yang sudah lewat menampilkan pemenangnya. */
function calendarTable(season: Season): string {
  return `<table class="lb">${CALENDAR.map((round, i) => {
    const winner = season.results[i]?.[0];
    const next = i === season.results.length && i > 0;
    return `<tr class="${next ? 'me' : ''}"><td>${i + 1}</td><td>${icon(WEATHER_ICON[round.weather])} ${findTrack(round.trackId).name}${round.start === 'rolling' ? ` <small>${t('start_rolling_round')}</small>` : ''}</td>
      <td>${winner ? `${medalIcon('gold')} ${escapeHtml(driverName(winner))}` : `${ROUND_LAPS} ${t('lap')}`}</td></tr>`;
  }).join('')}</table>`;
}

/** Pemenang: waktu total. Lainnya: selisih ke pemenang. */
function gapLabel(gap: Standing['gap'], place: number): string {
  if (gap.laps > 0) return `+${gap.laps} ${t('lap')}`;
  return place === 0 ? formatTime(gap.ms) : `+${(gap.ms / 1000).toFixed(1)}s`;
}

const navItem = (act: string, name: IconName, label: string) => `<button data-act="${act}">${icon(name)}${label}</button>`;
const controlIcon = (): IconName => ({ tilt: 'tilt', buttons: 'buttons', joystick: 'stick' } as const)[settings.controls];
const backButton = () => `<button class="mbtn" data-act="back">${icon('left')}${t('back')}</button>`;

/** Judul besar + rincian layar hasil, sesuai mode yang baru selesai. */
function resultView(d: ResultData): { headline: string; body: string } {
  if (d.mode === 'drift') {
    return {
      headline: `${t('grade')} ${d.driftGrade ?? '-'}`,
      body: resultTable([[t('drift_score'), (d.driftScore ?? 0).toLocaleString('id')], [t('drift_best'), (d.driftBest ?? 0).toLocaleString('id')]]),
    };
  }
  if (d.mode === 'rush') {
    return { headline: `${d.rushGates ?? 0} ${t('rush_gates')}`, body: resultTable([[t('rush_best'), String(d.rushBest ?? 0)]]) };
  }
  if (d.ticket) {
    return { headline: t(d.ticket.escaped ? 'chase_escaped' : 'chase_caught'), body: ticketSlip(d.ticket, findTrack(d.trackId).name) };
  }
  if (d.mode === 'race' && d.standings) {
    const place = d.standings.findIndex((s) => s.you) + 1;
    return {
      headline: place <= 3 ? t('place', { n: String(place) }) : t('results'),
      body: `<table class="lb">${d.standings.map((s, i) =>
        `<tr class="${s.you ? 'me' : ''}"><td>${i + 1}</td><td>${escapeHtml(s.name)}</td><td>${gapLabel(s.gap, i)}</td></tr>`).join('')}</table>`,
    };
  }
  const best = Math.min(...d.lapTimes);
  return {
    headline: t('results'),
    body: `<table class="lb">${d.lapTimes.map((ms, i) => {
      const delta = ms - best;
      return `<tr class="${delta === 0 ? 'good' : ''}"><td>${t('lap')} ${i + 1}</td><td>${formatTime(ms)}</td>`
        + `<td>${delta === 0 ? icon('star') : `+${(delta / 1000).toFixed(3)}`}</td></tr>`;
    }).join('')}</table>`,
  };
}

/** Surat tilang: rincian pelanggaran selama kabur, dicap sesuai nasib pemain. */
function ticketSlip(ticket: Ticket, place: string): string {
  const car = findCar(progress.car);
  const times = (count: number) => (count > 1 ? ` (${count}x)` : '');
  return `
    <div class="tilang">
      <h3>${t('ticket_title')}</h3>
      <dl>
        <dt>${t('ticket_car')}</dt><dd>${car.name}, ${car.plate ?? ''}</dd>
        <dt>${t('ticket_place')}</dt><dd>${place}</dd>
        <dt>${t('ticket_time')}</dt><dd>${t('ticket_time_value', { time: formatClock(ticket.seconds), n: String(ticket.level) })}</dd>
      </dl>
      <table>
        ${ticket.lines.map((l) => `<tr><td>${t(`fine_${l.violation}`)}${times(l.count)}</td><td>${formatRupiah(l.amount)}</td></tr>`).join('')}
        <tr class="total"><td>${t('ticket_total')}</td><td>${formatRupiah(ticket.total)}</td></tr>
      </table>
      <div class="stamp ${ticket.escaped ? 'free' : ''}">${t(ticket.escaped ? 'ticket_stamp_free' : 'ticket_stamp_caught')}</div>
    </div>
    ${ticket.best > ticket.total ? resultTable([[t('chase_best'), formatRupiah(ticket.best)]]) : ''}`;
}

function resultTable(rows: [string, string][]): string {
  return `<table class="lb">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
}

function modeRow(act: string, title: string, desc: string): string {
  return `<button class="mode" data-act="${act}"><b>${title}</b><span>${desc}</span></button>`;
}

/** Denah sirkuit sebagai SVG kecil, digambar dari titik lintasan aslinya. */
function trackOutline(def: (typeof TRACKS)[number]): string {
  const pts = trackDataOf(def).samples.filter((_, i) => i % 6 === 0);
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  const [minX, minZ] = [Math.min(...xs), Math.min(...zs)];
  const pad = 16;
  const w = Math.max(...xs) - minX + pad * 2;
  const h = Math.max(...zs) - minZ + pad * 2;
  const at = (p: { x: number; z: number }) => `${(p.x - minX + pad).toFixed(0)} ${(p.z - minZ + pad).toFixed(0)}`;
  return `<svg class="outline" viewBox="0 0 ${w.toFixed(0)} ${h.toFixed(0)}" aria-hidden="true">
    <path d="M${pts.map(at).join('L')}Z"/><circle cx="${at(pts[0]).split(' ')[0]}" cy="${at(pts[0]).split(' ')[1]}" r="9"/></svg>`;
}

/** Penampang naik-turun satu lap di kaki kartu; skalanya sama untuk semua sirkuit supaya bisa dibandingkan. */
function hillSilhouette(def: (typeof TRACKS)[number]): string {
  const FULL_SCALE_M = 14;
  const heights = trackDataOf(def).samples.filter((_, i) => i % 8 === 0).map((p) => p.y);
  const points = [...heights, heights[0]].map((y, i) => `${i} ${(FULL_SCALE_M + 1 - y).toFixed(1)}`);
  const end = heights.length;
  return `<svg class="hills" viewBox="0 0 ${end} ${FULL_SCALE_M + 2}" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 ${FULL_SCALE_M + 2}L${points.join('L')}L${end} ${FULL_SCALE_M + 2}Z"/></svg>`;
}

function specBar(label: string, value: number, min: number, max: number): string {
  const pct = Math.round(Math.max(0.06, Math.min(1, (value - min) / (max - min))) * 100);
  return `<div class="spec"><span>${label}</span><i><u style="width:${pct}%"></u></i></div>`;
}

function fmtShort(ms: number): string {
  return (ms / 1000).toFixed(1) + 's';
}
