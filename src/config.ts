// Penyimpanan terpusat: setelan, statistik, progres pemain + kamus bahasa (ID/EN).
// Semua persist ke localStorage.

// ---------- Setelan ----------
export interface Settings {
  controls: 'buttons' | 'tilt' | 'joystick';
  quality: 'high' | 'low';
  music: number; // 0..1
  sfx: number;   // 0..1
  lang: 'id' | 'en';
  reduceFx: boolean;
  playerName: string;
  /** Posisi kustom tombol sentuh (persen viewport), diatur lewat layout editor */
  btnLayout: Record<string, { x: number; y: number }>;
}

const SETTINGS_KEY = 'gaspol-settings';
const defaultSettings: Settings = {
  controls: 'buttons',
  quality: 'high',
  music: 0.7,
  sfx: 0.9,
  lang: 'id',
  reduceFx: false,
  playerName: '',
  btnLayout: {},
};

export const settings: Settings = { ...defaultSettings, ...load(SETTINGS_KEY) };
export function saveSettings() { save(SETTINGS_KEY, settings); }

// ---------- Statistik ----------
export interface Stats {
  distanceM: number;
  laps: number;
  playMs: number;
  topSpeedKmh: number;
  nitroUses: number;
  racesWon: number;
  racesFinished: number;
  winsHard: number; // menang di kesulitan Sulit (untuk karir Legend)
}

const STATS_KEY = 'gaspol-stats';
export const stats: Stats = {
  distanceM: 0, laps: 0, playMs: 0, topSpeedKmh: 0, nitroUses: 0, racesWon: 0,
  racesFinished: 0, winsHard: 0,
  ...load(STATS_KEY),
};
let statsDirty = false;
export function markStatsDirty() { statsDirty = true; }
export function flushStats() { if (statsDirty) { save(STATS_KEY, stats); statsDirty = false; } }
setInterval(flushStats, 5000);

// ---------- Progres (best lap, medali, ghost, mobil terpilih) ----------
export interface GhostData { interval: number; frames: number[] } // [x,y,z,qx,qy,qz,qw] per frame
export interface TrackProgress {
  bestMs?: number;
  medal?: 'gold' | 'silver' | 'bronze';
  ghost?: GhostData;
  played?: boolean;
  bestDrift?: number;
  bestRush?: number;
}
export interface Progress {
  car: string;
  tracks: Record<string, TrackProgress>;
  achievements: string[];
  dailyDone: string; // tanggal 'YYYY-MM-DD' terakhir daily challenge selesai
  tutorialDone: boolean;
}

const PROGRESS_KEY = 'gaspol-progress';
export const progress: Progress = {
  car: 'merah', tracks: {}, achievements: [], dailyDone: '', tutorialDone: false,
  ...load(PROGRESS_KEY),
};
export function saveProgress() { save(PROGRESS_KEY, progress); }
export function trackProgress(trackId: string): TrackProgress {
  if (!progress.tracks[trackId]) progress.tracks[trackId] = {};
  return progress.tracks[trackId];
}

// ---------- Achievements ----------
export const ACHIEVEMENTS: { id: string; icon: string }[] = [
  { id: 'first_lap', icon: '🏁' },
  { id: 'gold_medal', icon: '🥇' },
  { id: 'race_win', icon: '🏆' },
  { id: 'drift_3s', icon: '💨' },
  { id: 'dist_100km', icon: '🛣️' },
  { id: 'speed_120', icon: '⚡' },
  { id: 'all_tracks', icon: '🗺️' },
  { id: 'nitro_10', icon: '🔥' },
];

let achievementListener: ((text: string) => void) | null = null;
export function onAchievement(fn: (text: string) => void) { achievementListener = fn; }
export function unlockAchievement(id: string) {
  if (progress.achievements.includes(id)) return;
  progress.achievements.push(id);
  saveProgress();
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  achievementListener?.(`${a?.icon ?? '🏅'} ${t('ach_' + id)}`);
}

// ---------- Karir / lisensi ----------
export type License = 'none' | 'rookie' | 'pro' | 'legend';
export interface CareerItem { key: string; done: boolean }
export interface CareerTier { id: 'rookie' | 'pro' | 'legend'; items: CareerItem[]; done: boolean }

