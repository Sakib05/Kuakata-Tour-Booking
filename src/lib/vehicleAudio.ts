/**
 * Immersive vehicle audio for the journey — 100 % original, procedurally synthesised with the Web Audio API
 * (no sample files, so there are no licences to track, nothing to download and nothing that audibly loops).
 *
 *  - Own bus: diesel engine (AudioWorklet: per-cylinder firing pulses with jitter, gearbox model with audible up/down
 *    shifts and clutch dips, load-dependent muffling), road / tyre noise, wind, expansion-joint thumps on bridges,
 *    air-brake hiss, idle lope.
 *  - Traffic: every close vehicle gets its own positional voice (HRTF/equal-power PannerNode, inverse-distance
 *    attenuation, air-absorption low-pass, manual Doppler, pass-by "whoosh"), with different engines for cars, SUVs,
 *    trucks, coaches, motorcycles and CNG auto-rickshaws.
 *  - Horns: the player's air horn (hold to sound), plus other vehicles' horns that differ per vehicle type, are positional,
 *    rate-limited and never stack beyond two at once.
 *  - Mixing: sub-buses -> cabin low-pass -> master -> compressor/limiter, mute + volume, smooth fades.
 *  - Mobile: the AudioContext is only created / resumed inside a user gesture (pointerdown / touchend / keydown / click).
 */
import { useSyncExternalStore } from "react";

export type SoundVehicle = { id: number; kind: string; x: number; y: number; z: number; v: number; dir: number };
export interface HornReq {
  vid: number;
  kind: string;
  dur: number;
  toots: number;
}
export interface AudioFrame {
  dt: number;
  speed: number;
  acc: number;
  playing: boolean;
  jam: number;
  braking: boolean;
  onBridge: boolean;
  inTown: number;
  coast: number;
  night: number;
  overtakeHorn: number;
  cam: { px: number; py: number; pz: number; fx: number; fy: number; fz: number; ux: number; uy: number; uz: number };
  vehicles: SoundVehicle[];
  horns: HornReq[];
}

export interface AudioUiState {
  muted: boolean;
  volume: number;
  ready: boolean;
  horn: boolean;
}

const LS = "kuakata.audio.v2";
let ui: AudioUiState = { muted: false, volume: 0.8, ready: false, horn: false };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const setUi = (p: Partial<AudioUiState>) => {
  ui = { ...ui, ...p };
  emit();
};
export function useAudioUi(): AudioUiState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => ui,
    () => ui,
  );
}

/* ------------------------------------------------------------------ */
/*  Engine AudioWorklet (inline source, loaded from a Blob URL)         */
/* ------------------------------------------------------------------ */

const WORKLET = /* js */ `
class Engine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 700, minValue: 100, maxValue: 4000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0.2, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.ph = 0; this.env = 0; this.y1 = 0; this.y2 = 0; this.k = 0; this.kn = 0;
    this.cyl = 0; this.seed = (Math.random() * 4294967295) >>> 0;
    this.amps = [1, 0.86, 1.08, 0.93, 1.04, 0.9];
    this.hp = 0; this.nz = 0; this.slow = 0; this.rpmS = 700; this.jit = 0;
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  process(inputs, outputs, p) {
    const out = outputs[0][0];
    const rpmT = p.rpm[0], load = p.load[0];
    const sr = sampleRate;
    for (let i = 0; i < out.length; i++) {
      this.rpmS += (rpmT - this.rpmS) * 0.0006;
      const fire = (this.rpmS / 60) * 3 * (1 + this.jit);
      this.ph += fire / sr;
      if (this.ph >= 1) {
        this.ph -= 1;
        this.cyl = (this.cyl + 1) % 6;
        this.env = this.amps[this.cyl] * (0.82 + 0.36 * this.rnd()) * (0.55 + 0.7 * load);
        this.k = 1;
        this.jit = (this.rnd() - 0.5) * 0.035 * (1.2 - load);
        if (this.rnd() < 0.02) this.amps[this.cyl] = 0.8 + 0.4 * this.rnd();
      }
      const t = this.ph;
      // combustion thump (damped low sine) + noisy burst + diesel knock tick
      let s = this.env * Math.exp(-t * 7.5) * Math.sin(6.2831853 * t * 2.1) * 1.2;
      s += this.env * Math.exp(-t * 3) * Math.sin(6.2831853 * t * 1.0) * 0.5;
      const n = this.rnd() * 2 - 1;
      s += n * this.env * Math.exp(-t * 26) * 0.55 * (0.4 + load);
      this.hp += 0.2 * (n - this.hp);
      s += (n - this.hp) * this.k * 0.28 * (0.3 + load);
      this.k *= 0.9985 - 0.0035;
      const cut = 160 + this.rpmS * 0.5 + load * 650;
      const a1 = 1 - Math.exp(-6.2831853 * cut / sr);
      const a2 = 1 - Math.exp(-6.2831853 * cut * 2.4 / sr);
      this.y1 += a1 * (s - this.y1);
      this.y2 += a2 * (this.y1 - this.y2);
      out[i] = Math.tanh(this.y2 * 1.8) * 0.85;
    }
    return true;
  }
}
registerProcessor('kt-engine', Engine);
`;

