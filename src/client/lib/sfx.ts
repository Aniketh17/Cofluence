/**
 * Synthesised sound design (Web Audio, no audio files, no third-party assets).
 * Everything is short, soft and pitched to a bright major palette so the game feels friendly.
 */
export type SfxName =
  | "tap"
  | "hover"
  | "select"
  | "lock"
  | "unlock"
  | "phase"
  | "event"
  | "pactSend"
  | "pactAccept"
  | "pactReject"
  | "expand"
  | "shift"
  | "disrupt"
  | "blocked"
  | "fortify"
  | "capture"
  | "score"
  | "tick"
  | "victory"
  | "fail"
  | "join"
  | "error"
  | "message"
  | "whoosh";

const PREF_KEY = "confluence.audio.v1";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private noiseBuf: AudioBuffer | null = null;
  sfxOn = true;
  musicOn = false;
  private listeners = new Set<() => void>();

  constructor() {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}") as { sfx?: boolean; music?: boolean };
      this.sfxOn = p.sfx ?? true;
      this.musicOn = p.music ?? false;
    } catch {
      /* defaults */
    }
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private persist() {
    localStorage.setItem(PREF_KEY, JSON.stringify({ sfx: this.sfxOn, music: this.musicOn }));
    this.listeners.forEach((f) => f());
  }

  /** Must be called from a user gesture at least once (browser autoplay policy). */
  unlock() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      if (this.musicOn) this.startMusic();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setSfx(on: boolean) {
    this.sfxOn = on;
    this.persist();
  }
  setMusic(on: boolean) {
    this.musicOn = on;
    this.persist();
    if (on) {
      this.unlock();
      this.startMusic();
    } else this.stopMusic();
  }

  private tone(
    freq: number,
    dur: number,
    opts: {
      type?: OscillatorType;
      gain?: number;
      at?: number;
      slideTo?: number;
      attack?: number;
      detune?: number;
    } = {},
  ) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.at ?? 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = opts.type ?? "sine";
    o.frequency.setValueAtTime(freq, t);
    if (opts.detune) o.detune.value = opts.detune;
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
    const peak = opts.gain ?? 0.2;
    const a = opts.attack ?? 0.006;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(
    dur: number,
    opts: { at?: number; gain?: number; from?: number; to?: number; q?: number } = {},
  ) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = opts.q ?? 1.2;
    f.frequency.setValueAtTime(opts.from ?? 800, t);
    f.frequency.exponentialRampToValueAtTime(opts.to ?? 2400, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.15, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  play(name: SfxName) {
    if (!this.sfxOn || !this.ctx || this.ctx.state !== "running") return;
    const T = (f: number, d: number, o?: Parameters<SoundEngine["tone"]>[2]) => this.tone(f, d, o);
    switch (name) {
      case "hover":
        T(1400, 0.04, { gain: 0.03 });
        break;
      case "tap":
        T(880, 0.07, { gain: 0.08, type: "triangle" });
        break;
      case "select":
        T(660, 0.09, { gain: 0.1, type: "triangle" });
        T(990, 0.12, { gain: 0.09, type: "triangle", at: 0.06 });
        break;
      case "lock":
        T(196, 0.22, { gain: 0.22, type: "sine" });
        T(392, 0.16, { gain: 0.12, type: "triangle", at: 0.01 });
        T(1568, 0.08, { gain: 0.05, at: 0.02 });
        break;
      case "unlock":
        T(392, 0.12, { gain: 0.1, type: "triangle", slideTo: 262 });
        break;
      case "phase":
        this.noise(0.45, { from: 300, to: 3200, gain: 0.08 });
        T(1046, 0.5, { gain: 0.06, at: 0.18 });
        T(1568, 0.5, { gain: 0.03, at: 0.22 });
        break;
      case "whoosh":
        this.noise(0.35, { from: 2400, to: 400, gain: 0.07 });
        break;
      case "event":
        [523, 659, 784, 1046, 1318].forEach((f, i) =>
          T(f, 0.5, { gain: 0.07, type: "triangle", at: i * 0.07 }),
        );
        break;
      case "pactSend":
        T(587, 0.14, { gain: 0.1, type: "triangle" });
        T(784, 0.2, { gain: 0.1, type: "triangle", at: 0.09 });
        break;
      case "pactAccept":
        [523, 659, 784].forEach((f) => T(f, 0.7, { gain: 0.07, type: "triangle" }));
        T(1046, 0.8, { gain: 0.06, at: 0.12 });
        break;
      case "pactReject":
        T(392, 0.18, { gain: 0.08, type: "triangle", slideTo: 330 });
        break;
      case "expand":
        T(440, 0.12, { gain: 0.1, type: "triangle", slideTo: 660 });
        T(880, 0.16, { gain: 0.07, type: "triangle", at: 0.08 });
        break;
      case "shift":
        this.noise(0.28, { from: 600, to: 1800, gain: 0.07 });
        T(523, 0.14, { gain: 0.06, type: "triangle", at: 0.06, slideTo: 698 });
        break;
      case "disrupt":
        T(880, 0.22, { gain: 0.12, type: "sawtooth", slideTo: 110 });
        this.noise(0.18, { from: 4000, to: 600, gain: 0.12 });
        break;
      case "blocked":
        T(1200, 0.25, { gain: 0.07, type: "square" });
        T(1800, 0.3, { gain: 0.05, type: "sine", at: 0.02 });
        T(2400, 0.4, { gain: 0.03, at: 0.04 });
        break;
      case "fortify":
        T(196, 0.45, { gain: 0.12, type: "triangle", attack: 0.08 });
        T(294, 0.45, { gain: 0.08, type: "triangle", attack: 0.08 });
        break;
      case "capture":
        T(784, 0.18, { gain: 0.1, type: "triangle" });
        T(1175, 0.3, { gain: 0.09, type: "triangle", at: 0.08 });
        T(2349, 0.3, { gain: 0.03, at: 0.16 });
        break;
      case "score":
        T(988, 0.08, { gain: 0.08, type: "square" });
        T(1319, 0.22, { gain: 0.08, type: "square", at: 0.07 });
        break;
      case "tick":
        T(1200, 0.03, { gain: 0.05 });
        break;
      case "victory":
        [523, 659, 784, 1046].forEach((f, i) => T(f, 0.35, { gain: 0.1, type: "triangle", at: i * 0.12 }));
        [523, 659, 784, 1046].forEach((f) => T(f, 1.4, { gain: 0.06, type: "triangle", at: 0.5 }));
        T(2093, 1.2, { gain: 0.03, at: 0.55 });
        break;
      case "fail":
        T(330, 0.16, { gain: 0.07, type: "triangle", slideTo: 220 });
        break;
      case "join":
        T(660, 0.1, { gain: 0.07, type: "triangle" });
        T(880, 0.14, { gain: 0.07, type: "triangle", at: 0.08 });
        break;
      case "error":
        T(220, 0.14, { gain: 0.07, type: "square" });
        break;
      case "message":
        T(1046, 0.09, { gain: 0.06, type: "triangle" });
        T(1318, 0.12, { gain: 0.05, type: "triangle", at: 0.07 });
        break;
    }
  }

  /** Gentle generative pad: slow major-seventh chords through a soft low-pass. Off by default. */
  private startMusic() {
    if (!this.ctx || this.musicTimer !== null) return;
    const ctx = this.ctx;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.0001;
    this.musicGain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 3);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1100;
    this.musicGain.connect(lp).connect(this.master!);
    const chords = [
      [261.6, 329.6, 392, 493.9],
      [220, 261.6, 329.6, 392],
      [174.6, 220, 261.6, 329.6],
      [196, 246.9, 293.7, 392],
    ];
    let i = 0;
    const playChord = () => {
      if (!this.ctx || !this.musicGain) return;
      const t = this.ctx.currentTime;
      for (const f of chords[i % chords.length]!) {
        for (const det of [-6, 6]) {
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = "triangle";
          o.frequency.value = f / 2;
          o.detune.value = det;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.18, t + 2.5);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 9.5);
          o.connect(g).connect(this.musicGain);
          o.start(t);
          o.stop(t + 10);
        }
      }
      i++;
    };
    playChord();
    this.musicTimer = window.setInterval(playChord, 8000);
  }
  private stopMusic() {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
    if (this.musicGain && this.ctx) {
      const g = this.musicGain;
      g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 1.2);
      setTimeout(() => g.disconnect(), 1500);
    }
    this.musicGain = null;
  }
}

export const sfx = new SoundEngine();
