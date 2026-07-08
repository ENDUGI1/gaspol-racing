// Suara mesin + musik latar, semuanya disintesis dengan WebAudio (tanpa file aset).
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engineGain!: GainNode;
  private engineOsc!: OscillatorNode;
  private engineOsc2!: OscillatorNode;
  private engineFilter!: BiquadFilterNode;
  private musicGain!: GainNode;
  private musicTimer: number | null = null;
  muted = false;

  /** Harus dipanggil dari gesture user (klik/ketuk) */
  start() {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    // Sebagian browser membuat context dalam keadaan 'suspended' — pastikan jalan
    if (ctx.state === 'suspended') void ctx.resume();
    document.addEventListener('pointerdown', () => {
      if (ctx.state === 'suspended') void ctx.resume();
    });

    this.master = ctx.createGain();
    this.master.gain.value = 1;
    this.master.connect(ctx.destination);

    // --- Mesin: dua osilator + lowpass, pitch mengikuti kecepatan ---
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 400;

    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 27.5;

    const oscMix = ctx.createGain();
    oscMix.gain.value = 0.6;
    this.engineOsc.connect(oscMix);
    this.engineOsc2.connect(oscMix);
    oscMix.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // --- Musik latar: arpeggio Am-F-C-G sederhana ---
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.05;
    this.musicGain.connect(this.master);
    this.startMusic();
  }

  private startMusic() {
    const ctx = this.ctx!;
    // 4 akor x 4 nada arpeggio (Am, F, C, G)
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
        // Nada arpeggio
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

        // Bass tiap awal akor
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
      this.musicTimer = window.setTimeout(schedule, 120);
    };
    schedule();
  }

  /** Dipanggil tiap frame: pitch & volume mesin mengikuti kecepatan */
  updateEngine(speedKmh: number, throttle: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedKmh * 1.6 + throttle * 25;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.1);
    this.engineOsc2.frequency.setTargetAtTime(freq / 2, t, 0.1);
    this.engineFilter.frequency.setTargetAtTime(350 + speedKmh * 9, t, 0.1);
    const vol = 0.025 + (speedKmh / 130) * 0.035 + throttle * 0.02;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.1);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }
}
