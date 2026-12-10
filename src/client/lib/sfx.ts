/**
 * CONFLUENCE's audio (docs/AUDIO.md): everything is made in the browser, so there are no audio files,
 * no third-party recordings and nothing to licence.
 *
 * - **Music**: generative Roman / Mediterranean ambience in D Dorian: a low drone, slow string
 *   chords, a plucked lyre that improvises over them and, during a match, a soft frame drum. It is
 *   built bar by bar, so it never loops audibly and never restarts when the screen changes.
 * - **Effects**: short synthesised cues for every interaction (`SfxName`).
 * - **Voice**: a narrator speaking short lines through the device's own speech voices
 *   (`speechSynthesis`); never two at once, and a more important line replaces a lesser one.
 *
 * Nothing plays before the first tap or key press (browser autoplay rules). Volumes and mutes are
 * kept per browser.
 */
import {
  loadPrefs,
  OLD_KEY,
  PREF_KEY,
  type AudioPrefs,
  type Channel,
  type Scene,
  type SfxName,
} from "./audioPrefs.ts";
export * from "./audioPrefs.ts";

/** D Dorian, from D3. Music and the lyre use this palette so every cue sits in the same key. */
const D = 146.83;
const ratio = (semi: number) => D * 2 ** (semi / 12);
/** Scale degrees (semitones from D) of D Dorian: D E F G A B C. */
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
/** i – VII – IV – v, i – III – VII – i: slow, modal, a little mysterious. */
const PROGRESSION = [
  [0, 7, 15],
  [-2, 5, 14],
  [-7, 0, 9],
  [-5, 2, 10],
  [0, 7, 15],
  [-9, 3, 12],
  [-2, 5, 14],
  [0, 7, 12],
];
const BPM = 66;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private drumGain: GainNode | null = null;
  private drone: OscillatorNode[] = [];
  private musicTimer: number | null = null;
  private nextBar = 0;
  private bar = 0;
  private noiseBuf: AudioBuffer | null = null;
  private scene: Scene = "menu";
  private recent = new Map<SfxName, number>();
  private burst: number[] = [];
  private listeners = new Set<() => void>();
  prefs: AudioPrefs;

  constructor() {
    let raw: string | null = null;
    let old: string | null = null;
    try {
      raw = localStorage.getItem(PREF_KEY);
      old = localStorage.getItem(OLD_KEY);
    } catch {
      /* storage unavailable */
    }
    this.prefs = loadPrefs(raw, old);
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", () => {
        if (!this.ctx) return;
        if (document.visibilityState === "hidden") {
          void this.ctx.suspend();
          voice.cancel();
        } else void this.ctx.resume();
      });
  }

  // ── settings ────────────────────────────────────────────────────────────────────────────────
  /** Effects audible (kept for the existing toggles). */
  get sfxOn() {
    return !this.prefs.muted && this.prefs.sfx.on;
  }
  get musicOn() {
    return !this.prefs.muted && this.prefs.music.on;
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private persist() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs));
    } catch {
      /* storage unavailable */
    }
    this.applyLevels();
    this.listeners.forEach((f) => f());
  }
  setMuted(muted: boolean) {
    this.prefs = { ...this.prefs, muted };
    if (muted) voice.cancel();
    this.persist();
  }
  setChannel(c: Channel, v: Partial<{ on: boolean; volume: number }>) {
    this.prefs = { ...this.prefs, [c]: { ...this.prefs[c], ...v } };
    if (c === "voice" && v.on === false) voice.cancel();
    this.persist();
  }
  setSfx(on: boolean) {
    this.setChannel("sfx", { on });
  }
  setMusic(on: boolean) {
    this.setChannel("music", { on });
  }
  /** Level of a channel right now, 0 when muted. */
  level(c: Channel) {
    return this.prefs.muted || !this.prefs[c].on ? 0 : this.prefs[c].volume;
  }

  private applyLevels() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxBus?.gain.setTargetAtTime(this.level("sfx"), t, 0.05);
    // Music sits well under the effects: full slider is still a background level.
    this.musicBus?.gain.setTargetAtTime(this.level("music") * 0.55, t, 0.6);
    if (this.level("music") > 0) this.startMusic();
    else this.stopMusic();
  }

  /** Must be called from a user gesture at least once (browser autoplay policy). */
  unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.6;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicBus.connect(this.master);
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = impulse(ctx, 3.2);
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      this.reverb.connect(wet).connect(this.musicBus);
      const len = ctx.sampleRate;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyLevels();
    }
    if (this.ctx.state === "suspended" && document.visibilityState !== "hidden") void this.ctx.resume();
  }

  /** Menu and lobby: calm. Match: the frame drum joins. The music itself never restarts. */
  setScene(scene: Scene) {
    if (scene === this.scene) return;
    this.scene = scene;
    if (this.ctx && this.drumGain)
      this.drumGain.gain.setTargetAtTime(scene === "match" ? 1 : 0, this.ctx.currentTime, 2);
  }

  // ── voice ───────────────────────────────────────────────────────────────────────────────────
  /** Speak one short narrator line. Lower-priority lines never interrupt and are dropped if busy. */
  say(text: string, priority = 1) {
    if (this.prefs.muted || !this.prefs.voice.on) return;
    voice.say(text, priority, this.prefs.voice.volume);
  }

  // ── synthesis helpers ───────────────────────────────────────────────────────────────────────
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
    o.connect(g).connect(this.sfxBus!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(
    dur: number,
    opts: {
      at?: number;
      gain?: number;
      from?: number;
      to?: number;
      q?: number;
      out?: AudioNode;
      when?: number;
    } = {},
  ) {
    const ctx = this.ctx!;
    const t = opts.when ?? ctx.currentTime + (opts.at ?? 0);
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
    src
      .connect(f)
      .connect(g)
      .connect(opts.out ?? this.sfxBus!);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /** A plucked string (lyre / kithara): bright attack, quick decay, a little body resonance. */
  private pluck(freq: number, when: number, gain: number, out: AudioNode, len = 2.2) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(freq * 9, when);
    lp.frequency.exponentialRampToValueAtTime(freq * 2, when + 0.6);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    for (const [mult, type, lvl] of [
      [1, "triangle", 1],
      [2, "sine", 0.35],
      [3, "sine", 0.12],
    ] as const) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = type;
      o.frequency.value = freq * mult;
      og.gain.value = lvl;
      o.connect(og).connect(lp);
      o.start(when);
      o.stop(when + len + 0.05);
    }
    lp.connect(g).connect(out);
    return g;
  }

  /** Effects: a burst of more than four cues inside a quarter second is thinned out. */
  play(name: SfxName) {
    if (!this.sfxOn || !this.ctx || this.ctx.state !== "running") return;
    const now = performance.now();
    if (now - (this.recent.get(name) ?? 0) < 70) return;
    this.burst = this.burst.filter((t) => now - t < 250);
    if (this.burst.length >= 4 && name !== "victory" && name !== "coreTake") return;
    this.burst.push(now);
    this.recent.set(name, now);
    this.render(name);
  }

  private render(name: SfxName) {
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
      case "open":
        this.noise(0.22, { from: 500, to: 2200, gain: 0.05 });
        T(587, 0.12, { gain: 0.05, type: "triangle", at: 0.04 });
        break;
      case "close":
        this.noise(0.2, { from: 2000, to: 500, gain: 0.04 });
        T(440, 0.1, { gain: 0.04, type: "triangle", at: 0.03 });
        break;
      case "confirm":
        T(587, 0.1, { gain: 0.1, type: "triangle" });
        T(880, 0.18, { gain: 0.1, type: "triangle", at: 0.07 });
        T(1175, 0.2, { gain: 0.04, at: 0.12 });
        break;
      case "cancel":
        T(523, 0.12, { gain: 0.07, type: "triangle", slideTo: 392 });
        break;
      case "resolve":
        this.noise(0.6, { from: 200, to: 1600, gain: 0.07 });
        T(147, 0.7, { gain: 0.14, type: "triangle", attack: 0.03 });
        T(220, 0.7, { gain: 0.08, type: "triangle", attack: 0.03, at: 0.05 });
        break;
      case "attack":
        for (let i = 0; i < 4; i++) this.noise(0.09, { from: 300, to: 900, gain: 0.08, at: i * 0.11, q: 2 });
        T(220, 0.35, { gain: 0.06, type: "sawtooth", at: 0.1, slideTo: 330 });
        break;
      case "hit":
        T(110, 0.4, { gain: 0.22, slideTo: 55 });
        this.noise(0.25, { from: 3000, to: 500, gain: 0.12 });
        T(659, 0.3, { gain: 0.07, type: "triangle", at: 0.18 });
        T(880, 0.4, { gain: 0.06, type: "triangle", at: 0.26 });
        break;
      case "defend":
        T(262, 0.25, { gain: 0.14, type: "square", attack: 0.004 });
        this.noise(0.18, { from: 1500, to: 4000, gain: 0.08, q: 4 });
        T(392, 0.5, { gain: 0.08, type: "triangle", at: 0.12 });
        break;
      case "reinforce":
        for (let i = 0; i < 3; i++) T(294 + i * 74, 0.18, { gain: 0.07, type: "triangle", at: i * 0.09 });
        break;
      case "mission":
        [587, 740, 880, 1175].forEach((f, i) => T(f, 0.45, { gain: 0.08, type: "triangle", at: i * 0.08 }));
        T(1760, 0.8, { gain: 0.03, at: 0.32 });
        break;
      case "coreTake":
        [294, 440, 587].forEach((f, i) => {
          T(f, 0.9, { gain: 0.1, type: "sawtooth", at: i * 0.16, attack: 0.04 });
          T(f * 2, 0.7, { gain: 0.03, type: "triangle", at: i * 0.16 });
        });
        T(147, 1.4, { gain: 0.16, at: 0.32, attack: 0.05 });
        this.noise(0.8, { from: 200, to: 900, gain: 0.05, at: 0.32 });
        break;
      case "coreLost":
        T(440, 0.5, { gain: 0.09, type: "sawtooth", slideTo: 349 });
        T(349, 0.8, { gain: 0.08, type: "sawtooth", at: 0.35, slideTo: 294 });
        T(110, 1, { gain: 0.12, at: 0.35 });
        break;
      case "coreHold":
        T(587, 0.25, { gain: 0.08, type: "triangle" });
        T(880, 0.6, { gain: 0.07, type: "triangle", at: 0.14 });
        break;
      case "defeat":
        [440, 392, 349, 294].forEach((f, i) => T(f, 0.6, { gain: 0.08, type: "triangle", at: i * 0.22 }));
        T(147, 1.6, { gain: 0.1, at: 0.66 });
        break;
      case "rematch":
        this.noise(0.4, { from: 400, to: 3000, gain: 0.06 });
        [294, 440, 587].forEach((f, i) => T(f, 0.3, { gain: 0.08, type: "triangle", at: 0.1 + i * 0.08 }));
        break;
    }
  }

  // ── music ───────────────────────────────────────────────────────────────────────────────────
  private startMusic() {
    const ctx = this.ctx;
    if (!ctx || this.musicTimer !== null) return;
    // The drone: D and A an octave down, through a slowly breathing low-pass.
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320;
    const lfo = ctx.createOscillator();
    const lfoAmt = ctx.createGain();
    lfo.frequency.value = 0.05;
    lfoAmt.gain.value = 120;
    lfo.connect(lfoAmt).connect(lp.frequency);
    const dg = ctx.createGain();
    dg.gain.value = 0.0001;
    dg.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 6);
    lp.connect(dg).connect(this.musicBus!);
    dg.connect(this.reverb!);
    this.drone = [ratio(-12), ratio(-5), ratio(-12) * 1.003].map((f) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.connect(lp);
      o.start();
      return o;
    });
    this.drone.push(lfo);
    lfo.start();
    this.drumGain = ctx.createGain();
    this.drumGain.gain.value = this.scene === "match" ? 1 : 0;
    this.drumGain.connect(this.musicBus!);
    this.nextBar = ctx.currentTime + 0.3;
    const pump = () => {
      if (!this.ctx) return;
      while (this.nextBar < this.ctx.currentTime + 1.6) {
        this.scheduleBar(this.bar++, this.nextBar);
        this.nextBar += BAR;
      }
    };
    pump();
    this.musicTimer = window.setInterval(pump, 400);
  }

  private stopMusic() {
    if (this.musicTimer === null || !this.ctx) return;
    window.clearInterval(this.musicTimer);
    this.musicTimer = null;
    const t = this.ctx.currentTime;
    for (const o of this.drone) o.stop(t + 1.5);
    this.drone = [];
    this.drumGain?.gain.setTargetAtTime(0, t, 0.3);
    this.drumGain = null;
  }

  /** One bar: string chord on even bars, an improvised lyre line, and the drum in a match. */
  private scheduleBar(b: number, t: number) {
    const ctx = this.ctx!;
    const out = this.musicBus!;
    const chord = PROGRESSION[(b >> 1) % PROGRESSION.length]!;
    if (b % 2 === 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 900;
      const g = ctx.createGain();
      const len = BAR * 2 + 2;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.045, t + 2.2);
      g.gain.setValueAtTime(0.045, t + len - 2.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      lp.connect(g);
      g.connect(out);
      g.connect(this.reverb!);
      for (const semi of chord)
        for (const det of [-7, 7]) {
          const o = ctx.createOscillator();
          o.type = "sawtooth";
          o.frequency.value = ratio(semi);
          o.detune.value = det;
          o.connect(lp);
          o.start(t);
          o.stop(t + len + 0.1);
        }
    }
    // Lyre: chord tones and passing notes of D Dorian, more often during a match.
    const busy = this.scene === "match" ? 0.42 : 0.26;
    const lyre = ctx.createGain();
    lyre.gain.value = 1;
    lyre.connect(out);
    lyre.connect(this.reverb!);
    let last = 12 + chord[1]!;
    for (let step = 0; step < 8; step++) {
      if (Math.random() > (step % 2 === 0 ? busy + 0.1 : busy * 0.6)) continue;
      const useChord = Math.random() < 0.6;
      let semi: number;
      if (useChord) semi = 12 + chord[Math.floor(Math.random() * chord.length)]!;
      else {
        const deg = DORIAN[Math.floor(Math.random() * DORIAN.length)]!;
        semi = 12 + deg + (Math.random() < 0.3 ? 12 : 0);
      }
      // Melodic: avoid leaps over an octave.
      while (semi - last > 9) semi -= 12;
      while (last - semi > 9) semi += 12;
      last = semi;
      this.pluck(
        ratio(semi),
        t + step * (BEAT / 2) + Math.random() * 0.02,
        0.05 + Math.random() * 0.02,
        lyre,
      );
    }
    // Frame drum (only heard in a match; its gain fades in and out with the scene).
    if (this.drumGain) {
      const hits: [number, number][] = [
        [0, 1],
        [2, 0.55],
        [3.5, 0.35],
      ];
      if (b % 4 === 3) hits.push([3.75, 0.3]);
      for (const [beat, v] of hits) {
        const when = t + beat * BEAT;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.setValueAtTime(95, when);
        o.frequency.exponentialRampToValueAtTime(48, when + 0.25);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(0.16 * v, when + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.45);
        o.connect(g).connect(this.drumGain);
        o.start(when);
        o.stop(when + 0.5);
        this.noise(0.08, { when, from: 1800, to: 900, gain: 0.03 * v, out: this.drumGain, q: 0.8 });
      }
    }
  }
}