/** Status karir dievaluasi langsung dari statistik & progres tersimpan */
export function careerState(): { license: License; tiers: CareerTier[] } {
  const tps = Object.values(progress.tracks);
  const anyMedal = tps.some((t) => t.medal);
  const silverUp = tps.filter((t) => t.medal === 'silver' || t.medal === 'gold').length;
  const goldCount = tps.filter((t) => t.medal === 'gold').length;
  const bestDrift = Math.max(0, ...tps.map((t) => t.bestDrift ?? 0));

  const mk = (id: CareerTier['id'], items: [string, boolean][]): CareerTier => {
    const its = items.map(([key, done]) => ({ key, done }));
    return { id, items: its, done: its.every((i) => i.done) };
  };
  const tiers = [
    mk('rookie', [
      ['career_r1', stats.laps >= 1],
      ['career_r2', anyMedal],
      ['career_r3', stats.racesFinished >= 1],
    ]),
    mk('pro', [
      ['career_p1', stats.racesWon >= 1],
      ['career_p2', silverUp >= 2],
      ['career_p3', bestDrift >= 8000],
    ]),
    mk('legend', [
      ['career_l1', goldCount >= 2],
      ['career_l2', stats.winsHard >= 1],
      ['career_l3', bestDrift >= 16000],
    ]),
  ];
  const license: License = tiers[2].done ? 'legend' : tiers[1].done ? 'pro' : tiers[0].done ? 'rookie' : 'none';
  return { license, tiers };
}

/** Mobil terkunci lisensi? */
export function carUnlocked(unlock?: 'rookie' | 'pro'): boolean {
  if (!unlock) return true;
  const lic = careerState().license;
  if (unlock === 'rookie') return lic !== 'none';
  return lic === 'pro' || lic === 'legend';
}

