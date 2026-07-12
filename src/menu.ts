import { TRACKS, TrackData, medalTargets, trackDataOf, getDailyChallenge, trackSelfTooClose, TrackDef } from './track';
import { CARS } from './car';
import { formatTime } from './lap';
import {
  settings, saveSettings, progress, saveProgress, stats, ACHIEVEMENTS, t,
  dailySeed, todayStr, careerState, carUnlocked,
} from './config';
import { fetchTop, leaderboardAvailable } from './leaderboard';
import { Input } from './input';

export type RaceMode = 'trial' | 'race' | 'drift' | 'rush';

export type Difficulty = 'easy' | 'med' | 'hard';
export interface RaceOpts { laps: number; difficulty: Difficulty; quali: boolean }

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
  rushGates?: number;
  rushBest?: number;
}

export interface MenuCallbacks {
  onStart: (trackId: string, carId: string, mode: RaceMode, opts?: RaceOpts) => void;
  onStartGhost: (trackId: string) => void;
  onPlayCustom: (points: [number, number][]) => void;
  onPhoto: () => void;
  onEditButtons: () => void;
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
      <div class="mrow">
        <button class="mbtn primary" data-act="drift">💨 ${t('play_drift')}</button>
        <button class="mbtn primary" data-act="rush">⏱ ${t('play_rush')}</button>
      </div>
      ${this.linkedTrack ? `<button class="mbtn" data-act="custom">${t('play_custom')}</button>` : ''}
      <div class="mrow">
        <button class="mbtn" data-act="garage">🚗 ${t('garage')}</button>
        <button class="mbtn" data-act="career">🎖 ${t('career')}</button>
      </div>
      <div class="mrow">
        <button class="mbtn" data-act="scoreboard">🏅 ${t('scoreboard')}</button>
        <button class="mbtn" data-act="stats">📊 ${t('statistics')}</button>
      </div>
      <div class="mrow">
        <button class="mbtn" data-act="editor">🔧 ${t('editor')}</button>
        <button class="mbtn" data-act="settings">⚙️ ${t('settings')}</button>
      </div>
      <div class="credit">© 2026 <b>DREZANTARA</b> • anfauzan_</div>
    `);
    this.bind({
      trial: () => this.showTracks('trial'),
      race: () => this.showTracks('race'),
      drift: () => this.showTracks('drift'),
      rush: () => this.showTracks('rush'),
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
  linkedTrack: [number, number][] | null = null;

  showTracks(mode: RaceMode) {
    const cards = TRACKS.map((def) => {
      const tp = progress.tracks[def.id] ?? {};
      const targets = medalTargets(trackDataOf(def));
      const info = mode === 'drift'
        ? `<span>${t('drift_best')}: ${tp.bestDrift ? tp.bestDrift.toLocaleString('id') : t('no_record')}</span>`
        : mode === 'rush'
        ? `<span>${t('rush_best')}: ${tp.bestRush ?? t('no_record')}</span>`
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
      b.addEventListener('click', () => {
        if (mode === 'race') this.showRaceSetup(b.dataset.track!);
        else this.cb.onStart(b.dataset.track!, progress.car, mode);
      })
    );
    this.bind({ back: () => this.showMain() });
  }

  /** Layar pengaturan balapan: jumlah lap, kesulitan AI, kualifikasi */
  private raceOpts: RaceOpts = { laps: 3, difficulty: 'med', quali: false };

  showRaceSetup(trackId: string) {
    const o = this.raceOpts;
    const pill = (group: string, val: string, label: string, on: boolean) =>
      `<button class="tab ${on ? 'on' : ''}" data-pill="${group}:${val}">${label}</button>`;
    this.show(`
      <h2>${t('setup_title')}</h2>
      <h3>${t('setup_laps')}</h3>
      <div class="tabs">${[1, 3, 5].map((n) => pill('laps', String(n), `${n} Lap`, o.laps === n)).join('')}</div>
      <h3>${t('setup_diff')}</h3>
      <div class="tabs">
        ${pill('diff', 'easy', t('diff_easy'), o.difficulty === 'easy')}
        ${pill('diff', 'med', t('diff_med'), o.difficulty === 'med')}
        ${pill('diff', 'hard', t('diff_hard'), o.difficulty === 'hard')}
      </div>
      <h3>${t('setup_quali')}</h3>
      <div class="tabs">
        ${pill('quali', '1', '✔', o.quali)}
        ${pill('quali', '0', '✖', !o.quali)}
      </div>
      <button class="mbtn primary" data-act="go">${t('setup_go')}</button>
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    this.el.querySelectorAll<HTMLElement>('[data-pill]').forEach((b) =>
      b.addEventListener('click', () => {
        const [group, val] = b.dataset.pill!.split(':');
        if (group === 'laps') o.laps = parseInt(val);
        if (group === 'diff') o.difficulty = val as Difficulty;
        if (group === 'quali') o.quali = val === '1';
        this.showRaceSetup(trackId);
      })
    );
    this.bind({
      go: () => this.cb.onStart(trackId, progress.car, 'race', { ...o }),
      back: () => this.showTracks('race'),
    });
  }

  showGarage() {
    const cards = CARS.map((c) => {
      const unlocked = carUnlocked(c.unlock);
      const lockInfo = unlocked ? '' :
        `<span style="color:var(--amber)">${t('car_locked', { lic: c.unlock === 'pro' ? t('lic_pro') : t('lic_rookie') })}</span>`;
      return `
      <button class="card ${progress.car === c.id ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-car="${c.id}" ${unlocked ? '' : 'data-locked=1'}>
        <span class="swatch" style="background:#${c.color.toString(16).padStart(6, '0')}"></span>
        <b>${c.name} ${c.grassImmune ? '🌿' : ''}</b>
        <span>⚡ ${bar(c.engineMul, 0.9, 1.3)} &nbsp; 🛞 ${bar(c.gripMul, 0.8, 1.2)}</span>
        ${lockInfo}
      </button>`;
    }).join('');
    this.show(`
      <h2>${t('pick_car')}</h2>
      <div class="cards">${cards}</div>
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    this.el.querySelectorAll<HTMLElement>('[data-car]').forEach((b) =>
      b.addEventListener('click', () => {
        if (b.dataset.locked) return;
        progress.car = b.dataset.car!;
        saveProgress();
        this.showGarage();
      })
    );
    this.bind({ back: () => this.showMain() });
  }

  showCareer() {
    const c = careerState();
    const licLabel = c.license === 'none' ? t('lic_none') : t('lic_' + c.license);
    const tierHtml = c.tiers.map((tier) => `
      <h3>${t('lic_' + tier.id)} ${tier.done ? '✔' : ''}</h3>
      <table class="lb">${tier.items.map((it) =>
        `<tr class="${it.done ? 'good' : ''}"><td>${it.done ? '✅' : '⬜'}</td><td>${t(it.key)}</td><td></td></tr>`).join('')}
      </table>`).join('');
    this.show(`
      <h2>🎖 ${t('career')}</h2>
      <div class="daily"><b>${t('license')}:</b> ${licLabel}</div>
      ${tierHtml}
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    this.bind({ back: () => this.showMain() });
  }

  /** Track editor: gambar titik kontrol di kanvas, main, atau bagikan via link */
  private editorPts: [number, number][] = [];

  showEditor() {
    this.show(`
      <h2>🔧 ${t('editor')}</h2>
      <div class="daily">${t('ed_hint')}<br /><small style="opacity:.75">${t('ed_drag_hint')}</small></div>
      <canvas id="ed-canvas" width="380" height="300" style="background:#1c2e1e;border:1px solid var(--line);cursor:crosshair;touch-action:none;max-width:100%"></canvas>
      <div id="ed-warn" style="color:var(--red-hot);font-size:12.5px;display:none"></div>
      <div class="mrow">
        <button class="mbtn" data-act="undo">${t('ed_undo')}</button>
        <button class="mbtn" data-act="clear">${t('ed_clear')}</button>
      </div>
      <div class="mrow">
        <button class="mbtn primary" data-act="play">${t('ed_play')}</button>
        <button class="mbtn" data-act="share">${t('ed_share')}</button>
      </div>
      <button class="mbtn" data-act="back">← ${t('back')}</button>
    `);
    const canvas = this.el.querySelector<HTMLCanvasElement>('#ed-canvas')!;
    const warn = this.el.querySelector<HTMLElement>('#ed-warn')!;
    const ctx = canvas.getContext('2d')!;
    const SCALE = 0.68, CX = 190, CY = 150;
    const HW = 8; // halfWidth sirkuit buatan
    const toWorld = (): [number, number][] =>
      this.editorPts.map(([x, y]) => [Math.round((x - CX) * SCALE), Math.round((y - CY) * SCALE)]);

    let invalid = false;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const pts = this.editorPts;

      // Pratinjau kurva ASLI (Catmull-Rom yang sama dengan game), selebar jalan
      if (pts.length >= 3) {
        const td = new TrackData({ id: '_prev', name: '_prev', halfWidth: HW, points: toWorld(), theme: TRACKS[0].theme });
        const path = td.samples.map((s) => [s.x / SCALE + CX, s.z / SCALE + CY]);
        const stroke = (width: number, color: string, dash: number[] = []) => {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineJoin = 'round';
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.moveTo(path[0][0], path[0][1]);
          for (const p of path) ctx.lineTo(p[0], p[1]);
          ctx.closePath();
          ctx.stroke();
          ctx.setLineDash([]);
        };
        stroke(((HW + 2.5) * 2) / SCALE, invalid ? 'rgba(255,68,56,.45)' : 'rgba(210,59,59,.30)'); // zona dinding
        stroke((HW * 2) / SCALE, '#3a3a40');            // aspal
        stroke(1.2, 'rgba(255,255,255,.8)', [6, 6]);    // garis tengah
        // Panah start di titik pertama
        const a = path[0], b = path[2] ?? path[1];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        ctx.fillStyle = '#7ae582';
        ctx.save();
        ctx.translate(a[0], a[1]);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(10, 0); ctx.lineTo(-5, -6); ctx.lineTo(-5, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (pts.length === 2) {
        ctx.strokeStyle = 'rgba(255,255,255,.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        ctx.lineTo(pts[1][0], pts[1][1]);
        ctx.stroke();
      }

      // Titik kontrol
      ctx.font = '11px sans-serif';
      pts.forEach(([x, y], i) => {
        ctx.fillStyle = i === 0 ? '#7ae582' : '#ffd166';
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(String(i + 1), x + 8, y - 7);
      });
    };

    const validate = () => {
      invalid = this.editorPts.length >= 6 && trackSelfTooClose(toWorld(), HW);
      warn.style.display = invalid ? 'block' : 'none';
      warn.textContent = invalid ? t('ed_too_close') : '';
      const playBtn = this.el.querySelector<HTMLElement>('[data-act="play"]');
      if (playBtn) playBtn.style.opacity = invalid || this.editorPts.length < 6 ? '.4' : '1';
      draw();
    };
    validate();

    // Ketuk = titik baru; seret titik yang ada = geser
    let dragIdx = -1;
    const canvasPos = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      const sx = canvas.width / r.width;
      return [(e.clientX - r.left) * sx, (e.clientY - r.top) * sx];
    };
    canvas.addEventListener('pointerdown', (e) => {
      const [x, y] = canvasPos(e);
      dragIdx = this.editorPts.findIndex(([px, py]) => Math.hypot(px - x, py - y) < 12);
      if (dragIdx === -1 && this.editorPts.length < 16) {
        this.editorPts.push([x, y]);
        dragIdx = this.editorPts.length - 1;
      }
      validate();
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (dragIdx === -1) return;
      this.editorPts[dragIdx] = canvasPos(e);
      validate();
    });
    canvas.addEventListener('pointerup', () => { dragIdx = -1; });

    this.bind({
      undo: () => { this.editorPts.pop(); validate(); },
      clear: () => { this.editorPts = []; validate(); },
      play: () => { if (this.editorPts.length >= 6 && !invalid) this.cb.onPlayCustom(toWorld()); },
      share: () => {
        if (this.editorPts.length < 6 || invalid) return;
        const data = btoa(JSON.stringify(toWorld())).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        void navigator.clipboard?.writeText(`${location.origin}/?track=${data}`).then(() => {
          const btn = this.el.querySelector('[data-act="share"]');
          if (btn) btn.textContent = t('ed_copied');
        });
      },
      back: () => this.showMain(),
    });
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
      <button class="mbtn" data-act="btnlayout">🕹 ${t('btn_layout')}</button>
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
    this.bind({
      back: () => this.showMain(),
      btnlayout: () => this.cb.onEditButtons(),
    });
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
    } else if (d.mode === 'rush') {
      body = `
        <div class="medal">⏱</div>
        <div style="font-size:34px;font-weight:800">${d.rushGates ?? 0} ${t('rush_gates')}</div>
        <div style="opacity:.8">${t('rush_best')}: ${d.rushBest ?? 0}</div>`;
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
      <button class="mbtn" data-act="photo">${t('photo')}</button>
      <button class="mbtn" data-act="menu">🏠 ${t('to_menu')}</button>
    `);
    this.bind({
      resume: () => this.cb.onResume(),
      photo: () => this.cb.onPhoto(),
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
