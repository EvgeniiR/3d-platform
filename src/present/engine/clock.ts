/** The browser's frame callbacks, as far as the clock needs them. */
export interface FrameSource {
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
}

const browserFrames: FrameSource = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

/** A long pause (a hidden tab, a busy machine) must not throw the show forward. */
const LONGEST_FRAME_SECONDS = 0.1;

/**
 * The frame loop. It runs all the time and asks `advance` whether anything moved; only then, or
 * after `invalidate`, it draws. A show at rest costs a callback and draws nothing (as D-094).
 */
export class FrameClock {
  private handle: number | null = null;
  private last: number | null = null;
  private stale = true;

  constructor(
    private readonly advance: (seconds: number) => boolean,
    private readonly draw: () => void,
    private readonly frames: FrameSource = browserFrames,
  ) {}

  start(): void {
    this.handle ??= this.frames.request(this.tick);
  }

  stop(): void {
    if (this.handle !== null) this.frames.cancel(this.handle);
    this.handle = null;
    this.last = null;
  }

  /** The picture no longer matches: the next frame draws whether or not time moved it. */
  invalidate(): void {
    this.stale = true;
  }

  private readonly tick = (now: number): void => {
    const seconds = this.last === null ? 0 : Math.min(LONGEST_FRAME_SECONDS, (now - this.last) / 1000);
    this.last = now;
    if (this.advance(seconds) || this.stale) {
      this.stale = false;
      this.draw();
    }
    this.handle = this.frames.request(this.tick);
  };
}
