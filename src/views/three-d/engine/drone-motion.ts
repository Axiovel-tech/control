import type { Coordinate3D } from '~/utils/math';

/** Moves smaller than this are noise of a drone at rest, metres. */
const SMALLEST_MOVE = 0.01;

/** Longest time a drone takes to glide to a new position, ms. */
const LONGEST_GLIDE = 500;

/**
 * Glides a drone from one reported position to the next, so that it moves
 * smoothly between the reports. It takes as long as the time between the last
 * two reports, and never moves past a reported position.
 */
export class DroneMotion {
  readonly position: Coordinate3D;
  private from: Coordinate3D;
  private to: Coordinate3D;
  private start: number;
  private duration = 0;

  constructor(position: Coordinate3D, now: number) {
    this.position = [...position];
    this.from = [...position];
    this.to = [...position];
    this.start = now;
  }

  /** Takes a new report. Returns whether the drone moved. */
  report(position: Coordinate3D, now: number): boolean {
    const moved =
      Math.hypot(
        position[0] - this.to[0],
        position[1] - this.to[1],
        position[2] - this.to[2]
      ) >= SMALLEST_MOVE;
    if (moved) {
      this.advance(now);
      this.from = [...this.position];
      this.to = [...position];
      this.duration = Math.min(now - this.start, LONGEST_GLIDE);
      this.start = now;
    }

    return moved;
  }

  /** Returns whether the drone is still on its way. */
  advance(now: number): boolean {
    const share =
      this.duration > 0
        ? Math.min(Math.max((now - this.start) / this.duration, 0), 1)
        : 1;
    for (let axis = 0; axis < 3; axis++) {
      this.position[axis] =
        this.from[axis] + (this.to[axis] - this.from[axis]) * share;
    }

    return share < 1;
  }
}
