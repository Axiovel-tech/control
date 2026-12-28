/**
 * @file Time of the show preview, with or without music.
 */

/** Part of an audio element that playback needs. */
export type Track = Pick<
  HTMLMediaElement,
  'currentTime' | 'duration' | 'paused' | 'muted' | 'play' | 'pause'
>;

/** Music this far from the picture pulls the picture along, seconds. */
const LARGEST_DRIFT = 0.05;

/**
 * Plays, pauses and seeks. The time runs on the clock of the display, which
 * is smooth, and follows the music when the two come apart.
 *
 * Holds no timer: the time is worked out when somebody asks for it.
 */
export class Playback {
  private duration = 0;
  private playing = false;
  /** Show time at the moment `since`. */
  private base = 0;
  private since = 0;
  private track?: Track;
  private silent = false;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly now: () => number = () => performance.now()) {}

  get isPlaying(): boolean {
    return this.playing;
  }

  get isMuted(): boolean {
    return this.silent;
  }

  get length(): number {
    return this.duration;
  }

  /** Calls the listener when playing starts, stops or jumps. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Starts over with another show. */
  load(duration: number) {
    this.pause();
    this.duration = duration;
    this.base = 0;
    this.notify();
  }

  /** Gives the show its music, or takes it away. */
  setTrack(track: Track | undefined) {
    this.track?.pause();
    this.track = track;
    if (track) {
      track.muted = this.silent;
      this.alignTrack();
    }
  }

  setMuted(muted: boolean) {
    this.silent = muted;
    if (this.track) {
      this.track.muted = muted;
    }

    this.notify();
  }

  play() {
    if (this.playing || this.duration === 0) {
      return;
    }

    if (this.base >= this.duration) {
      this.base = 0;
    }

    this.since = this.now();
    this.playing = true;
    this.alignTrack();
    this.notify();
  }

  pause() {
    if (this.playing) {
      this.base = this.getTime();
      this.playing = false;
      this.track?.pause();
      this.notify();
    }
  }

  seek(time: number) {
    this.base = Math.min(Math.max(time, 0), this.duration);
    this.since = this.now();
    this.alignTrack();
    this.notify();
  }

  /** Current show time in seconds. */
  getTime(): number {
    return this.playing
      ? Math.min(
          this.base + Math.max(this.now() - this.since, 0) / 1000,
          this.duration
        )
      : this.base;
  }

  /** Brings the time up to date for a new picture, and ends the show. */
  advance(): number {
    const { track } = this;
    if (this.playing && track && !track.paused) {
      const drift = track.currentTime - this.getTime();
      if (Math.abs(drift) > LARGEST_DRIFT) {
        this.base = track.currentTime;
        this.since = this.now();
      }
    }

    const time = this.getTime();
    if (this.playing && time >= this.duration) {
      this.pause();
    }

    return time;
  }

  private alignTrack() {
    const { track } = this;
    if (!track) {
      return;
    }

    track.currentTime = this.base;
    // the show may go on after its music
    if (this.playing && !(this.base >= track.duration)) {
      track.play().catch(() => {
        // the picture goes on without music when the browser refuses to play
      });
    } else {
      track.pause();
    }
  }

  private notify() {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
