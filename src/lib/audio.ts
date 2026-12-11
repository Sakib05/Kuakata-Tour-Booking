/**
 * Procedural ambient journey audio (engine drone, road rumble, wind).
 * Nothing plays until start() is called from a user gesture.
 */
export class JourneyAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private roadGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private engineOsc: OscillatorNode[] = [];
  private muted = false;
  private playing = false;
  private started = false;

  start() {
    if (this.started) {
      void this.ctx?.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.started = true;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02; // brown-ish noise
      d[i] = last * 3.5;
    }
    const mkNoise = () => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuf;
      s.loop = true;
      s.start();
      return s;
    };

    // Road rumble
    const road = mkNoise();
    const roadF = ctx.createBiquadFilter();
    roadF.type = "lowpass";
    roadF.frequency.value = 220;
    const roadG = ctx.createGain();
    roadG.gain.value = 0.55;
    road.connect(roadF).connect(roadG).connect(master);
    this.roadGain = roadG;

    // Wind
    const wind = mkNoise();
    const windF = ctx.createBiquadFilter();
    windF.type = "bandpass";
    windF.frequency.value = 700;
    windF.Q.value = 0.6;
    const windG = ctx.createGain();
    windG.gain.value = 0.12;
    wind.connect(windF).connect(windG).connect(master);
    this.windGain = windG;

    // Engine drone
    const eg = ctx.createGain();
    eg.gain.value = 0.1;
    const ef = ctx.createBiquadFilter();
    ef.type = "lowpass";
    ef.frequency.value = 180;
    [46, 69, 92].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 0 ? "sawtooth" : "triangle";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.6 : 0.3;
      o.connect(g).connect(ef);
      o.start();
      this.engineOsc.push(o);
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 7;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 1.8;
    lfo.connect(lfoG);
    this.engineOsc.forEach((o) => lfoG.connect(o.frequency));
    lfo.start();
    ef.connect(eg).connect(master);
    this.engineGain = eg;
    this.apply();
  }

  private apply() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const level = this.muted ? 0 : this.playing ? 0.5 : 0.0;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(level, t, 0.35);
  }

  setPlaying(p: boolean) {
    this.playing = p;
    this.apply();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.apply();
  }

  /** 0..1 speed hint (highway = more wind). */
  setIntensity(i: number) {
    if (!this.ctx || !this.windGain || !this.engineGain || !this.roadGain) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.06 + 0.2 * i, t, 0.5);
    this.roadGain.gain.setTargetAtTime(0.4 + 0.4 * i, t, 0.5);
    this.engineOsc.forEach((o, k) => o.frequency.setTargetAtTime([46, 69, 92][k] * (0.95 + 0.2 * i), t, 0.8));
  }

  dispose() {
    this.engineOsc.forEach((o) => {
      try {
        o.stop();
      } catch {}
    });
    void this.ctx?.close();
    this.ctx = null;
    this.started = false;
  }
}