/** A short reverb tail made from decaying noise (stereo). */
function impulse(ctx: AudioContext, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
  }
  return buf;
}

/**
 * The narrator, through the device's speech voices. One line at a time: while a line is speaking,
 * a lower- or equal-priority line is dropped and a higher one interrupts it. Ordinary lines also
 * keep a short gap so the narrator never chatters.
 */
class Voice {
  private speaking = 0;
  private lastAt = 0;
  private chosen: SpeechSynthesisVoice | null = null;

  get available() {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  private pick(): SpeechSynthesisVoice | null {
    if (this.chosen) return this.chosen;
    const all = window.speechSynthesis.getVoices();
    const en = all.filter((v) => v.lang.toLowerCase().startsWith("en"));
    const rank = (v: SpeechSynthesisVoice) =>
      (v.lang.toLowerCase() === "en-gb" ? 4 : 0) +
      (/daniel|george|arthur|male|uk english/i.test(v.name) ? 2 : 0) +
      (v.localService ? 1 : 0);
    this.chosen = en.sort((a, b) => rank(b) - rank(a))[0] ?? null;
    return this.chosen;
  }

  say(text: string, priority: number, volume: number) {
    if (!this.available) return;
    const synth = window.speechSynthesis;
    const now = performance.now();
    const busy = synth.speaking || synth.pending;
    if (busy && priority <= this.speaking) return;
    if (!busy && priority < 3 && now - this.lastAt < 2500) return;
    if (busy) synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = this.pick();
    if (v) u.voice = v;
    u.lang = v?.lang ?? "en-GB";
    u.rate = 0.96;
    u.pitch = 0.88;
    u.volume = volume;
    u.onend = u.onerror = () => {
      this.speaking = 0;
    };
    this.speaking = priority;
    this.lastAt = now;
    synth.speak(u);
  }

  cancel() {
    if (!this.available) return;
    this.speaking = 0;
    window.speechSynthesis.cancel();
  }
}

const voice = new Voice();
export const voiceAvailable = () => voice.available;
export const sfx = new SoundEngine();
