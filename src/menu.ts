import { TRACKS, medalTargets, trackDataOf, getDailyChallenge, TrackDef } from './track';
import { CARS } from './car';
import { formatTime } from './lap';
import {
  settings, saveSettings, progress, saveProgress, stats, ACHIEVEMENTS, t,
  dailySeed, todayStr,
} from './config';
import { fetchTop, leaderboardAvailable } from './leaderboard';
import { Input } from './input';

export type RaceMode = 'trial' | 'race' | 'drift';

export interface ResultData {
  mode: RaceMode;
  trackId: string;
  lapTimes: number[];
  newRecord: boolean;
  medal: 'gold' | 'silver' | 'bronze' | null;
  standings?: { name: string; you: boolean; finished: boolean }[];
  playerWon?: boolean;
  driftScore?: number;
  driftGrade?: string;
  driftBest?: number;
}

export interface MenuCallbacks {
  onStart: (trackId: string, carId: string, mode: RaceMode) => void;
  onStartGhost: (trackId: string) => void;
  onResume: () => void;
  onQuit: () => void;
  onSettingsChanged: () => void;
}

const MEDAL_ICON = { gold: '🥇', silver: '🥈', bronze: '🥉' } as const;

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

  private show(html: string) {
    this.el.innerHTML = `<div class="panel">${html}</div>`;
    this.el.style.display = 'flex';
    this.visible = true;
  }

  showMain() {
    const daily = getDailyChallenge(dailySeed());
    const done = progress.dailyDone === todayStr();
    this.show(`
      <h1 class="logo">GASPOL RACING</h1>
      <div class="daily ${done ? 'done' : ''}">
        <b>🔥 ${t('daily_challenge')}</b><br />
        ${done ? t('daily_done') : t('daily_target', { track: daily.def.name, time: formatTime(daily.targetMs) })}
      </div>
      <button class="mbtn primary" data-act="trial">🏁 ${t('play_timetrial')}</button>
      <button class="mbtn primary" data-act="race">🏆 ${t('play_race')}</button>
      <button class="mbtn primary" data-act="drift">💨 ${t('play_drift')}</button>
      <div class="mrow">
        <button class="mbtn" data-act="garage">🚗 ${t('garage')}</button>
        <button class="mbtn" data-act="settings">⚙️ ${t('settings')}</button>
      </div>
      <div class="mrow">
        <button class="mbtn" data-act="scoreboard">🏅 ${t('scoreboard')}</button>
        <button class="mbtn" data-act="stats">📊 ${t('statistics')}</button>
      </div>
    `);
    this.bind({
      trial: () => this.showTracks('trial'),
      race: () => this.showTracks('race'),
      drift: () => this.showTracks('drift'),
      garage: () => this.showGarage(),
      settings: () => this.showSettings(),
      scoreboard: () => this.showScoreboard(TRACKS[0].id),
      stats: () => this.showStats(),
    });
  }

  showTracks(mode: RaceMode) {
    const cards = TRACKS.map((def) => {
      const tp = progress.tracks[def.id] ?? {};
      const targets = medalTargets(trackDataOf(def));
      const info = mode === 'drift'
        ? `<span>${t('drift_best')}: ${tp.bestDrift ? tp.bestDrift.toLocaleString('id') : t('no_record')}</span>`
        : `<span>${t('best')}: ${tp.bestMs ? formatTime(tp.bestMs) : t('no_record')} ${tp.medal ? MEDAL_ICON[tp.medal] : ''}</span>
           <span class="targets">🥇${fmtShort(targets.gold)} 🥈${fmtShort(targets.silver)} 🥉${fmtShort(targets.bronze)}</span>`;
      return `
        <button class="card" data-track="${def.id}">
          <b>${def.name}</b>
          ${info}
        </button>`;
    }).join('');
    this.show(`
      <h2>${t('pick_track')}</h2>
      <div class="cards">${cards}</div>
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    this.el.querySelectorAll<HTMLElement>('[data-track]').forEach((b) =>
      b.addEventListener('click', () => this.cb.onStart(b.dataset.track!, progress.car, mode))
    );
    this.bind({ back: () => this.showMain() });
  }

  showGarage() {
    const cards = CARS.map((c) => `
      <button class="card ${progress.car === c.id ? 'selected' : ''}" data-car="${c.id}">
        <span class="swatch" style="background:#${c.color.toString(16).padStart(6, '0')}"></span>
        <b>${c.name}</b>
        <span>⚡ ${bar(c.engineMul, 0.9, 1.15)} &nbsp; 🛞 ${bar(c.gripMul, 0.8, 1.2)}</span>
      </button>`).join('');
    this.show(`
      <h2>${t('pick_car')}</h2>
      <div class="cards">${cards}</div>
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    this.el.querySelectorAll<HTMLElement>('[data-car]').forEach((b) =>
      b.addEventListener('click', () => {
        progress.car = b.dataset.car!;
        saveProgress();
        this.showGarage();
      })
    );
    this.bind({ back: () => this.showMain() });
  }

  showSettings() {
    this.show(`
      <h2>${t('settings')}</h2>
      <label>${t('set_name')} <input id="s-name" maxlength="20" value="${escapeHtml(settings.playerName)}" /></label>
      <label>${t('set_controls')}
        <select id="s-controls">
          <option value="buttons" ${settings.controls === 'buttons' ? 'selected' : ''}>${t('ctrl_buttons')}</option>
          <option value="joystick" ${settings.controls === 'joystick' ? 'selected' : ''}>${t('ctrl_joystick')}</option>
          <option value="tilt" ${settings.controls === 'tilt' ? 'selected' : ''}>${t('ctrl_tilt')}</option>
        </select>
      </label>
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
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    const on = (id: string, ev: string, fn: (el: HTMLInputElement) => void) => {
      const el = this.el.querySelector<HTMLInputElement>('#' + id)!;
      el.addEventListener(ev, () => { fn(el); saveSettings(); this.cb.onSettingsChanged(); });
    };
    on('s-name', 'change', (el) => { settings.playerName = el.value.trim(); });
    on('s-controls', 'change', (el) => {
      settings.controls = el.value as 'buttons' | 'tilt' | 'joystick';
      if (settings.controls === 'tilt') void Input.requestTiltPermission();
    });
    on('s-quality', 'change', (el) => { settings.quality = el.value as 'high' | 'low'; });
    on('s-music', 'input', (el) => { settings.music = parseFloat(el.value); });
    on('s-sfx', 'input', (el) => { settings.sfx = parseFloat(el.value); });
    on('s-lang', 'change', (el) => { settings.lang = el.value as 'id' | 'en'; this.showSettings(); });
    on('s-fx', 'change', (el) => { settings.reduceFx = el.checked; });
    this.bind({ back: () => this.showMain() });
  }

  showScoreboard(trackId: string) {
    const tabs = TRACKS.map((d) =>
      `<button class="tab ${d.id === trackId ? 'on' : ''}" data-tab="${d.id}">${d.name}</button>`).join('');
    const tp = progress.tracks[trackId] ?? {};
    const localRow = tp.bestMs
      ? `<tr><td>1</td><td>${escapeHtml(settings.playerName || t('you'))}</td><td>${formatTime(tp.bestMs)}</td></tr>`
      : `<tr><td colspan="3">${t('lb_empty')}</td></tr>`;
    this.show(`
      <h2>${t('scoreboard')}</h2>
      <div class="tabs">${tabs}</div>
      <h3>${t('lb_local')}</h3>
      <table class="lb">${localRow}</table>
      <h3>${t('lb_global')}</h3>
      <div id="lb-global"><i>${leaderboardAvailable() ? '...' : t('lb_offline')}</i></div>
      ${leaderboardAvailable() ? `<button class="mbtn primary" data-act="ghost">${t('ghost_record')}</button>` : ''}
      <button class="mbtn" data-act="back">← ${t('back')}</button>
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
    ].map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
    const achs = ACHIEVEMENTS.map((a) => {
      const has = progress.achievements.includes(a.id);
      return `<div class="ach ${has ? 'on' : ''}" title="${t('ach_' + a.id)}">${a.icon}<span>${t('ach_' + a.id)}</span></div>`;
    }).join('');
    this.show(`
      <h2>${t('statistics')}</h2>
      <table class="lb">${rows}</table>
      <h3>${t('achievements_title')} (${progress.achievements.length}/${ACHIEVEMENTS.length})</h3>
      <div class="achs">${achs}</div>
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    this.bind({ back: () => this.showMain() });
  }

  showResults(d: ResultData) {
    const def = TRACKS.find((x) => x.id === d.trackId)!;
    let body = '';
    if (d.mode === 'drift') {
      body = `
        <div class="medal">${d.driftGrade ?? ''}</div>
        <div style="font-size:34px;font-weight:800">${(d.driftScore ?? 0).toLocaleString('id')}</div>
        <div style="opacity:.8">${t('drift_best')}: ${(d.driftBest ?? 0).toLocaleString('id')}</div>`;
    } else if (d.mode === 'race' && d.standings) {
      body = `<table class="lb">${d.standings.map((s, i) =>
        `<tr class="${s.you ? 'me' : ''}"><td>${i + 1}</td><td>${escapeHtml(s.name)}</td><td>${s.finished ? t('finish') : t('dnf')}</td></tr>`).join('')}</table>`;
      if (d.playerWon) body = `<div class="winbadge">🏆 ${t('finish')}</div>` + body;
    } else {
      const best = Math.min(...d.lapTimes);
      body = `<table class="lb">${d.lapTimes.map((ms, i) => {
        const delta = ms - best;
        const cls = delta === 0 ? 'good' : '';
        return `<tr class="${cls}"><td>${t('lap')} ${i + 1}</td><td>${formatTime(ms)}</td>` +
          `<td>${delta === 0 ? '✦' : '+' + (delta / 1000).toFixed(3)}</td></tr>`;
      }).join('')}</table>`;
    }
    this.show(`
      <h2>${t('results')} — ${def.name}</h2>
      ${d.newRecord ? `<div class="record">⭐ ${t('new_record')}</div>` : ''}
      ${d.medal ? `<div class="medal">${MEDAL_ICON[d.medal]}</div>` : ''}
      ${body}
      <div class="mrow">
        <button class="mbtn primary" data-act="retry">🔁 ${t('retry')}</button>
        <button class="mbtn" data-act="menu">🏠 ${t('to_menu')}</button>
      </div>
    `);
    this.bind({
      retry: () => this.cb.onStart(d.trackId, progress.car, d.mode),
      menu: () => { this.cb.onQuit(); this.showMain(); },
    });
  }

  showPause() {
    this.show(`
      <h2>⏸ ${t('paused')}</h2>
      <button class="mbtn primary" data-act="resume">▶ ${t('resume')}</button>
      <button class="mbtn" data-act="menu">🏠 ${t('to_menu')}</button>
    `);
    this.bind({
      resume: () => this.cb.onResume(),
      menu: () => { this.cb.onQuit(); this.showMain(); },
    });
  }

  private bind(actions: Record<string, () => void>) {
    this.el.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => {
      const act = b.dataset.act!;
      if (actions[act]) b.addEventListener('click', actions[act]);
    });
  }
}

function fmtShort(ms: number): string {
  return (ms / 1000).toFixed(1) + 's';
}

function bar(v: number, min: number, max: number): string {
  const frac = Math.max(0, Math.min(1, (v - min) / (max - min)));
  const full = Math.round(frac * 5);
  return '▮'.repeat(full) + '▯'.repeat(5 - full);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
