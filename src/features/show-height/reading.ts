/**
 * @file The drones' heights at rest, averaged over a few seconds.
 *
 * The flight controller reports its altitude above mean sea level about
 * twice a second, cut to whole centimetres, and the store takes the reports
 * over in batches: a report counts once, by the time the server received it.
 */

import type { StoredUAV } from '~/features/uavs/types';
import { UAVAge } from '~/model/uav';
import UAVErrorCode from '~/flockwave/UAVErrorCode';

import { MAX_POSITION_AGE_MS, MAX_SPREAD_M, MIN_SAMPLES } from './constants';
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

/** The average of each drone, or why it has none. */
export function averageSamples(
  samples: HeightSamples,
  uavs: Uavs,
  uavIds: readonly string[]
): Record<string, PadReading> {
  return Object.fromEntries(
    uavIds.map((id): [string, PadReading] => {
      const heights = [...(samples[id]?.values() ?? [])];
      const missing =
        notAtRest(uavs[id]) ??
        (heights.length < MIN_SAMPLES
          ? 'noHeight'
          : roundMm(spread(heights)) > MAX_SPREAD_M
            ? 'moving'
            : undefined);
      return [
        id,
        missing === undefined
          ? {
              amsl: heights.reduce((a, b) => a + b, 0) / heights.length,
              samples: heights.length,
            }
          : { missing },
      ];
    })
  );
}
