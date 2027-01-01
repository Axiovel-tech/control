/**
 * @file Reading venue packages (`<id>.axvenue`): the plan of a venue with its
 * stages and a 3D model of the hall, in one ZIP file.
 */

import JSZip from 'jszip';

import {
  parseSurveyProfile,
  type RtlsSurveyProfile,
} from '~/features/rtls/survey-profile';

import {
  arrayAt,
  type Json,
  type JsonObject,
  numberAt,
  objectAt,
  parseJson,
  parseVenuePlan,
  pointAt,
  pointsAt,
  stringAt,
  VenuePlanFileError,
} from './plan-file';
import type {
  HallTextureSize,
  HeightRange,
  StageLimits,
  Venue,
  VenueHall,
  VenuePlan,
  VenueStage,
} from './types';

export const VENUE_FORMAT = 'axio-venue';
export const VENUE_VERSION = 1;

export type VenuePackage = {
  venue: Venue;
  plan: VenuePlan;
  /** Where the anchors are planned to stand in this venue. */
  layout?: RtlsSurveyProfile;
  /** Files of the hall by their path in the package. */
  files: Map<string, ArrayBuffer>;
};

const itemsAt = <T>(
  value: Json | undefined,
  where: string,
  parse: (item: JsonObject, where: string) => T
): T[] =>
  arrayAt(value, where).map((item, index) => {
    const place = `${where}[${index}]`;
    return parse(objectAt(item, place), place);
  });

const parseRange = (item: JsonObject, where: string): HeightRange => ({
  ...(item.from === undefined
    ? {}
    : { from: numberAt(item.from, `${where}.from`) }),
  ...(item.to === undefined ? {} : { to: numberAt(item.to, `${where}.to`) }),
});

const outlinesAt = (value: Json | undefined, where: string) =>
  arrayAt(value, where).map((outline, index) =>
    pointsAt(outline, `${where}[${index}]`)
  );

const parseLimits = (value: Json | undefined, where: string): StageLimits => {
  const limits = objectAt(value, where);
  return {
    region: outlinesAt(limits.region, `${where}.region`),
    ceiling: numberAt(limits.ceiling, `${where}.ceiling`),
    keepOuts: itemsAt(limits.keepOuts, `${where}.keepOuts`, (item, at) => ({
      name: stringAt(item.name, `${at}.name`),
      center: pointAt(item.center, `${at}.center`),
      radius: numberAt(item.radius, `${at}.radius`),
      ...parseRange(item, at),
    })),
    zones: itemsAt(limits.zones, `${where}.zones`, (item, at) => ({
      name: stringAt(item.name, `${at}.name`),
      outlines: outlinesAt(item.outlines, `${at}.outlines`),
      ...parseRange(item, at),
    })),
  };
};

const parseStage = (item: JsonObject, where: string): VenueStage => ({
  id: stringAt(item.id, `${where}.id`),
  name: stringAt(item.name, `${where}.name`),
  origin: pointAt(item.origin, `${where}.origin`),
  yaw: numberAt(item.yaw, `${where}.yaw`),
  floor: numberAt(item.floor, `${where}.floor`),
  limits: parseLimits(item.limits, `${where}.limits`),
});

const isTextureSize = (value: string): value is HallTextureSize =>
  value === 'full' || value === 'half';

const parseHall = (value: Json | undefined): VenueHall => {
  const hall = objectAt(value, 'hall');
  const textures = arrayAt(hall.textures, 'hall.textures')
    .map((size, index) => stringAt(size, `hall.textures[${index}]`))
    .filter(isTextureSize);
  if (textures.length === 0) {
    throw new VenuePlanFileError('missing', 'hall.textures');
  }

  return {
    model: stringAt(hall.model, 'hall.model'),
    textures,
    exposure: numberAt(hall.exposure, 'hall.exposure'),
  };
};

const parseVenue = (text: string): Venue => {
  const data = objectAt(parseJson(text), '');
  if (data.format !== VENUE_FORMAT) {
    throw new VenuePlanFileError('format', 'format');
  }

  if (data.version !== VENUE_VERSION) {
    throw new VenuePlanFileError('version', 'version');
  }

  return {
    id: stringAt(data.id, 'id'),
    name: stringAt(data.name, 'name'),
    revision: stringAt(data.revision, 'revision'),
    hall: parseHall(data.hall),
    stages: itemsAt(data.stages, 'stages', parseStage),
  };
};

const ANCHORS_FILE = 'anchors.json';

/** Reads an anchor layout: a survey profile. */
export const parseLayout = (
  text: string,
  where = ANCHORS_FILE
): RtlsSurveyProfile => {
  const { profile, error } = parseSurveyProfile(parseJson(text));
  if (profile === undefined) {
    throw new VenuePlanFileError('anchors', where, error);
  }

  return profile;
};

/** Whether a file is a venue package, judging by the start of a ZIP file. */
export const isVenuePackage = (data: ArrayBuffer): boolean => {
  const [first, second] = new Uint8Array(data, 0, Math.min(data.byteLength, 2));
  return first === 0x50 && second === 0x4b;
};

/**
 * Reads a venue package; throws a {@link VenuePlanFileError} that says what is
 * wrong with it.
 */
export const parseVenuePackage = async (
  data: ArrayBuffer
): Promise<VenuePackage> => {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data, { checkCRC32: true });
  } catch {
    throw new VenuePlanFileError('incomplete');
  }

  const textOf = async (name: string) => {
    const file = zip.file(name);
    if (file === null) {
      throw new VenuePlanFileError('missing', name);
    }

    return file.async('string');
  };

  const venue = parseVenue(await textOf('venue.json'));
  const plan = parseVenuePlan(await textOf('plan.json'));
  // in a venue package, the plan of the anchors is that of the venue
  const layout =
    zip.file(ANCHORS_FILE) === null
      ? undefined
      : { ...parseLayout(await textOf(ANCHORS_FILE)), venue: venue.id };

  const { model, textures } = venue.hall;
  if (zip.file(model) === null) {
    throw new VenuePlanFileError('missing', model);
  }

  const names = Object.keys(zip.files).filter(
    (name) =>
      !zip.files[name].dir &&
      (name === model || textures.some((size) => name.startsWith(`${size}/`)))
  );
  const files = new Map(
    await Promise.all(
      names.map(
        async (name): Promise<[string, ArrayBuffer]> => [
          name,
          await zip.files[name].async('arraybuffer'),
        ]
      )
    )
  );

  return { venue, plan, layout, files };
};
