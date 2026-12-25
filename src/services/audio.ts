import { settings } from '../data/settings';

/** ±6% variasi pitch: suara yang diulang persis terdengar murahan (efek senapan mesin). */
const pitchVariance = () => 1 + (Math.random() - 0.5) * 0.12;

/** Jenis gelombang, kelipatan nada dasar, dan volume tiap suara penyusun mesin. */
const ENGINE_VOICES: readonly [OscillatorType, number, number][] = [
  ['sawtooth', 1, 0.42], ['sawtooth', 1.007, 0.34], ['square', 0.5, 0.3], ['triangle', 1.5, 0.2],
];

function saturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(257);
  return curve.map((_, i) => Math.tanh((i / 128 - 1) * drive));
}

// Semua suara disintesis WebAudio — tanpa file aset.
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicGain!: GainNode;
  private engineGain!: GainNode;
  private engineVoices: { osc: OscillatorNode; ratio: number }[] = [];
  private engineFilter!: BiquadFilterNode;
  private screechGain!: GainNode;
  private rainGain!: GainNode;
  private windGain!: GainNode;
  private nitroGain!: GainNode;
  muted = false;

  /** Harus dipanggil dari gesture user (klik/ketuk) */
  start() {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    if (ctx.state === 'suspended') void ctx.resume();
    document.addEventListener('pointerdown', () => {
      if (ctx.state === 'suspended') void ctx.resume();
    });

    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicGain = ctx.createGain();
    this.musicGain.connect(this.master);
    this.applyVolumes();

    // --- Mesin: empat osilator sedikit fals satu sama lain -> distorsi -> lowpass ---
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 400;
    this.engineFilter.Q.value = 2.2;
    const growl = ctx.createWaveShaper();
    growl.curve = saturationCurve(2.6);
    const mix = ctx.createGain();
    mix.gain.value = 0.9;
    for (const [type, ratio, level] of ENGINE_VOICES) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = 60 * ratio;
      const gain = ctx.createGain();
      gain.gain.value = level;
      osc.connect(gain).connect(mix);
      osc.start();
      this.engineVoices.push({ osc, ratio });
    }
    mix.connect(growl).connect(this.engineFilter).connect(this.engineGain).connect(this.sfxBus);

    // --- Ban berdecit: white noise -> bandpass ---
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 1.6;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    noise.connect(bp);
    bp.connect(this.screechGain);
    this.screechGain.connect(this.sfxBus);
    // --- Hujan: noise yang sama tanpa nada rendah ---
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1500;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    noise.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.sfxBus);
    // --- Angin & semburan nitro: noise yang sama, warna berbeda ---
    this.windGain = this.noiseLayer(noise, 'lowpass', 520, 0.5);
    this.nitroGain = this.noiseLayer(noise, 'bandpass', 1900, 0.7);
    noise.start();

    this.startMusic();
  }

  private noiseLayer(source: AudioNode, type: BiquadFilterType, frequency: number, q: number): GainNode {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(this.sfxBus);
    return gain;
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.musicGain.gain.value = 0.09 * settings.music;
    this.sfxBus.gain.value = settings.sfx;
  }

  private startMusic() {
    const ctx = this.ctx!;
    // Arpeggio Am - F - C - G
    const melody = [
      440.0, 523.25, 659.25, 523.25,
      349.23, 440.0, 523.25, 440.0,
      261.63, 329.63, 392.0, 329.63,
      392.0, 493.88, 587.33, 493.88,
    ];
    const bass = [110.0, 87.31, 130.81, 98.0];
    const stepDur = 0.24;
    let step = 0;
    let nextTime = ctx.currentTime + 0.1;

    const schedule = () => {
      while (nextTime < ctx.currentTime + 0.4) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = melody[step % melody.length];
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.9, nextTime);
        g.gain.exponentialRampToValueAtTime(0.001, nextTime + stepDur * 0.9);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(nextTime);
        osc.stop(nextTime + stepDur);

        if (step % 4 === 0) {
          const b = ctx.createOscillator();
          b.type = 'sine';
          b.frequency.value = bass[(step / 4) % bass.length];
          const bg = ctx.createGain();
          bg.gain.setValueAtTime(1.2, nextTime);
          bg.gain.exponentialRampToValueAtTime(0.001, nextTime + stepDur * 3.8);
          b.connect(bg);
          bg.connect(this.musicGain);
          b.start(nextTime);
          b.stop(nextTime + stepDur * 4);
        }
        nextTime += stepDur;
        step++;
      }
      window.setTimeout(schedule, 120);
    };
    schedule();
  }

  /** Pitch & volume mesin dari RPM fake gearbox; pitch = karakter suara per mobil */
  updateEngine(rpm: number, throttle: number, nitro: boolean, pitch = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = (54 + rpm * 132 + (nitro ? 22 : 0)) * pitch;
    for (const { osc, ratio } of this.engineVoices) osc.frequency.setTargetAtTime(freq * ratio, t, 0.035);
    // Gas dibuka = suara terbuka; gas dilepas = menggumam
    this.engineFilter.frequency.setTargetAtTime((260 + rpm * 900 + throttle * 700 + (nitro ? 600 : 0)) * pitch, t, 0.06);
    const vol = 0.022 + rpm * 0.026 + throttle * 0.022 + (nitro ? 0.012 : 0);
    this.engineGain.gain.setTargetAtTime(vol, t, 0.06);
  }

  /** Deru angin mengikuti kecepatan (0..1) dan semburan nitro. */
  setRush(speed: number, nitro: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.11 * Math.min(1.3, speed) ** 2, t, 0.15);
    this.nitroGain.gain.setTargetAtTime(nitro ? 0.075 : 0, t, nitro ? 0.04 : 0.18);
  }

  private oppOsc: OscillatorNode | null = null;
  private oppGain: GainNode | null = null;

  /**
   * Suara mesin lawan terdekat + doppler sederhana.
   * @param approach kecepatan mendekat (m/s, positif = mendekat -> pitch naik)
   */
  updateOpponent(rpm: number, dist: number, approach: number) {
    if (!this.ctx) return;
    if (!this.oppOsc) {
      this.oppOsc = this.ctx.createOscillator();
      this.oppOsc.type = 'sawtooth';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      this.oppGain = this.ctx.createGain();
      this.oppGain.gain.value = 0;
      this.oppOsc.connect(lp);
      lp.connect(this.oppGain);
      this.oppGain.connect(this.sfxBus);
      this.oppOsc.start();
    }
    const t = this.ctx.currentTime;
    const doppler = 1 + Math.max(-0.22, Math.min(0.22, approach / 95));
    this.oppOsc.frequency.setTargetAtTime((58 + rpm * 105) * doppler, t, 0.08);
    const vol = Math.max(0, 1 - dist / 42) * 0.045;
    this.oppGain!.gain.setTargetAtTime(vol, t, 0.1);
  }

  private siren: { gain: GainNode; sweep: OscillatorNode } | null = null;

  /** @param distance jarak (m) ke patroli terdekat; Infinity = tidak ada */
  setSiren(distance: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (distance === Infinity) {
      this.siren?.gain.gain.setTargetAtTime(0, t, 0.25);
      return;
    }
    this.siren ??= this.buildSiren(this.ctx);
    this.siren.sweep.frequency.setTargetAtTime(distance < 24 ? 3.1 : 0.42, t, 0.05);
    this.siren.gain.gain.setTargetAtTime(0.008 + 0.042 * Math.max(0, 1 - distance / 95) ** 1.6, t, 0.12);
  }

  private buildSiren(ctx: AudioContext) {
    const tone = ctx.createOscillator();
    tone.type = 'square';
    tone.frequency.value = 910;
    const sweep = ctx.createOscillator();
    sweep.type = 'triangle';
    const depth = ctx.createGain();
    depth.gain.value = 330;
    sweep.connect(depth).connect(tone.frequency);
    // Corong pengeras suara: nada tengah saja
    const horn = ctx.createBiquadFilter();
    horn.type = 'bandpass';
    horn.frequency.value = 1150;
    horn.Q.value = 0.8;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    tone.connect(horn).connect(gain).connect(this.sfxBus);
    tone.start();
    sweep.start();
    return { gain, sweep };
  }

  /** Priiit! Peluit petugas: nada tinggi yang bergetar. */
  whistle() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    for (const [at, length] of [[0, 0.16], [0.24, 0.75]] as const) {
      const t = ctx.currentTime + at;
      const tone = ctx.createOscillator();
      tone.type = 'triangle';
      tone.frequency.value = 2650;
      const pea = ctx.createOscillator(); // biji peluit
      pea.frequency.value = 38;
      const wobble = ctx.createGain();
      wobble.gain.value = 210;
      pea.connect(wobble).connect(tone.frequency);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.02);
      gain.gain.setValueAtTime(0.11, t + length - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      tone.connect(gain).connect(this.sfxBus);
      for (const osc of [tone, pea]) { osc.start(t); osc.stop(t + length); }
    }
  }

  /** Intensitas decit ban 0..1 */
  setScreech(intensity: number) {
    if (!this.ctx) return;
    this.screechGain.gain.setTargetAtTime(intensity * 0.12, this.ctx.currentTime, 0.05);
  }

  /** Derasnya hujan 0..1 */
  setRain(amount: number) {
    if (!this.ctx) return;
    this.rainGain.gain.setTargetAtTime(amount * 0.035, this.ctx.currentTime, 0.4);
  }

  /** Fanfare kemenangan: tiga nada naik lalu akor panjang. */
  fanfare() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const notes: [freq: number, at: number, dur: number][] = [
      [523.25, 0, 0.16], [659.25, 0.16, 0.16], [783.99, 0.32, 0.16],
      [1046.5, 0.5, 1.1], [783.99, 0.5, 1.1], [659.25, 0.5, 1.1],
    ];
    for (const [freq, at, dur] of notes) {
      const t = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + dur);
    }
  }

  /** Bungkam semua suara mengemudi (dipanggil saat pause/menu/foto mode) */
  silenceDriving() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.cancelScheduledValues(t);
    this.engineGain.gain.setTargetAtTime(0, t, 0.07);
    this.screechGain.gain.setTargetAtTime(0, t, 0.07);
    this.rainGain.gain.setTargetAtTime(0, t, 0.07);
    this.oppGain?.gain.setTargetAtTime(0, t, 0.07);
    this.siren?.gain.gain.setTargetAtTime(0, t, 0.07);
    this.setRush(0, false);
  }

  /** Hentakan mendarat: dentum rendah yang meluncur turun. */
  thud(weight: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18 + weight * 0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  /** Suara tabrakan: burst noise pendek */
  crash(intensity: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const dur = 0.25;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitchVariance();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.value = 0.25 * intensity;
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxBus);
    src.start();
  }

  /** Sorak penonton: swell noise ter-filter saat melewati tribun */
  crowdCheer() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const dur = 1.8;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitchVariance();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.4;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxBus);
    src.start();
  }

  /** Whoosh mini-turbo: noise yang disapu naik lewat bandpass. */
  whoosh() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = 0.45;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitchVariance();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(500, t);
    bp.frequency.exponentialRampToValueAtTime(2600, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxBus);
    src.start(t);
  }

  /** Blip pindah gigi: gain mesin dip sesaat + klik pendek */
  gearShift() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const cur = Math.max(0.02, this.engineGain.gain.value);
    this.engineGain.gain.cancelScheduledValues(t);
    this.engineGain.gain.setValueAtTime(cur, t);
    this.engineGain.gain.linearRampToValueAtTime(cur * 0.25, t + 0.05);
    this.engineGain.gain.linearRampToValueAtTime(cur, t + 0.16);

    const osc = ctx.createOscillator();
    osc.type = 'square';
    const v = pitchVariance();
    osc.frequency.setValueAtTime(240 * v, t);
    osc.frequency.exponentialRampToValueAtTime(90 * v, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  private tap: MediaStreamAudioDestinationNode | null = null;

  /** Salinan suara game untuk direkam bersama video; null kalau suara belum dinyalakan. */
  stream(): MediaStream | null {
    if (!this.ctx) return null;
    if (!this.tap) {
      this.tap = this.ctx.createMediaStreamDestination();
      this.master.connect(this.tap);
    }
    return this.tap.stream;
  }

  /** Klik radio dibuka: dua nada pendek yang disaring sempit seperti pengeras suara kecil. */
  radioClick() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const speaker = ctx.createBiquadFilter();
    speaker.type = 'bandpass';
    speaker.frequency.value = 1700;
    speaker.Q.value = 1.4;
    speaker.connect(this.sfxBus);
    [1250, 1680].forEach((pitch, i) => {
      const at = t + i * 0.07;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = pitch;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.07, at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.055);
      osc.connect(g);
      g.connect(speaker);
      osc.start(at);
      osc.stop(at + 0.06);
    });
  }

  /** Beep countdown: rendah 3x, tinggi saat GO */
  beep(final: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = final ? 880 : 440;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (final ? 0.5 : 0.18));
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start();
    osc.stop(ctx.currentTime + (final ? 0.5 : 0.2));
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }
}
