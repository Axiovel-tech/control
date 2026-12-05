/**
 * @file Reading and writing venue plan files (`<id>.venue-plan.json`).
 */

import type {
  PlanPoint,
  VenuePlan,
  VenuePlanLine,
  VenuePlanOpening,
  VenuePlanPillar,
  VenuePlanPillarShape,
} from './types';

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

export type VenuePlanFileErrorReason =
  | 'notJson'
  | 'format'
  | 'version'
  | 'missing'
  | 'number'
  | 'corners'
  | 'duplicatePillar'
  | 'size'
  | 'shape'
  | 'north';

/**
 * Why a file is not a venue plan; `where` names the offending member, such
 * as `pillars[2].size`, and the panel words the reason for the crew.
 */
export class VenuePlanFileError extends Error {
  readonly reason: VenuePlanFileErrorReason;
  readonly where: string;

  constructor(reason: VenuePlanFileErrorReason, where = '') {
    super(where ? `${reason}: ${where}` : reason);
    this.name = 'VenuePlanFileError';
    this.reason = reason;
    this.where = where;
  }
}

export const VENUE_PLAN_FORMAT = 'axio-venue-plan';
export const VENUE_PLAN_VERSION = 1;

const PILLAR_SHAPES: ReadonlySet<string> = new Set<VenuePlanPillarShape>([
  'box',
  'diamond',
  'round',
]);

export const isPillarShape = (value: string): value is VenuePlanPillarShape =>
  PILLAR_SHAPES.has(value);

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const objectAt = (value: Json | undefined, where: string): JsonObject => {
  if (!isObject(value)) {
    throw new VenuePlanFileError('missing', where);
  }

  return value;
};

const arrayAt = (
  value: Json | undefined,
  where: string,
  optional = false
): Json[] => {
  if (optional && value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new VenuePlanFileError('missing', where);
  }

  return value;
};

const stringAt = (value: Json | undefined, where: string): string => {
  if (typeof value !== 'string') {
    throw new VenuePlanFileError('missing', where);
  }

  return value;
};

const optionalStringAt = (
  value: Json | undefined,
  where: string
): string | undefined =>
  value === undefined ? undefined : stringAt(value, where);

const numberAt = (value: Json | undefined, where: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new VenuePlanFileError('number', where);
  }

  return value;
};

const pointAt = (value: Json | undefined, where: string): PlanPoint => {
  const items = arrayAt(value, where);
  if (items.length !== 2) {
    throw new VenuePlanFileError('missing', where);
  }

  return [numberAt(items[0], `${where}[0]`), numberAt(items[1], `${where}[1]`)];
};

const pointsAt = (value: Json | undefined, where: string): PlanPoint[] =>
  arrayAt(value, where).map((item, index) =>
    pointAt(item, `${where}[${index}]`)
  );

const parseOpening = (value: Json, where: string): VenuePlanOpening => {
  const item = objectAt(value, where);
  const label = optionalStringAt(item.label, `${where}.label`);
  return {
    kind: stringAt(item.kind, `${where}.kind`),
    from: pointAt(item.from, `${where}.from`),
    to: pointAt(item.to, `${where}.to`),
    ...(label === undefined ? {} : { label }),
  };
};

const parseShape = (
  value: Json | undefined,
  where: string
): VenuePlanPillarShape | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value === 'string' && isPillarShape(value)) {
    return value;
  }

  throw new VenuePlanFileError('shape', where);
};

const parsePillar = (value: Json, where: string): VenuePlanPillar => {
  const item = objectAt(value, where);
  const size = pointAt(item.size, `${where}.size`);
  if (size[0] <= 0 || size[1] <= 0) {
    throw new VenuePlanFileError('size', `${where}.size`);
  }

  const label = optionalStringAt(item.label, `${where}.label`);
  const shape = parseShape(item.shape, `${where}.shape`);
  return {
    id: stringAt(item.id, `${where}.id`),
    center: pointAt(item.center, `${where}.center`),
    size,
    ...(label === undefined ? {} : { label }),
    ...(shape === undefined ? {} : { shape }),
  };
};

const parseLine = (value: Json, where: string): VenuePlanLine => {
  const item = objectAt(value, where);
  return {
    kind: stringAt(item.kind, `${where}.kind`),
    points: pointsAt(item.points, `${where}.points`),
  };
};

const parsePillars = (value: Json | undefined): VenuePlanPillar[] => {
  const pillars = arrayAt(value, 'pillars', true).map((item, index) =>
    parsePillar(item, `pillars[${index}]`)
  );
  const seen = new Set<string>();
  for (const { id } of pillars) {
    if (seen.has(id)) {
      throw new VenuePlanFileError('duplicatePillar', id);
    }

    seen.add(id);
  }

  return pillars;
};

const parseJson = (text: string): Json => {
  try {
    const data: Json = JSON.parse(text);
    return data;
  } catch {
    throw new VenuePlanFileError('notJson');
  }
};

/**
 * Reads a venue plan file; throws a {@link VenuePlanFileError} that says
 * what is wrong with it.
 */
export const parseVenuePlan = (text: string): VenuePlan => {
  const data = objectAt(parseJson(text), '');
  if (data.format !== VENUE_PLAN_FORMAT) {
    throw new VenuePlanFileError('format', 'format');
  }

  if (data.version !== VENUE_PLAN_VERSION) {
    throw new VenuePlanFileError('version', 'version');
  }

  const walls = pointsAt(data.walls, 'walls');
  if (walls.length < 3) {
    throw new VenuePlanFileError('corners', 'walls');
  }

  const cellNorth = pointAt(data.cellNorth, 'cellNorth');
  if (cellNorth[0] === 0 && cellNorth[1] === 0) {
    throw new VenuePlanFileError('north', 'cellNorth');
  }

  return {
    format: VENUE_PLAN_FORMAT,
    version: VENUE_PLAN_VERSION,
    id: stringAt(data.id, 'id'),
    name: stringAt(data.name, 'name'),
    cellNorth,
    walls,
    openings: arrayAt(data.openings, 'openings', true).map((item, index) =>
      parseOpening(item, `openings[${index}]`)
    ),
    pillars: parsePillars(data.pillars),
    lines: arrayAt(data.lines, 'lines', true).map((item, index) =>
      parseLine(item, `lines[${index}]`)
    ),
  };
};

export const serializeVenuePlan = (plan: VenuePlan): string =>
  `${JSON.stringify(plan, null, 2)}\n`;

export const venuePlanFileName = (plan: VenuePlan): string =>
  `${plan.id || 'venue'}.venue-plan.json`;

/** A plan to draw from scratch: a 20 m square with cell north up the page. */
export const createEmptyVenuePlan = (name: string): VenuePlan => ({
  format: VENUE_PLAN_FORMAT,
  version: VENUE_PLAN_VERSION,
  id: 'new-venue',
  name,
  cellNorth: [0, 1],
  walls: [
    [0, 0],
    [20, 0],
    [20, 20],
    [0, 20],
  ],
  openings: [],
  pillars: [],
  lines: [],
});
