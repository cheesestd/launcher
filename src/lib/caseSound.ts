export interface SoundPart {
  seg: string
  t: number
  off: number
  len: number
  gain: number
  loop?: boolean
  phase?: number
}

export interface SoundQuiet {
  seg: string
  t: number
  ms: number
}

export interface ReelSoundData {
  src: string
  rate: number
  parts: SoundPart[]
  quiet: SoundQuiet[]
}

export interface SoundPack {
  fps: number
  segs: { name: string; from: number; to: number; loop: boolean }[]
  sound: ReelSoundData
}

interface Voice {
    s: AudioBufferSourceNode;
    g: GainNode;
    zero: number;
    free: boolean;
    dead: boolean;
}
const DRIFT = 0.22;
let own: AudioContext | null = null;
let users = 0;
export function context(): AudioContext | null {
    if (typeof AudioContext === 'undefined')
        return null;
    return (own ??= new AudioContext({ latencyHint: 'interactive' }));
}
const mixes = new WeakMap<BaseAudioContext, AudioNode>();
export function mix(a: BaseAudioContext): AudioNode {
    let c = mixes.get(a) as DynamicsCompressorNode | undefined;
    if (!c) {
        c = a.createDynamicsCompressor();
        c.threshold.value = -4;
        c.knee.value = 2;
        c.ratio.value = 20;
        c.attack.value = 0.001;
        c.release.value = 0.09;
        const g = a.createGain();
        g.gain.value = 0.8;
        c.connect(g).connect(a.destination);
        mixes.set(a, c);
    }
    return c;
}
const quit = () => void (--users === 0 && setTimeout(() => users === 0 && void own?.suspend().catch(() => { }), 1500));
export class Hum {
    private readonly g: GainNode | null = null;
    private readonly all: OscillatorNode[] = [];
    private readonly mine: boolean;
    private over = false;
    constructor(ac: AudioContext | null | undefined, volume: number) {
        this.mine = ac === undefined;
        const a = this.mine ? context() : (ac ?? null);
        if (this.mine)
            users++;
        if (!a)
            return;
        if (a.state === 'suspended')
            void a.resume().catch(() => { });
        const g = (this.g = a.createGain()), f = a.createBiquadFilter(), t = a.currentTime;
        f.type = 'lowpass';
        f.frequency.setValueAtTime(140, t);
        f.frequency.linearRampToValueAtTime(420, t + 5);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.075 * volume, t + 0.3);
        for (const [hz, k] of [[73.4, 1], [73.9, 1], [110.2, 0.7], [146.6, 0.5]] as const) {
            const o = a.createOscillator(), q = a.createGain();
            o.type = 'sawtooth';
            o.frequency.value = hz;
            q.gain.value = k;
            o.connect(q).connect(f);
            o.start();
            this.all.push(o);
        }
        f.connect(g).connect(mix(a));
    }
    stop(ms = 600) {
        if (this.over)
            return;
        this.over = true;
        const g = this.g;
        if (g) {
            const t = g.context.currentTime;
            g.gain.cancelScheduledValues(t);
            g.gain.setValueAtTime(g.gain.value, t);
            g.gain.linearRampToValueAtTime(0, t + ms / 1000);
            for (const o of this.all)
                o.stop(t + ms / 1000 + 0.05);
            setTimeout(() => g.disconnect(), ms + 200);
        }
        if (this.mine)
            quit();
    }
}
export class Sound {
    private buf: AudioBuffer | null = null;
    private readonly on = new Map<number, Voice>();
    private readonly out: GainNode | null = null;
    private readonly ac: AudioContext | null;
    private readonly mine: boolean;
    private readonly order: Map<string, number>;
    private asked = 0;
    private closed = false;
    readonly ready: Promise<unknown>;
    constructor(private readonly p: SoundPack, base: string, ac: AudioContext | null | undefined, volume: number) {
        this.mine = ac === undefined;
        this.ac = this.mine ? context() : (ac ?? null);
        this.order = new Map(p.segs.map((s, i) => [s.name, i]));
        this.ready = this.load(base);
        if (this.mine)
            users++;
        const a = this.ac;
        if (!a)
            return;
        const c = a.createDynamicsCompressor();
        c.threshold.value = -11;
        c.ratio.value = 3.5;
        c.attack.value = 0.004;
        c.release.value = 0.16;
        this.out = a.createGain();
        this.out.gain.value = volume;
        this.out.connect(c).connect(mix(a));
        this.wake();
    }
    private async fetchBuffer(url: string, wait: number) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), wait);
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new Error(`http ${res.status}`);
      return await res.arrayBuffer();
    } finally {
      clearTimeout(timer);
    }
  }
  private async load(base: string) {
    if (!this.ac) return;
    const ogg = !!document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"');
    for (const ext of ogg ? ['ogg', 'm4a'] : ['m4a', 'ogg'])
      for (let i = 0; i < 2 && !this.closed; i++)
        try {
          this.buf = await this.ac.decodeAudioData(await this.fetchBuffer(`${base}${this.p.sound.src}.${ext}`, 20000));
          return;
        } catch {}
  }
  wake() {
        const a = this.ac, now = performance.now();
        if (!a || a.state === 'running' || a.state === 'closed' || now - this.asked < 250)
            return;
        this.asked = now;
        void a.resume().catch(() => { });
    }
    get live() {
        return this.on.size > 0;
    }
    tick(seg: string, t: number) {
        const a = this.ac;
        if (!a || !this.buf || this.closed)
            return;
        if (a.state !== 'running')
            return this.wake();
        const { parts, quiet, rate } = this.p.sound, here = this.order.get(seg)!;
        const past = (s: string, at: number) => (this.order.get(s)! < here ? Infinity : this.order.get(s) === here ? t - at : -1);
        const boom = this.p.segs.find((s) => s.name === 'boom')!;
        const hushed = quiet.filter((q) => past(q.seg, q.t) >= 0);
        for (const q of hushed)
            if (q.seg === seg)
                this.once(q.ms, q);
        parts.forEach((c, i) => {
            const v = this.on.get(i);
            if (c.loop) {
                const mute = hushed.some((q) => this.after(q, c));
                if (past(c.seg, c.t) >= 0 && !mute) {
                    const gone = past(c.seg, c.t);
                    return void (v ?? this.play(i, c, ((Number.isFinite(gone) ? gone : a.currentTime) + (c.phase ?? 0)) % (c.len / rate), 0.12));
                }
                if (mute)
                    this.stop(i, 120);
                return;
            }
            const at = c.seg === seg ? t - c.t : seg === 'rest' && c.seg === 'boom' ? t + (boom.to - boom.from) / this.p.fps - c.t : -1;
            if (at < 0 || at > c.len / rate - 0.03)
                return;
            if (!v)
                return this.play(i, c, at, at > 0.05 ? 0.03 : 0);
            if (!v.free && !v.dead && Math.abs(a.currentTime - v.zero - at) > DRIFT)
                this.stop(i, 40), this.on.delete(i), this.play(i, c, at, 0.04);
        });
    }
    private after(q: {
        seg: string;
        t: number;
    }, c: SoundPart) {
        const a = this.order.get(q.seg)!, b = this.order.get(c.seg)!;
        return a > b || (a === b && q.t > c.t);
    }
    private readonly done = new Set<object>();
    private once(ms: number, key: object) {
        if (this.done.has(key))
            return;
        this.done.add(key);
        this.hush(ms);
    }
    private play(i: number, c: SoundPart, at: number, fade: number, free = false) {
        const a = this.ac!, { rate } = this.p.sound, s = a.createBufferSource(), g = a.createGain(), now = a.currentTime;
        s.buffer = this.buf;
        if (c.loop)
            (s.loop = true), (s.loopStart = c.off / rate), (s.loopEnd = (c.off + c.len) / rate);
        g.gain.setValueAtTime(fade ? 0 : c.gain, now);
        if (fade)
            g.gain.linearRampToValueAtTime(c.gain, now + fade);
        s.connect(g).connect(this.out!);
        s.onended = () => g.disconnect();
        if (c.loop)
            s.start(now, c.off / rate + at);
        else
            s.start(now, c.off / rate + at, c.len / rate - at);
        this.on.set(i, { s, g, zero: now - at, free, dead: false });
    }
    private stop(i: number, ms: number) {
        const v = this.on.get(i), a = this.ac;
        if (!v || !a || v.dead)
            return;
        v.dead = true;
        const now = a.currentTime;
        v.g.gain.cancelScheduledValues(now);
        v.g.gain.setValueAtTime(v.g.gain.value, now);
        v.g.gain.linearRampToValueAtTime(0, now + ms / 1000);
        try {
            v.s.stop(now + ms / 1000 + 0.02);
        }
        catch { }
    }
    hush(ms = 40) {
        for (const i of this.on.keys())
            this.stop(i, ms);
    }
    leave(seg: string, ms = 220) {
        this.p.sound.parts.forEach((c, i) => void (c.seg === seg && !c.loop && this.stop(i, ms)));
    }
    jump(t: number) {
        this.hush(60);
        if (!this.ac || !this.buf || this.ac.state !== 'running')
            return;
        this.p.sound.parts.forEach((c, i) => {
            if (c.seg !== 'boom' || c.loop || t > c.len / this.p.sound.rate)
                return;
            this.on.delete(i);
            this.play(i, c, Math.max(0, t), 0.06, true);
        });
    }
    pause() {
        this.hush(60);
        this.on.clear();
    }
    again() {
        this.pause();
        this.done.clear();
    }
    dispose() {
        if (this.closed)
            return;
        this.closed = true;
        this.hush(120);
        const o = this.out;
        if (o)
            setTimeout(() => o.disconnect(), 400);
        this.buf = null;
        if (this.mine)
            quit();
    }
}
