/**
 * The sound of the game: a bank of real recordings (crowd, water) and of modelled ones (whistle,
 * horn, post, net, ball), built by tools/sonido, plus a few interface and celebration sounds made
 * with oscillators. Everything goes through one mix: the hall of an indoor pool, and a limiter at
 * the end so that a goal is loud without ever cracking.
 *
 * The background (the "ambience") is the water moving with the swimmers and a crowd that murmurs,
 * warms up when a goal is near and reacts to what happens. It is kept low on purpose.
 */
import bankUrl from './banco.mp3?url';
import bank from './banco.json';

export type SoundName =
  /** The referee: a foul, one that costs more (exclusion, penalty) and a goal. */
  | 'whistle'
  | 'whistleMore'
  | 'goalWhistle'
  | 'throw'
  | 'catch'
  | 'splash'
  | 'post'
  | 'net'
  | 'save'
  | 'cheer'
  | 'groan'
  | 'horn'
  | 'click'
  | 'charge'
  | 'success'
  | 'fanfare'
  /** Celebrations (E6): wood, an axe, a camera, a phone, a shark, a waltz, a disco… */
  | 'tok' | 'plank' | 'chop' | 'shutter' | 'ring' | 'snore' | 'whoosh' | 'menace' | 'waltz' | 'disco' | 'hush' | 'kiss' | 'special';

/** What the crowd reacts to. "Us" is always our team. */
export type CrowdMoment =
  | 'goalUs'
  | 'goalThem'
  | 'saveUs'
  | 'saveThem'
  | 'post'
  | 'miss'
  /** Somebody of ours alone in front of their keeper. */
  | 'chance'
  /** The referee: a plain foul on one of ours, exclusions and penalties for and against. */
  | 'foulUs'
  | 'exclusionThem'
  | 'exclusionUs'
  | 'penaltyThem'
  | 'penaltyUs'
  | 'stealUs'
  /** Clap, clap, clap-clap-clap. */
  | 'claps'
  | 'win'
  | 'lose';

export type ClipName = keyof typeof bank.clips;

interface AmbienceNodes {
  bus: GainNode;
  /** The water: a pool at rest, and people swimming hard. */
  swim: GainNode;
  /** The stand: the murmur, and the warmer one on top. Null without a crowd. */
  crowd: { out: GainNode; murmur: GainNode; warm: GainNode } | null;
  sources: AudioScheduledSourceNode[];
}

interface ClipOptions {
  /** −1 left … 1 right. */
  pan?: number;
  rate?: number;
  /** How much of it bounces around the hall. */
  hall?: number;
  /** Only this many seconds of it, or (loops) this long in all. */
  seconds?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Duller, from further away (Hz). */
  far?: number;
  to?: AudioNode;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const between = (a: number, b: number): number => a + (b - a) * Math.random();

/**
 * Levels, measured in the finished mix (dBFS, RMS): a set attack ≈ −38, a counter-attack ≈ −29,
 * the whistle ≈ −20, a goal of ours ≈ −17 for a few seconds and then applause down to −30. Every clip of
 * the bank is equally loud, so these are the whole balance.
 */
const MIX = {
  murmur: 0.034,
  warm: 0.1,
  calm: 0.036,
  swim: 0.15,
  goal: 0.47,
  applause: 0.19,
  whistle: 0.42,
  splash: 0.34,
  stroke: 0.1,
  ball: 0.5,
  /** The sounds made with oscillators were balanced for this. */
  synth: 0.75,
} as const;

/** Seconds a hall takes to swallow a sound, and how much of it comes back. */
const HALL = { seconds: 1.7, level: 0.5 } as const;

export class Sfx {
  enabled = true;
  /** Loudness of the background: 1 normal, 0.5 low, 0 none (Ajustes → Ambiente). */
  ambienceLevel = 1;
  /** Each referee has his own whistle (0.95–1.05). */
  whistlePitch = 1;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private output: AudioNode | null = null;
  private hall: AudioNode | null = null;
  private synth: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private bank: AudioBuffer | null = null;
  private loading = false;
  /** Where the bank starts in the decoded file (each browser trims an MP3 its own way). */
  private offset = 0;
  private amb: AmbienceNodes | null = null;
  /** The ambience asked for before there was any audio (a page opened straight into a match). */
  private wanted: { crowd: boolean } | null = null;
  private ducked = false;
  private strokeClock = 0;
  private ambienceTick = 0;
  /** The swimming, smoothed: it rises quickly with a sprint and settles slowly with the attack. */
  private activity = 0;
  /** Until then (audio clock) the crowd is busy with something and its murmur is not touched. */
  private busyUntil = 0;
  /** The last take used of each kind: never the same one twice in a row. */
  private readonly lastTake = new Map<string, ClipName>();
  /** When the crowd last grumbled at a plain foul, or clapped along (audio clock). */
  private grumbled = -99;
  private clapped = -99;
  /** Told when audio is first allowed (the music waits for it). */
  onUnlock: (() => void) | null = null;

