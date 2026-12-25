/**
 * The music: four original tracks made with Gemini for the game, each cut to a loop of whole bars
 * (tools/sonido/musica.mjs). The title screen plays its own when the viewer taps 🔊; the menus,
 * the way to a match of the Copa and the champions have theirs. During the play there is none:
 * the crowd and the referee have to be heard.
 */
import championsUrl from './campeones.mp3?url';
import menuUrl from './menu.mp3?url';
import introUrl from './portada.mp3?url';
import previewUrl from './previa.mp3?url';
import loops from './musica.json';

export type Track = 'intro' | 'menu' | 'preview' | 'champions';

/** Every file carries 0.1 s of the loop's end before it and 0.1 s of its start after it. */
const PRE_ROLL = 0.1;
export const MUSIC_LOOP_SECONDS = loops.portada;

/** Under everything else: the tracks are mastered loud. */
const TRACKS: Record<Track, { url: string; seconds: number; level: number }> = {
  intro: { url: introUrl, seconds: loops.portada, level: 0.5 },
  menu: { url: menuUrl, seconds: loops.menu, level: 0.26 },
  preview: { url: previewUrl, seconds: loops.previa, level: 0.32 },
  champions: { url: championsUrl, seconds: loops.campeones, level: 0.36 },
};

/** One track, looping without a seam. */
export class LoopMusic {
  private loading: Promise<AudioBuffer | null> | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;

  constructor(
    private readonly track: Track,
    private volume = 1,
  ) {}

  /** Decodes the track once (it is bundled: no network needed). */
  load(context: BaseAudioContext): Promise<AudioBuffer | null> {
    this.loading ??= fetch(TRACKS[this.track].url)
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .catch(() => null);
    return this.loading;
  }

  /**
   * Starts `position` seconds into the loop, a moment from now. Returns the audio-clock time at
   * which that position sounds (null if the track could not be decoded, or is no longer wanted).
   */
  async start(context: AudioContext, output: AudioNode, position: () => number, fade = 0.08, wanted: () => boolean = () => true): Promise<{ at: number; position: number } | null> {
    const buffer = await this.load(context);
    if (!buffer || !wanted()) return null;
    this.stop(0);
    const { seconds } = TRACKS[this.track];
    const gain = context.createGain();
    const at = context.currentTime + 0.04;
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(this.loudness, at + fade);
    gain.connect(output);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = PRE_ROLL;
    source.loopEnd = PRE_ROLL + seconds;
    source.connect(gain);
    const p = position();
    const inLoop = ((p % seconds) + seconds) % seconds;
    source.start(at, PRE_ROLL + inLoop);
    this.source = source;
    this.gain = gain;
    return { at, position: p };
  }

  private get loudness(): number {
    return Math.max(0.0001, TRACKS[this.track].level * this.volume);
  }

  /** The setting changed while it plays. */
  setVolume(volume: number): void {
    this.volume = volume;
    this.gain?.gain.setTargetAtTime(this.loudness, this.gain.context.currentTime, 0.1);
  }

  /** Fades out over `fade` seconds. */
  stop(fade = 0.6): void {
    const source = this.source;
    const gain = this.gain;
    this.source = null;
    this.gain = null;
    if (!source || !gain) return;
    try {
      const now = gain.context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.02, fade));
      source.stop(now + Math.max(0.02, fade) + 0.05);
    } catch {
      // Already stopped.
    }
  }
}

/** Plays whatever track the screen on show asks for, going from one to the next without a jump. */
export class Jukebox {
  private wanted: Track | null = null;
  private playing: { track: Track; music: LoopMusic } | null = null;
  /** 1 normal, 0.45 low, 0 none (Ajustes → Música; also 0 with the sound off). */
  private volume = 1;

  constructor(private readonly mix: () => { context: AudioContext; input: AudioNode } | null) {}

  want(track: Track | null): void {
    this.wanted = track;
    this.update();
  }

  setVolume(volume: number): void {
    if (volume === this.volume) return;
    this.volume = volume;
    if (volume > 0) this.playing?.music.setVolume(volume);
    this.update();
  }

  /** Also called when the browser first allows sound. */
  update(): void {
    const track = this.volume > 0 ? this.wanted : null;
    if (this.playing?.track === track || (!this.playing && !track)) return;
    const mix = this.mix();
    if (track && !mix) return;
    this.playing?.music.stop(track ? 0.7 : 1.1);
    this.playing = null;
    if (!track || !mix) return;
    // Only the track that is playing stays in memory: decoded, each one takes several megabytes.
    const playing = { track, music: new LoopMusic(track, this.volume) };
    this.playing = playing;
    void playing.music.start(mix.context, mix.input, () => 0, 0.5, () => this.playing === playing);
  }
}
