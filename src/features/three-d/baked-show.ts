/**
 * @file A show as tables of positions and colours over time.
 *
 * The players of the show format remember every segment they pass, and a jump
 * back in time makes the one for lights replay the show from its start. The
 * tables are small, and any moment of them costs the same to read.
 */

import {
  type Color,
  createLightProgramPlayer,
  createTrajectoryPlayer,
  type DroneSpecification,
} from '@skybrush/show-format';

import { getDurationOfTrajectory } from '~/features/show/trajectory';
import type { Coordinate3D } from '~/utils/math';

/** Samples per second. Positions are interpolated in between, colours not. */
const POSITION_RATE = 10;
const COLOR_RATE = 50;

/** Longest time the browser is kept from its other work, ms. */
const LONGEST_SLICE = 8;

type BakedDrone = {
  /** x, y, z of every sample, in show coordinates; empty if it never flies. */
  positions: Float32Array;
  /** red, green, blue of every sample. */
  colors: Uint8Array;
};

const extentOf = (drones: BakedDrone[]): [Coordinate3D, Coordinate3D] => {
  const min: Coordinate3D = [Infinity, Infinity, Infinity];
  const max: Coordinate3D = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of drones) {
    for (let index = 0; index < positions.length; index++) {
      const axis = index % 3;
      min[axis] = Math.min(min[axis], positions[index]);
      max[axis] = Math.max(max[axis], positions[index]);
    }
  }

  return [min, max];
};

export class BakedShow {
  /** Lowest and highest coordinates that any drone reaches. */
  readonly extent: [Coordinate3D, Coordinate3D];

  constructor(
    /** Length of the show, seconds. */
    readonly duration: number,
    private readonly drones: BakedDrone[]
  ) {
    this.extent = extentOf(drones);
  }

  /** Number of drones in the show, those that never fly included. */
  get size(): number {
    return this.drones.length;
  }

  /** Where a drone is; undefined if it has no trajectory. */
  getPositionAt(index: number, time: number): Coordinate3D | undefined {
    const { positions } = this.drones[index];
    if (positions.length === 0) {
      return undefined;
    }

    const last = positions.length / 3 - 1;
    const sample = Math.min(Math.max(time * POSITION_RATE, 0), last);
    const from = Math.min(Math.floor(sample), Math.max(last - 1, 0));
    const to = Math.min(from + 1, last);
    const share = sample - from;
    const at = (axis: number) =>
      positions[from * 3 + axis] * (1 - share) +
      positions[to * 3 + axis] * share;
    return [at(0), at(1), at(2)];
  }

  /** Colour of the light of a drone as an sRGB hex value. */
  getColorAt(index: number, time: number): number {
    const { colors } = this.drones[index];
    const last = colors.length / 3 - 1;
    // the margin keeps a time that is a sample from rounding down to the one
    // before it
    const sample =
      Math.min(Math.max(Math.floor(time * COLOR_RATE + 1e-6), 0), last) * 3;
    return (
      (colors[sample] << 16) | (colors[sample + 1] << 8) | colors[sample + 2]
    );
  }
}

/** Fills the tables of a drone step by step, so that the caller can pause. */
function* bakeDrone(
  { settings: { trajectory, lights } }: DroneSpecification,
  duration: number
): Generator<void, BakedDrone> {
  const steps = Math.ceil(duration * POSITION_RATE) + 1;
  const positions = new Float32Array(trajectory ? steps * 3 : 0);
  if (trajectory) {
    const player = createTrajectoryPlayer(trajectory);
    const point = { x: 0, y: 0, z: 0 };
    for (let step = 0; step < steps; step++) {
      player.getPositionAt(step / POSITION_RATE, point);
      positions.set([point.x, point.y, point.z], step * 3);
      yield;
    }
  }

  const colorSteps = Math.ceil(duration * COLOR_RATE) + 1;
  const colors = new Uint8Array(colorSteps * 3);
  const player = createLightProgramPlayer(lights);
  const color: Color = [0, 0, 0];
  for (let step = 0; step < colorSteps; step++) {
    player.evaluateColorAt(step / COLOR_RATE, color);
    // the player gives shares of the full brightness
    colors.set(
      color.map((share) => Math.round(share * 255)),
      step * 3
    );
    yield;
  }

  return { positions, colors };
}

const pause = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve);
  });

/**
 * Bakes a show in short slices, in between which the browser stays responsive.
 * Rejects when the signal aborts.
 */
export const bakeShow = async (
  drones: DroneSpecification[],
  signal?: AbortSignal
): Promise<BakedShow> => {
  const duration = Math.max(
    0,
    ...drones.map(({ settings: { trajectory } }) =>
      trajectory ? (getDurationOfTrajectory(trajectory) ?? 0) : 0
    )
  );

  const baked: BakedDrone[] = [];
  let sliceEnd = performance.now() + LONGEST_SLICE;
  for (const drone of drones) {
    const steps = bakeDrone(drone, duration);
    let step = steps.next();
    while (!step.done) {
      if (performance.now() > sliceEnd) {
        await pause();
        signal?.throwIfAborted();
        sliceEnd = performance.now() + LONGEST_SLICE;
      }

      step = steps.next();
    }

    baked.push(step.value);
  }

  return new BakedShow(duration, baked);
};