  /** Browsers only allow audio after a user gesture: call this from the first tap or key. */
  unlock(): void {
    try {
      if (!this.context) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.build(new Ctor());
        this.onUnlock?.();
      }
      if (this.context?.state === 'suspended') void this.context.resume();
      if (this.wanted && !this.amb) this.startAmbience(this.wanted);
    } catch {
      this.context = null;
    }
  }

  private build(ctx: AudioContext): void {
    this.context = ctx;
    this.master = ctx.createGain();
    // The limiter: it only works when everything happens at once.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 5;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;
    this.master.connect(limiter).connect(ctx.destination);
    this.output = limiter;
    this.synth = ctx.createGain();
    this.synth.gain.value = MIX.synth;
    this.synth.connect(this.master);
    const hall = ctx.createConvolver();
    hall.buffer = this.makeHall(ctx);
    const back = ctx.createGain();
    back.gain.value = HALL.level;
    hall.connect(back).connect(this.master);
    this.hall = hall;
    // One second of white noise, reused by every noisy sound made here.
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    void this.loadBank(ctx);
  }

  private async loadBank(ctx: AudioContext): Promise<void> {
    if (this.bank || this.loading) return;
    this.loading = true;
    try {
      const decoded = await ctx.decodeAudioData(await (await fetch(bankUrl)).arrayBuffer());
      // The click at the start says where the file really begins.
      const data = decoded.getChannelData(0);
      const end = Math.floor(0.25 * decoded.sampleRate);
      let at = 0;
      while (at < end && Math.abs(data[at] ?? 0) < 0.35) at++;
      this.offset = at < end ? at / decoded.sampleRate - bank.sync : 0;
      this.bank = decoded;
      if (this.wanted && !this.amb) this.startAmbience(this.wanted);
    } catch {
      // Without the bank the game goes on with the few sounds made here.
    }
    this.loading = false;
  }

