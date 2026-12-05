import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  createEmptyVenuePlan,
  parseVenuePlan,
  serializeVenuePlan,
  VenuePlanFileError,
  venuePlanFileName,
} from '~/features/venue-plan/plan-file';

const LLOTJA = readFileSync(
  path.join(__dirname, 'fixtures/llotja-salo-contractacions.venue-plan.json'),
  'utf8'
);

const minimal = {
  format: 'axio-venue-plan',
  version: 1,
  id: 'hall',
  name: 'Hall',
  cellNorth: [0, 1],
  walls: [
    [0, 0],
    [10, 0],
    [10, 10],
  ],
};

const errorOf = (data: object | string) => {
  try {
    parseVenuePlan(typeof data === 'string' ? data : JSON.stringify(data));
  } catch (error) {
    return error instanceof VenuePlanFileError
      ? { reason: error.reason, where: error.where }
      : error;
  }

  return undefined;
};

describe('venue plan file', () => {
  it('reads the La Llotja plan and writes it back unchanged', () => {
    const plan = parseVenuePlan(LLOTJA);

    expect(plan.id).toBe('llotja-salo-contractacions');
    expect(plan.walls).toHaveLength(4);
    expect(plan.pillars.map(({ id }) => id)).toEqual(['P1', 'P2', 'P3', 'P4']);
    expect(plan.pillars[0].shape).toBe('diamond');
    expect(
      plan.openings.filter(({ kind }) => kind === 'entrance')
    ).toHaveLength(1);
    expect(parseVenuePlan(serializeVenuePlan(plan))).toEqual(plan);
    expect(JSON.parse(serializeVenuePlan(plan))).toEqual(JSON.parse(LLOTJA));
    expect(venuePlanFileName(plan)).toBe(
      'llotja-salo-contractacions.venue-plan.json'
    );
  });

  it('gives a plan without openings, pillars or lines empty ones', () => {
    const plan = parseVenuePlan(JSON.stringify(minimal));

    expect(plan.openings).toEqual([]);
    expect(plan.pillars).toEqual([]);
    expect(plan.lines).toEqual([]);
  });

  it('refuses to read back what the editor can make but Import cannot take', () => {
    const plan = createEmptyVenuePlan('Somewhere');
    const pillar = {
      id: 'P1',
      center: [5, 5] as [number, number],
      size: [1, 1] as [number, number],
    };

    expect(
      errorOf(serializeVenuePlan({ ...plan, pillars: [pillar, pillar] }))
    ).toEqual({ reason: 'duplicatePillar', where: 'P1' });
    expect(errorOf(serializeVenuePlan({ ...plan, cellNorth: [0, 0] }))).toEqual(
      expect.objectContaining({ reason: 'north' })
    );
  });

  it('starts a new plan that reads back', () => {
    const plan = createEmptyVenuePlan('Somewhere');

    expect(plan.name).toBe('Somewhere');
    expect(parseVenuePlan(serializeVenuePlan(plan))).toEqual(plan);
  });

  it.each<[string, object | string, string, string]>([
    ['not JSON', '{', 'notJson', ''],
    ['a list', '[]', 'missing', ''],
    ['another format', { ...minimal, format: 'other' }, 'format', 'format'],
    ['another version', { ...minimal, version: 2 }, 'version', 'version'],
    [
      'two corners',
      {
        ...minimal,
        walls: [
          [0, 0],
          [1, 0],
        ],
      },
      'corners',
      'walls',
    ],
    ['no north', { ...minimal, cellNorth: [0, 0] }, 'north', 'cellNorth'],
    ['no name', { ...minimal, name: 3 }, 'missing', 'name'],
    [
      'a text number',
      {
        ...minimal,
        walls: [
          [0, 0],
          [10, '0'],
          [10, 10],
        ],
      },
      'number',
      'walls[1][1]',
    ],
    [
      'a point of three',
      {
        ...minimal,
        walls: [
          [0, 0, 0],
          [10, 0],
          [10, 10],
        ],
      },
      'missing',
      'walls[0]',
    ],
  ])('refuses %s', (_name, data, reason, where) => {
    expect(errorOf(data)).toEqual({ reason, where });
  });

  it('refuses numbers JSON cannot carry', () => {
    const text = JSON.stringify(minimal).replace('[10,10]', '[10,1e999]');

    expect(errorOf(text)).toEqual({ reason: 'number', where: 'walls[2][1]' });
  });

  it('refuses bad pillars', () => {
    const pillar = { id: 'P1', center: [1, 1], size: [1, 1] };

    expect(errorOf({ ...minimal, pillars: [pillar, pillar] })).toEqual({
      reason: 'duplicatePillar',
      where: 'P1',
    });
    expect(
      errorOf({ ...minimal, pillars: [{ ...pillar, size: [1, 0] }] })
    ).toEqual({ reason: 'size', where: 'pillars[0].size' });
    expect(
      errorOf({ ...minimal, pillars: [{ ...pillar, shape: 'hexagon' }] })
    ).toEqual({ reason: 'shape', where: 'pillars[0].shape' });
  });

  it('refuses an opening without its ends', () => {
    expect(
      errorOf({ ...minimal, openings: [{ kind: 'door', from: [0, 0] }] })
    ).toEqual({ reason: 'missing', where: 'openings[0].to' });
  });
});
