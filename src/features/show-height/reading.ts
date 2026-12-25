/**
 * @file The drones' heights at rest, averaged over a few calm seconds. The
 * height of a drone that stands still can wobble for a while by more than a
 * calm one may, so a reading waits for a calm stretch of every drone.
 *
 * The flight controller reports its altitude above mean sea level about
 * twice a second, cut to whole centimetres, and the store takes the reports
 * over in batches: a report counts once, by the time the server received it.
 */

import type { StoredUAV } from '~/features/uavs/types';
import { UAVAge } from '~/model/uav';
import UAVErrorCode from '~/flockwave/UAVErrorCode';

import {
  AVERAGING_MS,
  MAX_POSITION_AGE_MS,
  MAX_SPREAD_M,
  MIN_SAMPLES,
} from './constants';
import { roundMm, spread } from './statistics';

/** Why a drone has no reading. */
export type NoReadingReason =
  | 'offline'
  | 'asleep'
  | 'armed'
  | 'noHeight'
  | 'moving';

export type PadReading =
  | { amsl: number; samples: number; missing?: undefined }
  | { missing: NoReadingReason };

/** The reports of each drone: when each was received and its altitude. */
export type HeightSamples = Record<string, Map<number, number>>;

type Uavs = Readonly<Record<string, StoredUAV | undefined>>;

/** Why the height of a drone says nothing about its pad now. */
const notAtRest = (uav: StoredUAV | undefined): NoReadingReason | undefined =>
  uav?.age !== UAVAge.ACTIVE
    ? 'offline'
    : uav.errors.includes(UAVErrorCode.SLEEPING)
      ? 'asleep'
      : uav.armed
        ? 'armed'
        : undefined;

/** When the position came in; `undefined` for one the drone gave long ago. */
const freshPositionTime = ({
  lastUpdated,
  positionUpdatedAt,
}: StoredUAV): number | undefined =>
  positionUpdatedAt !== undefined &&
  (lastUpdated ?? 0) - positionUpdatedAt <= MAX_POSITION_AGE_MS
    ? positionUpdatedAt
    : undefined;

/** Adds the latest report of each drone that stands at rest. */
export function addSamples(
  samples: HeightSamples,
  uavs: Uavs,
  uavIds: readonly string[]
): void {
  for (const id of uavIds) {
    const uav = uavs[id];
    const amsl = uav?.position?.amsl;
    const receivedAt = uav && freshPositionTime(uav);
    if (
      receivedAt !== undefined &&
      amsl !== undefined &&
      notAtRest(uav) === undefined
    ) {
      (samples[id] ??= new Map()).set(receivedAt, amsl);
    }
  }
}

const average = (values: readonly number[]): number =>
  values.reduce((a, b) => a + b, 0) / values.length;

/**
 * The heights of the latest calm stretch, unless the drone left that height
 * since: it is then being carried to another place.
 */
function calmHeights(
  reports: ReadonlyMap<number, number>
): number[] | undefined {
  const times = [...reports.keys()].sort((a, b) => a - b);
  // the times are the keys of the map
  const heights = times.map((time) => reports.get(time)!);
  for (let end = times.length; end >= MIN_SAMPLES; end--) {
    const start = Math.min(
      times.findLastIndex((time) => times[end - 1] - time >= AVERAGING_MS),
      end - MIN_SAMPLES
    );
    if (start < 0) {
      return undefined;
    }
    const stretch = heights.slice(start, end);
    if (roundMm(spread(stretch)) <= MAX_SPREAD_M) {
      const height = average(stretch);
      return heights
        .slice(end)
        .every((later) => roundMm(Math.abs(later - height)) <= MAX_SPREAD_M)
        ? stretch
        : undefined;
    }
  }
  return undefined;
}

/** Whether no drone that reports its height at rest is still to calm down. */
export const isEveryDroneCalm = (
  samples: HeightSamples,
  uavs: Uavs,
  uavIds: readonly string[]
): boolean =>
  uavIds.every(
    (id) =>
      samples[id] === undefined ||
      notAtRest(uavs[id]) !== undefined ||
      calmHeights(samples[id]) !== undefined
  );

/** The average of each drone, or why it has none. */
export function averageSamples(
  samples: HeightSamples,
  uavs: Uavs,
  uavIds: readonly string[]
): Record<string, PadReading> {
  return Object.fromEntries(
    uavIds.map((id): [string, PadReading] => {
      const missing = notAtRest(uavs[id]);
      if (missing !== undefined) {
        return [id, { missing }];
      }
      const reports = samples[id] ?? new Map<number, number>();
      const calm = calmHeights(reports);
      return [
        id,
        calm !== undefined
          ? { amsl: average(calm), samples: calm.length }
          : {
              missing:
                roundMm(spread([...reports.values()])) > MAX_SPREAD_M
                  ? 'moving'
                  : 'noHeight',
            },
      ];
    })
  );
}
