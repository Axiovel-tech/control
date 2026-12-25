import { describe, expect, it } from '@jest/globals';
import JSZip from 'jszip';

import {
  isVenuePackage,
  parseVenuePackage,
} from '~/features/venue-plan/package-file';
import { VenuePlanFileError } from '~/features/venue-plan/plan-file';

import { squareHall } from './venue-test-store';

const venue = () => ({
  format: 'axio-venue',
  version: 1,
  id: 'hall',
  name: 'Hall',
  revision: 'abc',
  hall: { model: 'hall.glb.gz', textures: ['full', 'half'], exposure: 0.6 },
  stages: [
    {
      id: 'deck',
      name: 'Deck',
      origin: [16, 2.5],
      yaw: 90,
      floor: 1,
      limits: {
        region: [
          [
            [0, 0],
            [20, 0],
            [20, 20],
          ],
        ],
        ceiling: 8.5,
        keepOuts: [{ name: 'Lamp', center: [5, 5], radius: 1, from: 4 }],
        zones: [],
      },
    },
  ],
});

const FILES: Record<string, string | undefined> = {
  'venue.json': JSON.stringify(venue()),
  'plan.json': JSON.stringify(squareHall()),
  'hall.glb.gz': 'model',
  'full/tex/floor.webp': 'large',
  'half/tex/floor.webp': 'small',
  'notes.txt': 'not part of the hall',
};

const pack = async (changes: typeof FILES = {}) => {
  const zip = new JSZip();
  for (const [name, content] of Object.entries({ ...FILES, ...changes })) {
    if (content !== undefined) {
      zip.file(name, content);
    }
  }

  return zip.generateAsync({ type: 'arraybuffer' });
};

const problemWith = async (data: ArrayBuffer) => {
  try {
    await parseVenuePackage(data);
    return undefined;
  } catch (error) {
    return error instanceof VenuePlanFileError
      ? [error.reason, error.where]
      : error;
  }
};

describe('venue packages', () => {
  it('holds the plan, the stages and the files of the hall', async () => {
    const parsed = await parseVenuePackage(await pack());

    expect(parsed.plan).toEqual(squareHall());
    expect(parsed.venue.stages).toEqual(venue().stages);
    expect(parsed.venue.hall).toEqual(venue().hall);
    expect([...parsed.files.keys()].sort()).toEqual([
      'full/tex/floor.webp',
      'half/tex/floor.webp',
      'hall.glb.gz',
    ]);
    expect(
      new TextDecoder().decode(parsed.files.get('half/tex/floor.webp'))
    ).toBe('small');
  });

  it('is told from a plan alone by its content', async () => {
    const plan = new TextEncoder().encode(FILES['plan.json']);

    expect(isVenuePackage(await pack())).toBe(true);
    expect(isVenuePackage(plan.buffer)).toBe(false);
    expect(isVenuePackage(new ArrayBuffer(0))).toBe(false);
  });

  it('reads where the anchors stand, if it says so', async () => {
    const anchor = (slot: number, plan: number[]) => ({
      slot,
      plan,
      height: 0.5,
      tier: 'low',
      name: `Corner ${slot}`,
    });
    const profile = {
      format: 'axio-survey-profile',
      version: 1,
      name: 'Tripods',
      frame: { origin: 0, xAxis: 1 },
      tiers: ['low'],
      anchors: [anchor(0, [1, 1]), anchor(1, [9, 1]), anchor(2, [1, 9])],
    };
    const withAnchors = async (content: object) =>
      pack({ 'anchors.json': JSON.stringify(content) });
    const { venue: read } = await parseVenuePackage(await withAnchors(profile));

    expect((await parseVenuePackage(await pack())).venue.anchors).toBe(
      undefined
    );
    expect(read.anchors?.name).toBe('Tripods');
    expect(read.anchors?.places[1]).toEqual({
      slot: 1,
      plan: [9, 1],
      height: 0.5,
    });
    expect(
      await problemWith(await withAnchors({ ...profile, anchors: [] }))
    ).toEqual(['anchors', 'anchors.json']);
  });

  it('says what is wrong with a file', async () => {
    const whole = await pack();
    const wrong = async (change: object) =>
      problemWith(
        await pack({ 'venue.json': JSON.stringify({ ...venue(), ...change }) })
      );

    expect(await problemWith(whole.slice(0, 200))).toEqual(['incomplete', '']);
    const damaged = new Uint8Array(whole.slice(0));
    damaged[new TextDecoder('latin1').decode(whole).indexOf('large')] ^= 1;
    expect(await problemWith(damaged.buffer)).toEqual(['incomplete', '']);
    expect(await problemWith(await pack({ 'plan.json': undefined }))).toEqual([
      'missing',
      'plan.json',
    ]);
    expect(await problemWith(await pack({ 'hall.glb.gz': undefined }))).toEqual(
      ['missing', 'hall.glb.gz']
    );
    expect(await wrong({ format: 'other' })).toEqual(['format', 'format']);
    expect(await wrong({ version: 2 })).toEqual(['version', 'version']);
    expect(
      await wrong({ stages: [{ ...venue().stages[0], yaw: 'north' }] })
    ).toEqual(['number', 'stages[0].yaw']);
  });
});