/* ------------------------------------------------------------------ */
/*  Vehicle voice parameters                                           */
/* ------------------------------------------------------------------ */

interface VoiceSpec {
  base: number;
  perV: number;
  saw: number;
  lp: number;
  gain: number;
  noise: number;
  wob: number;
}
const VOICE: Record<string, VoiceSpec> = {
  sedan: { base: 52, perV: 2.5, saw: 0.8, lp: 900, gain: 0.5, noise: 0.5, wob: 0 },
  suv: { base: 46, perV: 2.3, saw: 0.8, lp: 760, gain: 0.58, noise: 0.55, wob: 0 },
  truck: { base: 27, perV: 1.9, saw: 1, lp: 520, gain: 1.0, noise: 0.8, wob: 0.0 },
  coach: { base: 30, perV: 1.7, saw: 0.9, lp: 560, gain: 0.85, noise: 0.7, wob: 0 },
  bike: { base: 78, perV: 6.8, saw: 1, lp: 2600, gain: 0.5, noise: 0.25, wob: 0 },
  cng: { base: 40, perV: 3.2, saw: 0.7, lp: 1300, gain: 0.5, noise: 0.3, wob: 14 },
};

interface HornSpec {
  freqs: number[];
  wave: OscillatorType;
  lp: number;
  gain: number;
  drop: number;
}
const HORN: Record<string, HornSpec> = {
  sedan: { freqs: [420, 524], wave: "square", lp: 2300, gain: 0.34, drop: 0 },
  suv: { freqs: [366, 462], wave: "square", lp: 2000, gain: 0.38, drop: 0 },
  truck: { freqs: [165, 207, 247], wave: "sawtooth", lp: 1500, gain: 0.5, drop: 0.05 },
  coach: { freqs: [213, 268, 338], wave: "sawtooth", lp: 1700, gain: 0.46, drop: 0.04 },
  bike: { freqs: [880, 1110], wave: "square", lp: 3800, gain: 0.2, drop: 0 },
  cng: { freqs: [640, 810], wave: "square", lp: 3000, gain: 0.26, drop: 0 },
  player: { freqs: [148, 186, 224, 280], wave: "sawtooth", lp: 1600, gain: 0.62, drop: 0.05 },
};

const SOUND_SPEED = 343;
const MAX_VOICES = 6;
const VOICE_RANGE = 120;

interface Voice {
  id: number;
  kind: string;
  o1: OscillatorNode;
  o2: OscillatorNode;
  lp: BiquadFilterNode;
  gEng: GainNode;
  nSrc: AudioBufferSourceNode;
  nBp: BiquadFilterNode;
  gNoise: GainNode;
  air: BiquadFilterNode;
  fade: GainNode;
  pan: PannerNode;
  lfo?: OscillatorNode;
  pitch: number;
  prevD: number;
  vr: number;
  born: number;
  dying: number;
  lastSeen: number;
}

interface HornVoice {
  vid: number;
  oscs: OscillatorNode[];
  gain: GainNode;
  pan: PannerNode | null;
  end: number;
  last: { x: number; y: number; z: number };
}

const GEAR_K = [300, 190, 125, 90, 68]; // rpm per m/s in gears 1-5

class VehicleAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private cabin!: BiquadFilterNode;
  private busEng!: GainNode;
  private busRoad!: GainNode;
  private busTraffic!: GainNode;
  private busHorn!: GainNode;
  private busAmb!: GainNode;
  private engNode: AudioWorkletNode | null = null;
  private engOsc: OscillatorNode[] = [];
  private engLp!: BiquadFilterNode;
  private engGain!: GainNode;
  private rpmParam: AudioParam | null = null;
  private loadParam: AudioParam | null = null;
  private fallbackLp: BiquadFilterNode | null = null;
  private noiseBuf!: AudioBuffer;
  private roadBp!: BiquadFilterNode;
  private roadGain!: GainNode;
  private rumbleGain!: GainNode;
  private windGain!: GainNode;
  private windHp!: BiquadFilterNode;
  private townGain!: GainNode;
  private surfGain!: GainNode;
  private voices = new Map<number, Voice>();
  private horns: HornVoice[] = [];
  private playerHorn: HornVoice | null = null;
  private hornHeld = false;
  private hornSince = 0;
  private initStarted = false;
  private listenGain = 0.3;
  private active = true;
  // engine model
  private gear = 1;
  private rpm = 650;
  private shiftT = 0;
  private lastSpeed = 0;
  private distAcc = 0;
  private stopped = true;
  private bumpT = 2;
  private surfPhase = 0;
  private wasBraking = false;

  /* ---------------- lifecycle ---------------- */

  constructor() {
    if (typeof window === "undefined") return;
    try {
      const s = JSON.parse(localStorage.getItem(LS) ?? "null") as Partial<AudioUiState> | null;
      if (s) ui = { ...ui, muted: !!s.muted, volume: typeof s.volume === "number" ? Math.min(1, Math.max(0, s.volume)) : 0.8 };
    } catch {
      /* private mode */
    }
    const go = () => {
      void this.unlock();
    };
    const evs = ["pointerdown", "touchend", "keydown", "click"] as const;
    const once = () => {
      go();
      if (this.ctx) evs.forEach((e) => window.removeEventListener(e, once, true));
    };
    evs.forEach((e) => window.addEventListener(e, once, { capture: true, passive: true }));
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (this.active) void this.ctx.resume();
    });
    window.addEventListener("keydown", (e) => {
      if ((e.key === "h" || e.key === "H") && !e.repeat && !(e.target as HTMLElement | null)?.closest?.("input,textarea,select")) this.hornDown();
    });
    window.addEventListener("keyup", (e) => {
      if (e.key === "h" || e.key === "H") this.hornUp();
    });
  }

  /** Create (first call) / resume the audio graph. Must run inside a user gesture on mobile browsers. */
  async unlock() {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      if (this.initStarted) return;
      this.initStarted = true;
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor({ latencyHint: "interactive" });
      } catch {
        return;
      }
      await this.build(this.ctx);
    }
    if (this.ctx && this.ctx.state !== "running" && this.active) await this.ctx.resume().catch(() => undefined);
  }

  private async build(ctx: AudioContext) {
    const g = (v = 1) => {
      const n = ctx.createGain();
      n.gain.value = v;
      return n;
    };
    this.master = g(0);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;
    this.master.connect(comp).connect(ctx.destination);
    // outside sounds reach the passenger through the glass / body: gentle low-pass + slight level cut
    this.cabin = ctx.createBiquadFilter();
    this.cabin.type = "lowpass";
    this.cabin.frequency.value = 5200;
    this.cabin.Q.value = 0.5;
    this.cabin.connect(this.master);
    this.busEng = g(0.9);
    this.busRoad = g(0.9);
    this.busTraffic = g(1.0);
    this.busHorn = g(1.0);
    this.busAmb = g(0.9);
    this.busEng.connect(this.master);
    this.busRoad.connect(this.master);
    this.busAmb.connect(this.cabin);
    this.busTraffic.connect(this.cabin);
    this.busHorn.connect(this.master);

    // shared noise buffer (long, random: no audible loop)
    const len = ctx.sampleRate * 7;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }

    // ---- own engine ----
    this.engLp = ctx.createBiquadFilter();
    this.engLp.type = "lowpass";
    this.engLp.frequency.value = 900;
    this.engGain = g(0.0);
    let usedWorklet = false;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const node = new AudioWorkletNode(ctx, "kt-engine", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
        node.connect(this.engLp);
        this.engNode = node;
        this.rpmParam = node.parameters.get("rpm") ?? null;
        this.loadParam = node.parameters.get("load") ?? null;
        usedWorklet = true;
      } catch {
        usedWorklet = false;
      }
    }
    if (!usedWorklet) {
      // fallback: detuned saw + square stack with firing-rate amplitude modulation
      const fl = ctx.createBiquadFilter();
      fl.type = "lowpass";
      fl.frequency.value = 400;
      fl.connect(this.engLp);
      this.fallbackLp = fl;
      for (const [type, mult, vol] of [["sawtooth", 1, 0.5], ["square", 2, 0.18], ["sawtooth", 0.5, 0.4]] as [OscillatorType, number, number][]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = 30 * mult;
        const og = g(vol);
        o.connect(og).connect(fl);
        o.start();
        this.engOsc.push(o);
      }
    }
    this.engLp.connect(this.engGain).connect(this.busEng);

    // ---- road, tyre, wind ----
    const noise = (gain: GainNode) => {
      const s = ctx.createBufferSource();
      s.buffer = this.noiseBuf;
      s.loop = true;
      s.loopStart = Math.random() * 2;
      s.start(0, Math.random() * 5);
      s.connect(gain);
      return s;
    };
    const roadIn = g(1);
    noise(roadIn);
    this.roadBp = ctx.createBiquadFilter();
    this.roadBp.type = "bandpass";
    this.roadBp.frequency.value = 400;
    this.roadBp.Q.value = 0.7;
    this.roadGain = g(0);
    roadIn.connect(this.roadBp).connect(this.roadGain).connect(this.busRoad);
    const rumbleIn = g(1);
    noise(rumbleIn);
    const rumbleLp = ctx.createBiquadFilter();
    rumbleLp.type = "lowpass";
    rumbleLp.frequency.value = 110;
    this.rumbleGain = g(0);
    rumbleIn.connect(rumbleLp).connect(this.rumbleGain).connect(this.busRoad);
    const windIn = g(1);
    noise(windIn);
    this.windHp = ctx.createBiquadFilter();
    this.windHp.type = "highpass";
    this.windHp.frequency.value = 500;
    this.windGain = g(0);
    windIn.connect(this.windHp).connect(this.windGain).connect(this.busRoad);

    // ---- ambience ----
    const townIn = g(1);
    noise(townIn);
    const townBp = ctx.createBiquadFilter();
    townBp.type = "bandpass";
    townBp.frequency.value = 520;
    townBp.Q.value = 0.5;
    this.townGain = g(0);
    townIn.connect(townBp).connect(this.townGain).connect(this.busAmb);
    const surfIn = g(1);
    noise(surfIn);
    const surfLp = ctx.createBiquadFilter();
    surfLp.type = "lowpass";
    surfLp.frequency.value = 700;
    this.surfGain = g(0);
    surfIn.connect(surfLp).connect(this.surfGain).connect(this.busAmb);

    this.applyMaster();
    setUi({ ready: true });
  }

  /* ---------------- UI controls ---------------- */

  private applyMaster() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const level = ui.muted || !this.active ? 0 : ui.volume * this.listenGain * 3.0;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(level, t, ui.muted ? 0.08 : 0.35);
  }
  private persist() {
    try {
      localStorage.setItem(LS, JSON.stringify({ muted: ui.muted, volume: ui.volume }));
    } catch {
      /* ignore */
    }
  }
  setMuted(m: boolean) {
    setUi({ muted: m });
    this.persist();
    void this.unlock();
    this.applyMaster();
  }
  toggleMute() {
    this.setMuted(!ui.muted);
  }
  setVolume(v: number) {
    setUi({ volume: Math.min(1, Math.max(0, v)) });
    this.persist();
    this.applyMaster();
  }
  /** Passenger view: 1 = inside the seat, smaller = overview (listening from outside the cabin) */
  setListen(level: number) {
    this.listenGain = level;
    this.applyMaster();
  }
  setActive(a: boolean) {
    this.active = a;
    if (this.ctx) {
      if (a) void this.ctx.resume();
      this.applyMaster();
    }
  }

  /* ---------------- horns ---------------- */

  hornDown() {
    if (this.hornHeld) return;
    this.hornHeld = true;
    this.hornSince = performance.now();
    setUi({ horn: true });
    void this.unlock().then(() => {
      if (this.hornHeld && !this.playerHorn) this.playerHorn = this.startHorn("player", -1, null, 0.62);
    });
  }
  hornUp() {
    if (!this.hornHeld) return;
    this.hornHeld = false;
    setUi({ horn: false });
    if (this.playerHorn) {
      this.releaseHorn(this.playerHorn, 0.14);
      this.playerHorn = null;
    }
  }
  /** Quick programmatic honk of the player's horn (e.g. before overtaking). */
  honk(toots: number) {
    if (!this.ctx || ui.muted || this.playerHorn) return;
    const ctx = this.ctx;
    for (let i = 0; i < toots; i++) {
      window.setTimeout(() => {
        if (this.hornHeld || !this.ctx) return;
        const h = this.startHorn("player", -1, null, 0.5);
        window.setTimeout(() => this.releaseHorn(h, 0.08), 240);
      }, i * 420);
    }
    void ctx;
  }

  private startHorn(kind: string, vid: number, pos: { x: number; y: number; z: number } | null, level: number): HornVoice {
    const ctx = this.ctx!;
    const spec = HORN[kind] ?? HORN.sedan;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = spec.lp;
    const sat = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 1.6);
    }
    sat.curve = curve;
    const oscs: OscillatorNode[] = [];
    const jitter = 1 + (Math.random() - 0.5) * 0.03;
    spec.freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = spec.wave;
      o.frequency.value = f * jitter * (1 + (i - 1) * 0.0015);
      const og = ctx.createGain();
      og.gain.value = 1 / spec.freqs.length;
      o.connect(og).connect(sat);
      o.start();
      oscs.push(o);
    });
    sat.connect(lp).connect(gain);
    let pan: PannerNode | null = null;
    if (pos) {
      pan = this.makePanner(ctx, 9, 1.1);
      pan.positionX.value = pos.x;
      pan.positionY.value = pos.y;
      pan.positionZ.value = pos.z;
      gain.connect(pan).connect(this.busTraffic);
    } else gain.connect(this.busHorn);
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(spec.gain * level, t + 0.022);
    return { vid, oscs, gain, pan, end: Infinity, last: pos ?? { x: 0, y: 0, z: 0 } };
  }

  private releaseHorn(h: HornVoice, rel: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    h.gain.gain.cancelScheduledValues(t);
    h.gain.gain.setValueAtTime(h.gain.gain.value, t);
    h.gain.gain.linearRampToValueAtTime(0, t + rel);
    h.oscs.forEach((o) => {
      o.frequency.setTargetAtTime(o.frequency.value * 0.96, t, rel * 0.6);
      o.stop(t + rel + 0.05);
    });
    window.setTimeout(() => {
      h.gain.disconnect();
      h.pan?.disconnect();
    }, (rel + 0.2) * 1000);
    h.end = 0;
  }

  /** another vehicle honks: pattern of `toots` short notes, positional */
  private otherHorn(req: HornReq, v: SoundVehicle | undefined) {
    if (!this.ctx || !v) return;
    if (this.horns.filter((h) => h.end > 0).length >= 2) return;
    const dist = Math.hypot(v.x, v.y, v.z);
    if (dist > 170) return;
    const toot = Math.min(1.5, req.dur);
    const kind = req.kind === "truck" || req.kind === "coach" ? req.kind : req.kind;
    let k = 0;
    const play = () => {
      if (!this.ctx) return;
      const h = this.startHorn(kind, req.vid, { x: v.x, y: v.y, z: v.z }, 0.9);
      h.end = performance.now() + toot * 1000;
      this.horns.push(h);
      window.setTimeout(() => {
        this.releaseHorn(h, 0.07);
      }, toot * (req.toots > 1 ? 0.45 : 1) * 1000);
      if (++k < req.toots) window.setTimeout(play, toot * 0.45 * 1000 + 160);
    };
    play();
  }

  private makePanner(ctx: AudioContext, ref: number, roll: number) {
    const p = ctx.createPanner();
    p.panningModel = this.hrtf ? "HRTF" : "equalpower";
    p.distanceModel = "inverse";
    p.refDistance = ref;
    p.maxDistance = 400;
    p.rolloffFactor = roll;
    return p;
  }
  private hrtf = typeof navigator !== "undefined" && !/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

  /* ---------------- traffic voices ---------------- */

  private makeVoice(v: SoundVehicle, now: number): Voice | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const spec = VOICE[v.kind] ?? VOICE.sedan;
    const pitch = 0.93 + Math.random() * 0.14;
    const o1 = ctx.createOscillator();
    o1.type = "sawtooth";
    const o2 = ctx.createOscillator();
    o2.type = spec.saw > 0.9 ? "sawtooth" : "square";
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0.8;
    lp.frequency.value = spec.lp;
    const gEng = ctx.createGain();
    gEng.gain.value = 0;
    o1.connect(mix);
    const o2g = ctx.createGain();
    o2g.gain.value = 0.55;
    o2.connect(o2g).connect(mix);
    mix.connect(lp).connect(gEng);
    let lfo: OscillatorNode | undefined;
    if (spec.wob > 0) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = spec.wob * (0.8 + Math.random() * 0.4);
      const lg = ctx.createGain();
      lg.gain.value = 0.35;
      lfo.connect(lg).connect(gEng.gain);
      lfo.start();
    }
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuf;
    nSrc.loop = true;
    nSrc.start(0, Math.random() * 5);
    const nBp = ctx.createBiquadFilter();
    nBp.type = "bandpass";
    nBp.Q.value = 0.9;
    nBp.frequency.value = 900;
    const gNoise = ctx.createGain();
    gNoise.gain.value = 0;
    nSrc.connect(nBp).connect(gNoise);
    const air = ctx.createBiquadFilter();
    air.type = "lowpass";
    air.frequency.value = 9000;
    gEng.connect(air);
    gNoise.connect(air);
    const fade = ctx.createGain();
    fade.gain.value = 0;
    air.connect(fade);
    const pan = this.makePanner(ctx, v.kind === "truck" || v.kind === "coach" ? 9 : 6, 1.25);
    pan.positionX.value = v.x;
    pan.positionY.value = v.y;
    pan.positionZ.value = v.z;
    fade.connect(pan).connect(this.busTraffic);
    o1.start();
    o2.start();
    fade.gain.setTargetAtTime(1, ctx.currentTime, 0.35);
    return { id: v.id, kind: v.kind, o1, o2, lp, gEng, nSrc, nBp, gNoise, air, fade, pan, lfo, pitch, prevD: Math.hypot(v.x, v.y, v.z), vr: 0, born: now, dying: 0, lastSeen: now };
  }

  private killVoice(v: Voice) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    v.fade.gain.cancelScheduledValues(t);
    v.fade.gain.setTargetAtTime(0, t, 0.12);
    window.setTimeout(() => {
      try {
        v.o1.stop();
        v.o2.stop();
        v.nSrc.stop();
        v.lfo?.stop();
      } catch {
        /* already stopped */
      }
      v.pan.disconnect();
      v.fade.disconnect();
    }, 700);
  }

  /* ---------------- per frame ---------------- */

  update(f: AudioFrame) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || !this.master) {
      return;
    }
    const t = ctx.currentTime;
    const dt = Math.max(0.001, f.dt);
    const v = f.speed;

    // listener follows the passenger's head (so panning follows the 360° look-around)
    const L = ctx.listener;
    if (L.positionX) {
      L.positionX.value = f.cam.px;
      L.positionY.value = f.cam.py;
      L.positionZ.value = f.cam.pz;
      L.forwardX.value = f.cam.fx;
      L.forwardY.value = f.cam.fy;
      L.forwardZ.value = f.cam.fz;
      L.upX.value = f.cam.ux;
      L.upY.value = f.cam.uy;
      L.upZ.value = f.cam.uz;
    } else {
      const lx = L as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(a: number, b: number, c: number, d: number, e: number, g: number): void };
      lx.setPosition(f.cam.px, f.cam.py, f.cam.pz);
      lx.setOrientation(f.cam.fx, f.cam.fy, f.cam.fz, f.cam.ux, f.cam.uy, f.cam.uz);
    }

    /* ----- engine / gearbox model ----- */
    if (f.playing) this.stopped = v < 0.15 && this.stopped;
    let load = 0.25;
    const k = GEAR_K;
    if (v < 0.4) {
      this.gear = 1;
      this.rpm += (640 + Math.sin(t * 5.1) * 14 - this.rpm) * Math.min(1, dt * 4);
      load = 0.12;
    } else {
      let target = v * k[this.gear - 1];
      if (this.shiftT > 0) {
        this.shiftT -= dt;
        target = Math.max(850, target * 0.7); // clutch dip during the shift
        load = 0.0;
      } else {
        if (target > 2050 && this.gear < 5) {
          this.gear++;
          this.shiftT = 0.38;
        } else if (target < 950 && this.gear > 1) {
          this.gear--;
          this.shiftT = 0.3;
        }
        load = Math.min(1, Math.max(0.1, 0.35 + f.acc * 0.45 + (v / 28) * 0.15));
        if (f.acc < -0.5) load = 0.08; // engine braking / coasting
      }
      target = Math.max(680, target);
      this.rpm += (target - this.rpm) * Math.min(1, dt * (this.shiftT > 0 ? 9 : 6));
    }
    if (this.engNode && this.rpmParam && this.loadParam) {
      this.rpmParam.setTargetAtTime(this.rpm, t, 0.05);
      this.loadParam.setTargetAtTime(load, t, 0.12);
    } else if (this.engOsc.length) {
      const fire = (this.rpm / 60) * 3;
      this.engOsc[0].frequency.setTargetAtTime(fire, t, 0.05);
      this.engOsc[1].frequency.setTargetAtTime(fire * 2, t, 0.05);
      this.engOsc[2].frequency.setTargetAtTime(fire * 0.5, t, 0.05);
      this.fallbackLp?.frequency.setTargetAtTime(180 + load * 600 + this.rpm * 0.2, t, 0.1);
    }
    this.engLp.frequency.setTargetAtTime(500 + load * 1700 + this.rpm * 0.6, t, 0.1);
    const engLevel = f.playing || v > 0.2 ? 0.95 : 0.75;
    this.engGain.gain.setTargetAtTime(engLevel, t, 0.4);

    /* ----- road, tyres, wind ----- */
    const vs = Math.min(1.3, v / 24);
    this.roadBp.frequency.setTargetAtTime(220 + v * 22, t, 0.2);
    this.roadGain.gain.setTargetAtTime(Math.pow(vs, 1.25) * (f.onBridge ? 0.5 : 0.36), t, 0.25);
    this.rumbleGain.gain.setTargetAtTime(Math.pow(vs, 0.9) * 0.55, t, 0.3);
    this.windHp.frequency.setTargetAtTime(380 + v * 14, t, 0.3);
    this.windGain.gain.setTargetAtTime(Math.pow(vs, 2.2) * 0.2, t, 0.3);

    // expansion-joint thumps on bridges, random bumps elsewhere
    this.distAcc += v * dt;
    if (f.onBridge && this.distAcc > 11.5 && v > 3) {
      this.distAcc = 0;
      this.thump(0.5 * Math.min(1, v / 18), 85 + Math.random() * 20);
    } else if (!f.onBridge) {
      this.bumpT -= dt * Math.min(1, v / 20);
      if (this.bumpT <= 0 && v > 6) {
        this.bumpT = 2 + Math.random() * 6;
        this.thump(0.12 + Math.random() * 0.16, 70 + Math.random() * 40);
      }
    }

    // air brakes
    if (f.braking && !this.wasBraking && v > 2.5) this.hiss(0.22, 0.45);
    if (this.lastSpeed > 0.7 && v <= 0.7 && f.acc < 0) this.hiss(0.5, 1.1);
    if (this.lastSpeed < 0.6 && v >= 0.6 && f.acc > 0.1) this.hiss(0.3, 0.7);
    this.wasBraking = f.braking;
    this.lastSpeed = v;

    /* ----- ambience ----- */
    const crowd = Math.min(1, f.inTown * 0.6 + f.jam * 0.7);
    this.townGain.gain.setTargetAtTime(crowd * 0.1 * (1 - f.night * 0.3), t, 0.8);
    this.surfPhase += dt * 0.35;
    this.surfGain.gain.setTargetAtTime(f.coast * (0.07 + 0.05 * Math.sin(this.surfPhase)), t, 0.4);

    /* ----- traffic voices ----- */
    this.updateTraffic(f, t, dt);

    /* ----- horns ----- */
    for (const h of f.horns) {
      const veh = f.vehicles.find((x) => x.id === h.vid);
      this.otherHorn(h, veh);
    }
    if (f.overtakeHorn > 0) this.honk(2);
    // other-vehicle horns follow their vehicle
    for (let i = this.horns.length - 1; i >= 0; i--) {
      const h = this.horns[i];
      if (h.end === 0) {
        this.horns.splice(i, 1);
        continue;
      }
      const veh = f.vehicles.find((x) => x.id === h.vid);
      if (veh && h.pan) {
        h.pan.positionX.value = veh.x;
        h.pan.positionY.value = veh.y;
        h.pan.positionZ.value = veh.z;
      }
    }
    if (this.playerHorn && performance.now() - this.hornSince > 4500) this.hornUp();
  }

  private updateTraffic(f: AudioFrame, t: number, dt: number) {
    const ctx = this.ctx!;
    const now = performance.now();
    const cand = f.vehicles
      .map((v) => ({ v, d: Math.hypot(v.x, v.y, v.z) }))
      .filter((c) => c.d < VOICE_RANGE)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_VOICES);
    const keep = new Set<number>();
    for (const c of cand) {
      keep.add(c.v.id);
      let vo = this.voices.get(c.v.id);
      if (!vo) {
        vo = this.makeVoice(c.v, now) ?? undefined;
        if (!vo) continue;
        this.voices.set(c.v.id, vo);
      }
      vo.lastSeen = now;
      const spec = VOICE[c.v.kind] ?? VOICE.sedan;
      const d = c.d;
      // Doppler from the change of distance (relative radial velocity), smoothed
      const raw = (d - vo.prevD) / dt;
      vo.vr += (Math.max(-80, Math.min(80, raw)) - vo.vr) * Math.min(1, dt * 7);
      vo.prevD = d;
      const dop = SOUND_SPEED / (SOUND_SPEED + vo.vr);
      const speed = Math.abs(c.v.v);
      const fire = (spec.base + spec.perV * speed) * vo.pitch;
      vo.o1.frequency.setTargetAtTime(fire * dop, t, 0.04);
      vo.o2.frequency.setTargetAtTime(fire * 2.003 * dop, t, 0.04);
      vo.lp.frequency.setTargetAtTime(spec.lp * (0.7 + Math.min(0.8, speed / 30)), t, 0.1);
      vo.gEng.gain.setTargetAtTime(spec.gain * (0.35 + Math.min(0.65, speed / 25)) * 0.55, t, 0.1);
      // aerodynamic / tyre pass-by whoosh, strongest at the closest point of the pass
      const rel = Math.abs(vo.vr) + (c.v.dir < 0 ? 0 : 0);
      const near = Math.max(0, 1 - d / 34);
      const whoosh = spec.noise * Math.pow(Math.min(1, rel / 38), 1.3) * near * near * 1.4 + spec.noise * 0.05 * Math.min(1, speed / 25);
      vo.gNoise.gain.setTargetAtTime(whoosh, t, 0.06);
      vo.nBp.frequency.setTargetAtTime((520 + rel * 17 + speed * 12) * dop, t, 0.08);
      // air absorption: far vehicles lose the highs
      vo.air.frequency.setTargetAtTime(Math.max(1100, 9000 - d * 65), t, 0.15);
      vo.pan.positionX.value = c.v.x;
      vo.pan.positionY.value = c.v.y;
      vo.pan.positionZ.value = c.v.z;
    }
    for (const [id, vo] of this.voices) {
      if (!keep.has(id)) {
        this.killVoice(vo);
        this.voices.delete(id);
      }
    }
    void ctx;
  }

  private thump(level: number, hz: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * 0.55, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const nf = ctx.createBiquadFilter();
    nf.type = "lowpass";
    nf.frequency.value = 320;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(level * 0.9, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.busRoad);
    n.connect(nf).connect(ng).connect(this.busRoad);
    n.start(t, Math.random() * 5, 0.2);
    o.start(t);
    o.stop(t + 0.3);
  }

  private hiss(level: number, dur: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2600;
    const bp = ctx.createBiquadFilter();
    bp.type = "peaking";
    bp.frequency.value = 5200;
    bp.gain.value = 5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level * 0.3, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(hp).connect(bp).connect(g).connect(this.busRoad);
    n.start(t, Math.random() * 5, dur + 0.1);
  }

  dispose() {
    for (const vo of this.voices.values()) this.killVoice(vo);
    this.voices.clear();
    this.hornUp();
  }
}

let inst: VehicleAudio | null = null;
export function getVehicleAudio(): VehicleAudio {
  if (!inst) inst = new VehicleAudio();
  return inst;
}
export type { VehicleAudio };