  /** The echo of an indoor pool: a few walls first, and then a tail that loses its brightness. */
  private makeHall(ctx: AudioContext): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(HALL.seconds * rate);
    const buffer = ctx.createBuffer(2, length, rate);
    for (let side = 0; side < 2; side++) {
      const data = buffer.getChannelData(side);
      let low = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // One-pole low-pass that closes as the sound dies out.
        low += (Math.random() * 2 - 1 - low) * (0.6 - 0.5 * t);
        data[i] = low * Math.pow(10, -3 * t) * Math.min(1, i / (0.02 * rate)) * 0.06;
      }
      for (const [ms, level] of [[17, 0.3], [29, 0.24], [43, 0.2], [61, 0.14], [88, 0.1]] as const) {
        const i = Math.floor((ms + side * 3.7) * 0.001 * rate);
        data[i] = (data[i] ?? 0) + level * (side ? -1 : 1);
      }
    }
    return buffer;
  }

  /** For the music: the audio context and the main output (null until audio is unlocked). */
  get mix(): { context: AudioContext; input: AudioNode } | null {
    return this.context && this.master ? { context: this.context, input: this.master } : null;
  }

  /** The recordings are in memory: from here on everything sounds. */
  get ready(): boolean {
    return this.bank !== null;
  }

  /** Also sends everything to `node` (recording the game with its sound). */
  tap(node: AudioNode): void {
    this.output?.connect(node);
  }

  /** In the background the game is silent. */
  setHidden(hidden: boolean): void {
    const ctx = this.context;
    if (!ctx) return;
    try {
      if (hidden && ctx.state === 'running') void ctx.suspend();
      else if (!hidden && ctx.state === 'suspended') void ctx.resume();
    } catch {
      // Nothing to do: the next tap unlocks it again.
    }
  }

  // ------------------------------------------------------------------------------------------
  // The bank
  // ------------------------------------------------------------------------------------------

  /** Plays a sound of the bank at `at` (audio clock). Loops need `seconds`. */
  private clip(name: ClipName, at: number, gain: number, options: ClipOptions = {}): void {
    const ctx = this.context;
    if (!ctx || !this.bank || gain <= 0) return;
    const [start = 0, length = 0, loops] = bank.clips[name] as number[];
    const rate = options.rate ?? 1;
    const source = ctx.createBufferSource();
    source.buffer = this.bank;
    source.playbackRate.value = rate;
    const seconds = Math.min(options.seconds ?? Infinity, loops ? 60 : length / rate);
    const from = this.offset + start;
    if (loops) {
      source.loop = true;
      source.loopStart = from;
      source.loopEnd = from + length;
    }
    const envelope = ctx.createGain();
    const { fadeIn = 0, fadeOut = loops || seconds < length / rate ? 0.3 : 0 } = options;
    envelope.gain.setValueAtTime(fadeIn > 0 ? 0 : gain, at);
    if (fadeIn > 0) envelope.gain.linearRampToValueAtTime(gain, at + fadeIn);
    if (fadeOut > 0) {
      envelope.gain.setValueAtTime(gain, at + Math.max(fadeIn, seconds - fadeOut));
      envelope.gain.linearRampToValueAtTime(0, at + seconds);
    }
    let tail: AudioNode = source.connect(envelope);
    if (options.far) tail = tail.connect(this.filter(ctx, 'lowpass', options.far, 0.5));
    if (options.pan) tail = tail.connect(this.panner(ctx, options.pan));
    tail.connect(options.to ?? (this.master as GainNode));
    if (options.hall && this.hall) {
      const send = ctx.createGain();
      // The echo of the crowd follows its volume too.
      send.gain.value = options.hall * (options.to ? this.busLevel() : 1);
      tail.connect(send).connect(this.hall);
    }
    source.start(at, from + (loops ? Math.random() * length : 0));
    source.stop(at + seconds + 0.02);
  }

  private panner(ctx: AudioContext, pan: number): AudioNode {
    // Old iPhones have no panner: straight through.
    if (typeof ctx.createStereoPanner !== 'function') return ctx.createGain();
    const node = ctx.createStereoPanner();
    node.pan.value = Math.max(-1, Math.min(1, pan));
    return node;
  }

  /** One of several takes of the same thing, never the last one. */
  private take(kind: string, ...names: ClipName[]): ClipName {
    const fresh = names.filter((name) => name !== this.lastTake.get(kind));
    const name = fresh[Math.floor(Math.random() * fresh.length)] ?? (names[0] as ClipName);
    this.lastTake.set(kind, name);
    return name;
  }

  // ------------------------------------------------------------------------------------------
  // Ambience: water and crowd
  // ------------------------------------------------------------------------------------------

  /** Starts the background of a match, a shoot-out or a training session (without crowd). */
  startAmbience(options: { crowd: boolean }): void {
    this.stopAmbience();
    this.wanted = options;
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master || !this.bank) return;
    try {
      const now = ctx.currentTime;
      const bus = ctx.createGain();
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.setTargetAtTime(this.busLevel(), now, 0.8);
      bus.connect(master);
      const sources: AudioScheduledSourceNode[] = [];
      // The same recording on each side, but at different moments of it: it opens up all around.
      const bed = (name: ClipName, out: AudioNode, gain: number, sides: readonly number[]): GainNode => {
        const node = ctx.createGain();
        node.gain.value = gain;
        node.connect(out);
        const [start = 0, length = 0] = bank.clips[name] as number[];
        sides.forEach((pan, i) => {
          const source = ctx.createBufferSource();
          source.buffer = this.bank;
          source.loop = true;
          source.loopStart = this.offset + start;
          source.loopEnd = source.loopStart + length;
          source.playbackRate.value = 1 + 0.03 * i;
          source.connect(this.panner(ctx, pan)).connect(node);
          source.start(now, source.loopStart + ((Math.random() + i) * length) / sides.length);
          sources.push(source);
        });
        return node;
      };
      bed('calma', bus, MIX.calm, [0]);
      const swim = bed('nadar', bus, 0, [-0.5, 0.5]);
      let crowd: AmbienceNodes['crowd'] = null;
      if (options.crowd) {
        const out = ctx.createGain();
        out.connect(bus);
        crowd = { out, murmur: bed('murmullo', out, MIX.murmur, [-0.75, 0.75]), warm: bed('animado', out, 0, [-0.6, 0.6]) };
      }
      this.amb = { bus, swim, crowd, sources };
      this.strokeClock = 0.5;
      this.activity = 0;
      this.busyUntil = 0;
      this.grumbled = -99;
      this.clapped = -99;
    } catch {
      this.amb = null;
    }
  }

  stopAmbience(): void {
    this.wanted = null;
    const amb = this.amb;
    const ctx = this.context;
    this.amb = null;
    if (!amb || !ctx) return;
    try {
      const now = ctx.currentTime;
      amb.bus.gain.cancelScheduledValues(now);
      amb.bus.gain.setTargetAtTime(0.0001, now, 0.15);
      for (const source of amb.sources) source.stop(now + 0.8);
      setTimeout(() => amb.bus.disconnect(), 1000);
    } catch {
      // Already stopped.
    }
  }

  /** Paused: the background drops to a whisper. */
  duckAmbience(ducked: boolean): void {
    this.ducked = ducked;
    this.applyLevel();
  }

  /** The settings changed (sound on or off, ambience level). */
  applyLevel(): void {
    const amb = this.amb;
    const ctx = this.context;
    if (!amb || !ctx) return;
    amb.bus.gain.setTargetAtTime(this.busLevel(), ctx.currentTime, 0.3);
  }

  private busLevel(): number {
    if (!this.enabled) return 0.0001;
    return Math.max(0.0001, this.ambienceLevel * (this.ducked ? 0.25 : 1));
  }

  /**
   * Every step: `activity` 0–1 is how hard the swimmers are swimming (louder water, more
   * strokes splashing), `tension` 0–1 how close a goal feels (the crowd warms up).
   * Julián: the water as loud as before with many swimming fast, quieter once the positions
   * settle. It rises in a third of a second and takes a second or two to calm down.
   */
  setAmbience(activity: number, tension: number, dt: number): void {
    const amb = this.amb;
    const ctx = this.context;
    if (!amb || !ctx || ctx.state !== 'running' || this.ambienceLevel <= 0 || !this.enabled) return;
    const target = clamp01(activity);
    this.activity += (target - this.activity) * (1 - Math.exp(-dt / (target > this.activity ? 0.3 : 1.1)));
    const a = this.activity;
    const now = ctx.currentTime;
    // Strokes: the odd splash from somebody swimming hard, here or there.
    this.strokeClock -= dt;
    if (this.strokeClock <= 0) {
      this.strokeClock = (0.22 + 1.1 * (1 - a)) * between(0.5, 1.5);
      if (a > 0.12) this.stroke(now, MIX.stroke * (0.3 + 0.7 * a) * between(0.5, 1), between(-0.8, 0.8), amb.bus);
    }
    // The continuous parts only need a few updates a second.
    this.ambienceTick += dt;
    if (this.ambienceTick < 0.1) return;
    this.ambienceTick = 0;
    amb.swim.gain.setTargetAtTime(MIX.swim * a, now, 0.25);
    if (amb.crowd && now >= this.busyUntil) {
      const t = clamp01(tension);
      amb.crowd.murmur.gain.setTargetAtTime(MIX.murmur * (1 + 0.5 * t), now, 0.6);
      // Going up it takes a moment; going down, longer: a stand does not go quiet at once.
      amb.crowd.warm.gain.setTargetAtTime(MIX.warm * t * t, now, t > 0.4 ? 0.5 : 1.3);
    }
  }

  private stroke(at: number, gain: number, pan: number, to?: AudioNode): void {
    this.clip(this.take('stroke', 'brazada1', 'brazada2', 'brazada3', 'brazada4'), at, gain, { rate: between(0.82, 1.18), pan, hall: 0.12, ...(to ? { to } : {}) });
  }

  /** The stand on its feet: the warm murmur jumps to `level` and comes down after `seconds`. */
  private rouse(now: number, level: number, seconds: number, settle = 1.4): void {
    const warm = this.amb?.crowd?.warm.gain;
    if (!warm) return;
    warm.cancelScheduledValues(now);
    warm.setValueAtTime(warm.value, now);
    warm.setTargetAtTime(level, now, 0.12);
    warm.setTargetAtTime(MIX.warm * 0.1, now + seconds, settle);
    this.busyUntil = Math.max(this.busyUntil, now + seconds + settle);
  }

  /** The crowd reacts. Quiet if there is no crowd (training) or no ambience. */
  crowd(moment: CrowdMoment, strength = 1): void {
    const amb = this.amb;
    const ctx = this.context;
    if (!this.enabled || !ctx || ctx.state !== 'running') return;
    if (!amb?.crowd || this.ambienceLevel <= 0) {
      // Without a crowd, a short reaction to goals.
      if (moment === 'goalUs') this.play('cheer');
      else if (moment === 'goalThem') this.play('groan');
      return;
    }
    const to = amb.crowd.out;
    const now = ctx.currentTime;
    const k = clamp01(strength);
    const applause = (at: number, seconds: number, gain: number, fadeIn = 0.5): void => {
      for (const pan of [-0.6, 0.6]) this.clip('aplauso', at, gain, { to, pan, seconds, fadeIn, fadeOut: seconds * 0.45, rate: between(0.96, 1.05), hall: 0.08 });
    };
    const whistles = (at: number, gain: number): void => this.clip('silbidos', at, gain, { to, pan: between(-0.8, 0.8), rate: between(0.88, 1.15), hall: 0.2 });
    const ooh = (gain: number, rate = 1): void => {
      this.clip(this.take('ooh', 'uuh1', 'uuh2', 'uuh3'), now, gain, { to, pan: -0.3, rate: rate * between(0.96, 1.04), hall: 0.16 });
      this.clip(this.take('ooh', 'uuh1', 'uuh2', 'uuh3'), now + between(0.05, 0.14), gain * 0.7, { to, pan: 0.45, rate: rate * between(0.94, 1.02), hall: 0.16 });
    };
    const boo = (gain: number, seconds?: number): void => {
      const cut = seconds ? { seconds, fadeOut: seconds * 0.5 } : {};
      this.clip(this.take('boo', 'buu1', 'buu2'), now + 0.08, gain, { to, pan: -0.35, rate: between(0.95, 1.04), hall: 0.12, ...cut });
      this.clip(this.take('boo', 'buu1', 'buu2'), now + 0.24, gain * 0.7, { to, pan: 0.45, rate: between(0.95, 1.04), hall: 0.12, ...cut });
    };
    try {
      switch (moment) {
        case 'goalUs':
        case 'win': {
          // The whole stand goes up (Julián): two crowds at once, whistles, and applause through the replay.
          const seconds = moment === 'win' ? 9 : 11;
          this.rouse(now, MIX.warm * 1.6 * k, 4.5, 2);
          this.clip(this.take('goal', 'gol1', 'gol2', 'gol3'), now, MIX.goal * k, { to, pan: -0.4, rate: between(0.97, 1.03), hall: 0.14 });
          this.clip(this.take('goal', 'gol1', 'gol2', 'gol3'), now + between(0.06, 0.16), MIX.goal * 0.8 * k, { to, pan: 0.4, rate: between(0.97, 1.03), hall: 0.14 });
          for (let i = 0; i < 3; i++) whistles(now + between(0.6, 4), 0.12 * k);
          applause(now + 0.9, seconds, MIX.applause * k, 1.4);
          if (moment === 'win') this.clip('bravo', now + 2.6, 0.4 * k, { to, hall: 0.1 });
          break;
        }
        case 'goalThem':
          // Disappointment at home, and their few supporters celebrating at the far end.
          this.rouse(now, 0.01, 1.5, 1.5);
          this.clip('lamento', now + 0.08, 0.3 * k, { to, rate: between(0.95, 1.03), hall: 0.16 });
          this.clip(this.take('goal', 'gol3', 'gol2'), now + 0.12, 0.13 * k, { to, pan: 0.8, far: 1900, hall: 0.3, seconds: 4, fadeOut: 2 });
          break;
        case 'saveUs':
          // "¡Uuuuh!" and applause for our keeper.
          this.rouse(now, MIX.warm * 0.8 * k, 1.4);
          ooh(0.32 * k);
          this.clip('bravo', now + 0.4, 0.27 * k, { to, pan: 0.2, rate: between(0.97, 1.04), hall: 0.08 });
          break;
        case 'saveThem':
        case 'miss':
          ooh((moment === 'miss' ? 0.16 : 0.24) * k, 0.94);
          break;
        case 'post':
          this.rouse(now, MIX.warm * 0.9 * k, 1.2);
          ooh(0.42 * k, 1.02);
          this.clip('susto', now, 0.2 * k, { to, pan: 0.1, hall: 0.1 });
          break;
        case 'chance':
          this.rouse(now, MIX.warm * 1.1 * k, 1.6);
          this.clip('susto', now, 0.2 * k, { to, rate: between(0.95, 1.05), hall: 0.12 });
          break;
        case 'foulUs':
          // A grumble now and then; at every foul it would be a nuisance.
          if (now - this.grumbled < 14 || Math.random() > 0.4) break;
          this.grumbled = now;
          boo(0.11 * k, 1.5);
          break;
        case 'exclusionThem':
          this.rouse(now, MIX.warm * 0.7, 1.5);
          this.clip('bravo', now + 0.15, 0.2 * k, { to, pan: -0.2, seconds: 2.6, fadeOut: 1.4, hall: 0.08 });
          break;
        case 'penaltyUs':
          this.rouse(now, MIX.warm * 1.2, 2.5);
          this.clip('gol3', now, 0.22 * k, { to, pan: -0.3, seconds: 2.6, fadeOut: 1.6, hall: 0.12 });
          applause(now + 0.3, 3.5, 0.16 * k);
          break;
        case 'exclusionUs':
          // Booing the referee, and a whistle or two.
          this.grumbled = now;
          boo(0.21 * k);
          whistles(now + between(0.4, 1.2), 0.1 * k);
          break;
        case 'penaltyThem':
          this.grumbled = now;
          boo(0.29 * k);
          for (let i = 0; i < 3; i++) whistles(now + between(0.2, 2.6), 0.14 * k);
          break;
        case 'stealUs':
          this.rouse(now, MIX.warm * 0.8, 1.2);
          applause(now + 0.05, 1.8, 0.08 * k, 0.2);
          break;
        case 'claps': {
          if (now - this.clapped < 25) break;
          this.clapped = now;
          // Four rounds, a little louder and a little faster each time.
          let at = now + 0.2;
          for (let round = 0; round < 4; round++) {
            const beat = 0.46 - 0.02 * round;
            for (const [i, step] of [0, 1, 2, 2.5, 3].entries()) this.clip('palmas', at + step * beat, (0.1 + 0.025 * round) * k, { to, pan: i % 2 ? 0.3 : -0.3, rate: between(0.93, 1.07), hall: 0.2 });
            at += 4 * beat;
          }
          break;
        }
        case 'lose':
          this.clip('lamento', now, 0.16 * k, { to, hall: 0.16 });
          applause(now + 1, 5, 0.09 * k, 1);
          break;
      }
    } catch {
      // A reaction that fails must never interrupt the game.
    }
  }

  /** The stand gives way for a moment: a call of the referee is heard over any roar. */
  private giveWay(now: number, seconds: number): void {
    const out = this.amb?.crowd?.out.gain;
    if (!out) return;
    out.cancelScheduledValues(now);
    out.setTargetAtTime(0.55, now, 0.03);
    out.setTargetAtTime(1, now + seconds, 0.25);
  }

  private filter(ctx: AudioContext, type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode {
    const biquad = ctx.createBiquadFilter();
    biquad.type = type;
    biquad.frequency.value = frequency;
    biquad.Q.value = q;
    return biquad;
  }

  /** `intensity` 0–1 scales loudness (and what kind of splash or throw); `delay` in seconds; `pan` −1 left … 1 right. */
  play(name: SoundName, intensity = 1, delay = 0, pan = 0): void {
    const ctx = this.context;
    if (!this.enabled || !ctx || !this.master || ctx.state !== 'running') return;
    const now = ctx.currentTime + Math.max(0, delay);
    const level = Math.min(1, Math.max(0.1, intensity));
    try {
      switch (name) {
        case 'whistle':
          this.clip('pito', now, MIX.whistle, { pan: pan * 0.5, rate: this.whistlePitch * between(0.985, 1.015), hall: 0.3 });
          this.giveWay(now, 0.35);
          break;
        case 'whistleMore':
          // "Pi, pi, piii": somebody has to get out of the water.
          for (const at of [0, 0.23]) this.clip('pitoCorto', now + at, MIX.whistle, { pan: pan * 0.5, rate: this.whistlePitch, hall: 0.3 });
          this.clip('pito', now + 0.46, MIX.whistle, { pan: pan * 0.5, rate: this.whistlePitch * 1.01, hall: 0.3 });
          this.giveWay(now, 0.9);
          break;
        case 'goalWhistle':
          // The referee gives the goal: one long blast.
          this.clip('pitoLargo', now, MIX.whistle * 0.8, { rate: this.whistlePitch, hall: 0.3 });
          break;
        case 'throw':
          if (level < 0.5) {
            this.clip(this.take('touch', 'toque1', 'toque2'), now, 0.16 * (0.6 + level), { pan, rate: between(0.95, 1.1), hall: 0.08 });
            this.clip('tiro', now, 0.05, { pan, rate: between(1.05, 1.2) });
          } else this.clip('tiro', now, 0.36 * level, { pan, rate: 0.85 + 0.25 * level, hall: 0.12 });
          break;
        case 'catch':
          this.clip(this.take('touch', 'toque1', 'toque2'), now, 0.2, { pan, rate: between(0.85, 0.98), hall: 0.08 });
          this.stroke(now + 0.02, 0.06, pan);
          break;
        case 'splash':
          if (level < 0.28) this.stroke(now, MIX.splash * level, pan);
          else if (level < 0.55) this.clip(this.take('splash', 'chapoteo1', 'chapoteo2', 'chapoteo3'), now, MIX.splash * level, { pan, rate: between(0.92, 1.12), hall: 0.12 });
          else this.clip(this.take('dive', 'chapuzon1', 'chapuzon2'), now, MIX.splash * level, { pan, rate: between(0.92, 1.12), hall: 0.18 });
          break;
        case 'post':
          this.clip('palo', now, 0.62, { pan, rate: between(0.96, 1.05), hall: 0.28 });
          break;
        case 'net':
          this.clip('red', now, MIX.ball, { pan, rate: between(0.95, 1.06), hall: 0.12 });
          this.clip(this.take('splash', 'chapoteo1', 'chapoteo2', 'chapoteo3'), now + 0.12, 0.1, { pan });
          break;
        case 'save':
          this.clip(this.take('save', 'parada1', 'parada2'), now, MIX.ball * 1.1, { pan, rate: between(0.94, 1.08), hall: 0.16 });
          break;
        case 'cheer':
          this.clip(this.take('goal', 'gol2', 'gol3'), now, 0.26, { seconds: 2.8, fadeOut: 1.6, hall: 0.12 });
          break;
        case 'groan':
          this.clip('lamento', now, 0.22 * level, { hall: 0.12 });
          break;
        case 'horn':
          this.clip('bocina', now, 0.42 * level, { hall: 0.4 });
          this.giveWay(now, 1.1);
          break;
        case 'click':
          this.tone(880, now, 0.05, 0.12, 'triangle', { attack: 0.002 });
          break;
        case 'charge':
          this.tone(300 + 500 * level, now, 0.05, 0.05, 'triangle', { attack: 0.004 });
          break;
        case 'success':
          // A challenge of the tutorial done: a quick rising arpeggio.
          [659, 784, 1047].forEach((frequency, i) => this.tone(frequency, now + i * 0.07, 0.16, 0.1, 'triangle', { attack: 0.004 }));
          break;
        case 'fanfare':
          // A lesson passed: arpeggio and a held major chord.
          [523, 659, 784].forEach((frequency, i) => this.tone(frequency, now + i * 0.09, 0.14, 0.09, 'square', { attack: 0.004 }));
          for (const frequency of [523, 659, 784, 1047]) this.tone(frequency, now + 0.3, 0.7, 0.06, 'triangle', { attack: 0.01 });
          break;
        case 'tok':
          this.tone(420, now, 0.09, 0.26 * level, 'sine', { attack: 0.002, to: 260 });
          this.burst(now, 0.03, 0.2 * level, { type: 'bandpass', from: 1500, to: 900, q: 3 });
          break;
        case 'plank': {
          // Each plank of the txalaparta has its own voice.
          const pitch = 300 + 260 * level;
          this.tone(pitch, now, 0.13, 0.24, 'sine', { attack: 0.002, to: pitch * 0.86 });
          this.tone(pitch * 2.76, now, 0.05, 0.07, 'sine', { attack: 0.002 });
          this.burst(now, 0.02, 0.14, { type: 'bandpass', from: 2200, to: 1500, q: 2 });
          break;
        }
        case 'chop':
          this.tone(190, now, 0.16, 0.4, 'triangle', { attack: 0.002, to: 80 });
          this.burst(now, 0.07, 0.42, { type: 'bandpass', from: 2400, to: 900, q: 1.6 });
          this.burst(now + 0.04, 0.4, 0.34, { type: 'lowpass', from: 4200, to: 500, q: 0.6 });
          break;
        case 'shutter':
          this.burst(now, 0.025, 0.3, { type: 'highpass', from: 3000, to: 3000, q: 0.7 });
          this.burst(now + 0.08, 0.035, 0.24, { type: 'highpass', from: 2200, to: 2200, q: 0.7 });
          break;
        case 'ring':
          for (let i = 0; i < 6; i++) this.tone(i % 2 === 0 ? 1320 : 1046, now + (i < 3 ? 0 : 0.18) + i * 0.08, 0.08, 0.1, 'square', { attack: 0.004 });
          break;
        case 'snore':
          this.burst(now, 0.8, 0.16, { type: 'bandpass', from: 140, to: 260, q: 2.4, swell: 0.5 });
          this.tone(1500, now + 0.95, 0.4, 0.03, 'sine', { attack: 0.08, to: 700 });
          break;
        case 'whoosh':
          this.burst(now, 0.7, 0.24 * level, { type: 'bandpass', from: 400, to: 1900, q: 1.1, swell: 0.35 });
          break;
        case 'menace':
          this.tone(level > 0.8 ? 73 : 65, now, 0.3, 0.3, 'sawtooth', { attack: 0.02 });
          this.tone(level > 0.8 ? 146 : 130, now, 0.26, 0.12, 'triangle', { attack: 0.02 });
          break;
        case 'waltz':
          // Oom-pah-pah.
          if (level < 0.3) this.tone(131, now, 0.32, 0.2, 'triangle', { attack: 0.01 });
          else for (const frequency of [330, 392, 523]) this.tone(frequency, now, 0.16, 0.05, 'triangle', { attack: 0.008 });
          break;
        case 'disco':
          for (let beat = 0; beat < 8; beat++) {
            const at = now + beat * 0.46;
            this.tone(130, at, 0.14, 0.42, 'sine', { attack: 0.002, to: 45 });
            this.burst(at + 0.23, 0.05, 0.12, { type: 'highpass', from: 7000, to: 7000, q: 0.7 });
            for (const [k, frequency] of [[0, 110], [0.115, 220], [0.23, 110], [0.345, 220]] as const) this.tone(frequency * ([1, 1, 1.189, 0.891][beat >> 1] ?? 1), at + k, 0.1, 0.13, 'sawtooth', { attack: 0.005 });
            if (beat % 2 === 1) this.burst(at, 0.12, 0.2, { type: 'bandpass', from: 1800, to: 1400, q: 0.8 });
          }
          break;
        case 'hush':
          this.burst(now, 1.1, 0.16, { type: 'highpass', from: 4200, to: 5200, q: 0.6, swell: 0.12 });
          break;
        case 'kiss':
          this.tone(620, now, 0.09, 0.16, 'sine', { attack: 0.004, to: 1500 });
          this.burst(now + 0.07, 0.03, 0.16, { type: 'bandpass', from: 2600, to: 2600, q: 2 });
          break;
        case 'special':
          this.burst(now, 0.9, 0.3, { type: 'bandpass', from: 220, to: 2800, q: 0.9, swell: 0.75 });
          [110, 165, 220, 330, 440].forEach((frequency, i) => this.tone(frequency, now + i * 0.09, 0.9 - i * 0.1, 0.09, 'sawtooth', { attack: 0.02 }));
          break;
      }
    } catch {
      // A sound that fails to start must never interrupt the game.
    }
  }

  private tone(
    frequency: number,
    start: number,
    duration: number,
    gain: number,
    type: OscillatorType,
    options: { tremolo?: number; attack?: number; to?: number; hold?: boolean } = {},
    destination?: AudioNode,
  ): void {
    const ctx = this.context as AudioContext;
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (options.to) oscillator.frequency.exponentialRampToValueAtTime(options.to, start + duration);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + (options.attack ?? 0.01));
    // Held: full until the last moment, then a quick release (a blast, not a ring dying out).
    if (options.hold) envelope.gain.setValueAtTime(gain, start + duration - 0.07);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(envelope);
    if (options.tremolo) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = options.tremolo;
      depth.gain.value = gain * 0.6;
      lfo.connect(depth);
      depth.connect(envelope.gain);
      lfo.start(start);
      lfo.stop(start + duration);
    }
    envelope.connect(destination ?? (this.synth as GainNode));
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  private burst(
    start: number,
    duration: number,
    gain: number,
    filter: { type: BiquadFilterType; from: number; to: number; q: number; swell?: number },
    destination?: AudioNode,
  ): void {
    const ctx = this.context as AudioContext;
    if (!this.noise) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter.type;
    biquad.Q.value = filter.q;
    biquad.frequency.setValueAtTime(filter.from, start);
    biquad.frequency.exponentialRampToValueAtTime(Math.max(40, filter.to), start + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + (filter.swell ?? 0.008));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(biquad);
    biquad.connect(envelope);
    envelope.connect(destination ?? (this.synth as GainNode));
    source.start(start, Math.random() * 0.5);
    source.stop(start + duration + 0.02);
  }
}
