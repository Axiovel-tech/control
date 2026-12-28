/**
 * Advances something that moves by itself. Returns whether it is still moving
 * and needs another frame.
 */
export type Animator = (now: number) => boolean;

type Scheduler = {
  request: (callback: (now: number) => void) => number;
  cancel: (handle: number) => void;
};

const browserScheduler: Scheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel(handle) {
    cancelAnimationFrame(handle);
  },
};

/**
 * Draws a frame when somebody asked for one, and keeps drawing only while an
 * animator is moving. Nothing is scheduled otherwise.
 */
export class RenderLoop {
  private handle?: number;
  private running = false;
  private readonly animators = new Set<Animator>();

  constructor(
    private readonly draw: (now: number) => void,
    private readonly scheduler: Scheduler = browserScheduler
  ) {}

  add(animator: Animator) {
    this.animators.add(animator);
  }

  request() {
    if (this.running && this.handle === undefined) {
      this.handle = this.scheduler.request(this.tick);
    }
  }

  start() {
    this.running = true;
    this.request();
  }

  stop() {
    this.running = false;
    if (this.handle !== undefined) {
      this.scheduler.cancel(this.handle);
      this.handle = undefined;
    }
  }

  private readonly tick = (now: number) => {
    this.handle = undefined;
    let moving = false;
    for (const animator of this.animators) {
      moving = animator(now) || moving;
    }

    this.draw(now);
    if (moving) {
      this.request();
    }
  };
}
