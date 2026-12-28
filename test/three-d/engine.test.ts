import { describe, expect, it, jest } from '@jest/globals';
import { Box3, PerspectiveCamera, Vector3 } from 'three';

import {
  hallAround,
  isInside,
  roomBetween,
} from '~/views/three-d/engine/bounds';
import { SpeedCheck } from '~/views/three-d/engine/detail';
import { DroneMotion } from '~/views/three-d/engine/drone-motion';
import { frameBox } from '~/views/three-d/engine/framing';
import { RenderLoop } from '~/views/three-d/engine/render-loop';

const createLoop = () => {
  const pending: Array<(now: number) => void> = [];
  const draw = jest.fn();
  const loop = new RenderLoop(draw, {
    request: (callback) => pending.push(callback),
    cancel() {
      pending.length = 0;
    },
  });
  const step = (now = 0) => pending.shift()?.(now);
  return { draw, loop, pending, step };
};

describe('render loop', () => {
  it('goes quiet when nothing moves', () => {
    const { draw, loop, pending, step } = createLoop();
    loop.start();
    step();

    expect(draw).toHaveBeenCalledTimes(1);
    expect(pending).toHaveLength(0);
  });

  it('draws one frame for many requests', () => {
    const { loop, pending } = createLoop();
    loop.start();
    loop.request();
    loop.request();

    expect(pending).toHaveLength(1);
  });

  it('keeps drawing while something moves, and moves everything', () => {
    const { draw, loop, pending, step } = createLoop();
    let left = 2;
    const other = jest.fn(() => false);
    loop.add(() => --left > 0);
    loop.add(other);
    loop.start();
    step();
    step();

    expect(draw).toHaveBeenCalledTimes(2);
    expect(other).toHaveBeenCalledTimes(2);
    expect(pending).toHaveLength(0);
  });

  it('draws nothing once stopped, whoever asks', () => {
    const { loop, pending } = createLoop();
    loop.start();
    loop.stop();
    loop.request();

    expect(pending).toHaveLength(0);
  });
});

describe('drone motion', () => {
  it('glides over the time between two reports and stops there', () => {
    const motion = new DroneMotion([0, 0, 0], 0);
    expect(motion.report([1, 0, 0], 200)).toBe(true);

    expect(motion.advance(300)).toBe(true);
    expect(motion.position[0]).toBeCloseTo(0.5);
    expect(motion.advance(1000)).toBe(false);
    expect(motion.position).toEqual([1, 0, 0]);
  });

  it('continues from where the drone is seen when a report comes early', () => {
    const motion = new DroneMotion([0, 0, 0], 0);
    motion.report([1, 0, 0], 200);
    motion.report([1, 1, 0], 300);

    expect(motion.position[0]).toBeCloseTo(0.5);
    motion.advance(400);
    expect(motion.position).toEqual([1, 1, 0]);
  });

  it('takes no noise for a move, but notices a slow drift', () => {
    const motion = new DroneMotion([0, 0, 0], 0);

    expect(motion.report([0.006, 0, 0], 100)).toBe(false);
    expect(motion.report([0.012, 0, 0], 200)).toBe(true);
  });

  it('does not crawl to a drone that was silent for long', () => {
    const motion = new DroneMotion([0, 0, 0], 0);
    motion.report([5, 0, 0], 60_000);

    expect(motion.advance(60_500)).toBe(false);
  });
});

describe('empty hall', () => {
  it('is 30 by 20 metres when nothing is in it', () => {
    expect(hallAround([])).toEqual({
      min: [-15, -10],
      max: [15, 10],
      height: 9,
    });
  });

  it('holds everything with free floor around it', () => {
    const points: Array<[number, number, number]> = [
      [40, 3, 12.5],
      [2, -20, 0],
    ];
    const hall = hallAround(points);

    expect(points.every((point) => isInside(hall, point))).toBe(true);
    expect(hall.max[0] - 40).toBeGreaterThanOrEqual(4);
    expect(hall.height).toBeGreaterThan(12.5);
  });

  it('does not grow for a drone with a lost position', () => {
    expect(
      hallAround([
        [4_000_000, 0, 0],
        [NaN, 1, 1],
      ])
    ).toEqual(hallAround([]));
  });

  it('takes the corners of a room in any order', () => {
    expect(roomBetween([5, -4, 3], [-5, 4, 0])).toEqual({
      min: [-5, -4],
      max: [5, 4],
      height: 3,
    });
  });
});

describe('detail', () => {
  const verdictOf = (frameTimes: number[]) => {
    const check = new SpeedCheck();
    return frameTimes.map((time) => check.add(time)).find(Boolean);
  };

  it('forgives single slow frames and pauses', () => {
    const quick = Array.from({ length: 90 }, () => 16);
    expect(verdictOf(quick.with(10, 200))).toBe('fine');
    expect(verdictOf(quick.with(0, 60_000))).toBe('fine');
  });

  it('steps down on a computer that is slow or hardly draws at all', () => {
    expect(verdictOf(Array.from({ length: 90 }, () => 40))).toBe('slow');
    expect(verdictOf([4000, 4000, 4000, 4000])).toBeUndefined();
    expect(verdictOf([4000, 4000, 4000, 4000, 4000])).toBe('slow');
  });
});

describe('framing', () => {
  it.each([0.4, 1, 2.5])('holds the whole box at aspect %p', (aspect) => {
    const camera = new PerspectiveCamera(45, aspect, 0.1, 1000);
    camera.updateProjectionMatrix();
    const box = new Box3(new Vector3(-3, 0, -8), new Vector3(9, 4, 2));
    frameBox(camera, box);

    let widest = 0;
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z]) {
          const seen = new Vector3(x, y, z).project(camera);
          widest = Math.max(widest, Math.abs(seen.x), Math.abs(seen.y));
        }
      }
    }

    expect(widest).toBeLessThan(1);
    expect(widest).toBeGreaterThan(0.85);
    expect(camera.position.y).toBeGreaterThan(box.max.y);
  });
});