// ---------- Daily challenge ----------
export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** PRNG deterministik dari tanggal — daily challenge sama untuk semua orang di hari yang sama */
export function dailySeed(): number {
  let h = 0;
  for (const c of todayStr()) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// ---------- i18n ----------
type Dict = Record<string, { id: string; en: string }>;
const dict: Dict = {
  // Menu utama
  play_timetrial: { id: 'TIME TRIAL', en: 'TIME TRIAL' },
  play_race: { id: 'BALAPAN VS AI', en: 'RACE VS AI' },
  garage: { id: 'GARASI', en: 'GARAGE' },
  settings: { id: 'SETELAN', en: 'SETTINGS' },
  scoreboard: { id: 'PAPAN SKOR', en: 'LEADERBOARD' },
  statistics: { id: 'STATISTIK', en: 'STATISTICS' },
  daily_challenge: { id: 'Tantangan Harian', en: 'Daily Challenge' },
  daily_done: { id: 'SELESAI ✔', en: 'DONE ✔' },
  daily_target: { id: 'Selesaikan 1 lap di {track} di bawah {time}', en: 'Finish 1 lap at {track} under {time}' },
  tap_to_start: { id: 'Klik / ketuk untuk mulai', en: 'Click / tap to start' },
  loading: { id: 'MEMUAT...', en: 'LOADING...' },
  // Pilih sirkuit & mobil
  pick_track: { id: 'PILIH SIRKUIT', en: 'SELECT TRACK' },
  pick_car: { id: 'PILIH MOBIL', en: 'SELECT CAR' },
  best: { id: 'Terbaik', en: 'Best' },
  no_record: { id: 'belum ada', en: 'none yet' },
  back: { id: 'KEMBALI', en: 'BACK' },
  // Balapan
  lap: { id: 'Lap', en: 'Lap' },
  time: { id: 'Waktu', en: 'Time' },
  last_lap: { id: 'Lap terakhir', en: 'Last lap' },
  best_lap: { id: 'Lap terbaik', en: 'Best lap' },
  position: { id: 'Posisi', en: 'Position' },
  wrong_way: { id: '⚠ PUTAR BALIK!', en: '⚠ WRONG WAY!' },
  new_record: { id: 'REKOR BARU!', en: 'NEW RECORD!' },
  // Hasil
  results: { id: 'HASIL', en: 'RESULTS' },
  retry: { id: 'ULANGI', en: 'RETRY' },
  to_menu: { id: 'MENU', en: 'MENU' },
  you: { id: 'KAMU', en: 'YOU' },
  finish: { id: 'FINISH!', en: 'FINISH!' },
  dnf: { id: 'DNF', en: 'DNF' },
  // Pause
  paused: { id: 'JEDA', en: 'PAUSED' },
  resume: { id: 'LANJUT', en: 'RESUME' },
  // Setelan
  set_controls: { id: 'Kontrol HP', en: 'Mobile controls' },
  ctrl_buttons: { id: 'Tombol', en: 'Buttons' },
  ctrl_tilt: { id: 'Miringkan HP (tilt)', en: 'Tilt device' },
  set_quality: { id: 'Kualitas grafis', en: 'Graphics quality' },
  q_high: { id: 'Tinggi', en: 'High' },
  q_low: { id: 'Rendah (HP kentang)', en: 'Low (weak devices)' },
  set_music: { id: 'Musik', en: 'Music' },
  set_sfx: { id: 'Efek suara', en: 'Sound FX' },
  set_lang: { id: 'Bahasa', en: 'Language' },
  set_reduce_fx: { id: 'Kurangi efek kamera', en: 'Reduce camera effects' },
  set_name: { id: 'Nama pemain', en: 'Player name' },
  // Statistik
  stat_distance: { id: 'Total jarak', en: 'Total distance' },
  stat_laps: { id: 'Total lap', en: 'Total laps' },
  stat_playtime: { id: 'Waktu main', en: 'Play time' },
  stat_topspeed: { id: 'Kecepatan tertinggi', en: 'Top speed' },
  stat_races_won: { id: 'Balapan dimenangkan', en: 'Races won' },
  achievements_title: { id: 'PENCAPAIAN', en: 'ACHIEVEMENTS' },
  // Achievements
  ach_first_lap: { id: 'Lap Pertama — selesaikan 1 lap', en: 'First Lap — finish 1 lap' },
  ach_gold_medal: { id: 'Emas! — raih medali emas', en: 'Gold! — earn a gold medal' },
  ach_race_win: { id: 'Juara — menangkan balapan vs AI', en: 'Champion — win a race vs AI' },
  ach_drift_3s: { id: 'Raja Drift — drift 3 detik nonstop', en: 'Drift King — drift 3s nonstop' },
  ach_dist_100km: { id: 'Penjelajah — total 100 km', en: 'Explorer — 100 km total' },
  ach_speed_120: { id: 'Ngebut — capai 120 km/h', en: 'Speedster — reach 120 km/h' },
  ach_all_tracks: { id: 'Turis — main di semua sirkuit', en: 'Tourist — play all tracks' },
  ach_nitro_10: { id: 'Pecandu Nitro — pakai nitro 10x', en: 'Nitro Addict — use nitro 10x' },
  // Leaderboard
  lb_local: { id: 'Lokal', en: 'Local' },
  lb_global: { id: 'Global', en: 'Global' },
  lb_submit: { id: 'KIRIM WAKTU', en: 'SUBMIT TIME' },
  lb_empty: { id: 'Belum ada data', en: 'No entries yet' },
  lb_offline: { id: 'Leaderboard global tidak tersedia', en: 'Global leaderboard unavailable' },
  // Medali
  medal_targets: { id: 'Target medali', en: 'Medal targets' },
  // Kamera & tombol
  camera: { id: 'Kamera', en: 'Camera' },
  countdown_go: { id: 'GAS!', en: 'GO!' },
  // Mode drift
  play_drift: { id: 'MODE DRIFT', en: 'DRIFT MODE' },
  drift_score: { id: 'Skor Drift', en: 'Drift Score' },
  drift_best: { id: 'Skor terbaik', en: 'Best score' },
  time_left: { id: 'Sisa waktu', en: 'Time left' },
  grade: { id: 'Grade', en: 'Grade' },
  // Kontrol
  ctrl_joystick: { id: 'Joystick analog', en: 'Analog joystick' },
  // Ghost global
  ghost_record: { id: '👻 LAWAN JUARA DUNIA', en: '👻 RACE WORLD RECORD' },
  ghost_loading: { id: 'Mengunduh ghost juara...', en: 'Downloading champion ghost...' },
  ghost_none: { id: 'Belum ada ghost juara di sirkuit ini', en: 'No champion ghost on this track yet' },
  ghost_vs: { id: 'Lawan ghost', en: 'Racing ghost of' },
  // Tutorial
  tut_gas: { id: '💡 Tekan W / ▲ untuk gas!', en: '💡 Press W / ▲ to accelerate!' },
  tut_steer: { id: '💡 Belok pakai A-D / ◀ ▶', en: '💡 Steer with A-D / ◀ ▶' },
  tut_handbrake: { id: '💡 Tahan SPASI di tikungan buat drift!', en: '💡 Hold SPACE in corners to drift!' },
  tut_nitro: { id: '💡 Drift mengisi nitro — tekan SHIFT / 🔥!', en: '💡 Drifting fills nitro — press SHIFT / 🔥!' },
  tut_done: { id: '🎓 Tutorial selesai, gaspol!', en: '🎓 Tutorial done, full throttle!' },
  // Lain-lain
  quality_auto: { id: '⚙️ Grafis diturunkan otomatis biar tetap lancar', en: '⚙️ Graphics auto-lowered to stay smooth' },
  // Setup balapan
  setup_title: { id: 'ATUR BALAPAN', en: 'RACE SETUP' },
  setup_laps: { id: 'Jumlah lap', en: 'Laps' },
  setup_diff: { id: 'Kesulitan AI', en: 'AI difficulty' },
  diff_easy: { id: 'Mudah', en: 'Easy' },
  diff_med: { id: 'Sedang', en: 'Medium' },
  diff_hard: { id: 'Sulit', en: 'Hard' },
  setup_quali: { id: 'Kualifikasi', en: 'Qualifying' },
  setup_go: { id: 'GAS! 🏁', en: 'RACE! 🏁' },
  quali_lap: { id: 'KUALIFIKASI', en: 'QUALIFYING' },
  quali_result: { id: 'Grid: P{n}', en: 'Grid: P{n}' },
  // Checkpoint Rush
  play_rush: { id: 'CHECKPOINT RUSH', en: 'CHECKPOINT RUSH' },
  rush_gates: { id: 'Gerbang', en: 'Gates' },
  rush_best: { id: 'Gerbang terbanyak', en: 'Most gates' },
  rush_bonus: { id: '+{s} detik!', en: '+{s} seconds!' },
  // Karir
  career: { id: 'KARIR', en: 'CAREER' },
  license: { id: 'Lisensi', en: 'License' },
  lic_none: { id: 'Pemula', en: 'Beginner' },
  lic_rookie: { id: 'ROOKIE 🟢', en: 'ROOKIE 🟢' },
  lic_pro: { id: 'PRO 🔵', en: 'PRO 🔵' },
  lic_legend: { id: 'LEGEND 🟡', en: 'LEGEND 🟡' },
  career_r1: { id: 'Selesaikan 1 lap', en: 'Finish 1 lap' },
  career_r2: { id: 'Raih medali apa pun', en: 'Earn any medal' },
  career_r3: { id: 'Selesaikan balapan vs AI', en: 'Finish a race vs AI' },
  career_p1: { id: 'Menangkan balapan', en: 'Win a race' },
  career_p2: { id: 'Perak di 2 sirkuit', en: 'Silver on 2 tracks' },
  career_p3: { id: 'Skor drift 8.000', en: 'Drift score 8,000' },
  career_l1: { id: 'Emas di 2 sirkuit', en: 'Gold on 2 tracks' },
  career_l2: { id: 'Menang di kesulitan Sulit', en: 'Win on Hard difficulty' },
  career_l3: { id: 'Skor drift 16.000', en: 'Drift score 16,000' },
  car_locked: { id: '🔒 Butuh lisensi {lic}', en: '🔒 Requires {lic} license' },
  // Track editor
  editor: { id: 'TRACK EDITOR', en: 'TRACK EDITOR' },
  ed_hint: { id: 'Ketuk kanvas untuk menaruh titik lintasan (min. 6)', en: 'Tap canvas to place track points (min. 6)' },
  ed_undo: { id: '↩ HAPUS', en: '↩ UNDO' },
  ed_clear: { id: '🗑 BERSIHKAN', en: '🗑 CLEAR' },
  ed_play: { id: '▶ MAIN', en: '▶ PLAY' },
  ed_share: { id: '🔗 SALIN LINK', en: '🔗 COPY LINK' },
  ed_copied: { id: 'Link sirkuit tersalin!', en: 'Track link copied!' },
  ed_too_close: { id: '⚠ Lintasan terlalu berdempetan — dinding bakal menutup jalur. Geser/hapus titiknya.', en: '⚠ Track sections too close — walls will block the road. Move/remove points.' },
  ed_drag_hint: { id: 'Ketuk = titik baru • Seret titik = geser • Titik 1 = start', en: 'Tap = new point • Drag point = move • Point 1 = start' },
  custom_track: { id: 'Sirkuit Buatan', en: 'Custom Track' },
  play_custom: { id: '🔧 MAIN SIRKUIT DARI LINK', en: '🔧 PLAY LINKED TRACK' },
  // Foto mode
  photo: { id: '📷 FOTO MODE', en: '📷 PHOTO MODE' },
  photo_hint: { id: 'Seret = putar • Scroll/cubit = zoom', en: 'Drag = orbit • Scroll/pinch = zoom' },
  photo_save: { id: '📸 SIMPAN', en: '📸 SAVE' },
  photo_exit: { id: '✖ KELUAR', en: '✖ EXIT' },
  // Layout tombol
  btn_layout: { id: 'Atur posisi tombol HP', en: 'Edit mobile buttons' },
  btn_layout_hint: { id: 'Seret tombol ke posisi favoritmu', en: 'Drag buttons to your favorite spots' },
  btn_reset: { id: 'RESET', en: 'RESET' },
  done_btn: { id: '✔ SELESAI', en: '✔ DONE' },
};

export function t(key: string, vars?: Record<string, string>): string {
  const entry = dict[key];
  let s = entry ? entry[settings.lang] : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}

// ---------- util localStorage ----------
function load(key: string): Record<string, unknown> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}
function save(key: string, val: unknown) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage penuh/di-block */ }
}
