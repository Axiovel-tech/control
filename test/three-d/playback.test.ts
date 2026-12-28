import { describe, expect, test } from '@jest/globals';

import { Base64 } from 'js-base64';

import { bakeShow } from '~/features/three-d/baked-show';
import { Playback, type Track } from '~/features/three-d/playback';

const createTrack = (duration: number) => {
  const track = {
    currentTime: 0,
    duration,
    muted: false,
    paused: true,
    play() {
      track.paused = false;
      return Promise.resolve();
    },
    pause() {
      track.paused = true;
    },
  };
  return track satisfies Track;
};

describe('playback', () => {
  let now = 0;
  const create = (duration = 60) => {
    now = 0;
    const playback = new Playback(() => now);
    playback.load(duration);
    return playback;
  };

  test('runs, pauses and goes on where it stopped', () => {
    const playback = create();
    playback.play();
    now = 2000;
    playback.pause();
    now = 9000;
    expect(playback.getTime()).toBe(2);
    playback.play();
    now = 10_000;
    expect(playback.advance()).toBe(3);
  });

  test('stops at the end and starts over from there', () => {
    const playback = create(5);
    playback.play();
    now = 7000;
    expect(playback.advance()).toBe(5);
    expect(playback.isPlaying).toBe(false);
    playback.play();
    expect(playback.getTime()).toBe(0);
  });

  test('takes the music along', () => {
    const playback = create();
    const track = createTrack(50);
    playback.setTrack(track);
    playback.seek(20);
    expect(track.currentTime).toBe(20);
    expect(track.paused).toBe(true);
    playback.play();
    expect(track.paused).toBe(false);
    playback.pause();
    expect(track.paused).toBe(true);
  });

  test('follows music that started late', () => {
    const playback = create();
    const track = createTrack(50);
    playback.setTrack(track);
    playback.play();
    now = 1000;
    track.currentTime = 0.7;
    expect(playback.advance()).toBeCloseTo(0.7);
    now = 1100;
    track.currentTime = 0.79;
    expect(playback.advance()).toBeCloseTo(0.8);
  });

  test('goes on after the music ended', () => {
    const playback = create(60);
    const track = createTrack(50);
    playback.setTrack(track);
    playback.seek(55);
    playback.play();
    expect(track.paused).toBe(true);
    now = 2000;
    expect(playback.advance()).toBe(57);
  });

  test('music that is taken away falls silent', () => {
    const playback = create();
    const track = createTrack(50);
    playback.setTrack(track);
    playback.play();
    playback.setTrack(undefined);
    expect(track.paused).toBe(true);
  });
});

describe('baked show', () => {
  const drone = {
    type: 'generic' as const,
    settings: {
      name: '1',
      home: [1, 2, 0] as [number, number, number],
      trajectory: {
        version: 1 as const,
        takeoffTime: 2,
        points: [
          [0, [1, 2, 0], []],
          [4, [1, 2, 4], []],
        ] as Array<[number, [number, number, number], []]>,
      },
    },
  };

  test('waits at the start, moves between samples and stays at the end', async () => {
    const show = await bakeShow([drone as never]);
    expect(show.duration).toBe(6);
    expect(show.getPositionAt(0, -5)).toEqual([1, 2, 0]);
    expect(show.getPositionAt(0, 4.03)![2]).toBeCloseTo(2.03, 2);
    expect(show.getPositionAt(0, 100)).toEqual([1, 2, 4]);
  });

  test('takes the colours of the light program', async () => {
    // orange for 0.4 s, then a fade to blue that takes 0.4 s
    const program = [4, 255, 128, 0, 20, 8, 0, 0, 255, 20, 0];
    const lit = {
      ...drone,
      settings: {
        ...drone.settings,
        lights: {
          version: 1,
          data: Base64.fromUint8Array(new Uint8Array(program)),
        },
      },
    };
    const show = await bakeShow([lit as never]);
    expect(show.getColorAt(0, 0.2)).toBe(0xff8000);
    expect(show.getColorAt(0, 0.5)).toBe(0xbf6040);
    expect(show.getColorAt(0, 5)).toBe(0x0000ff);
  });

  test('a drone without a trajectory has no position', async () => {
    const show = await bakeShow([
      drone as never,
      { type: 'generic', settings: { name: '2' } } as never,
    ]);
    expect(show.size).toBe(2);
    expect(show.getPositionAt(1, 1)).toBeUndefined();
  });
});
