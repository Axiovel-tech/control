import type { RtlsSurveyProfile } from '~/features/rtls/survey-profile';
import type { RtlsAnchor } from '~/features/rtls/types';
import type { PlannedPad } from '~/features/show-height/evaluate';
import type { PadReading } from '~/features/show-height/reading';

export const CELL = '0';
export const ORIGIN_AMSL = 100;

/** Four anchors at 1.5 m and four at 5 m above the floor. */
export const PROFILE: RtlsSurveyProfile = {
  format: 'axio-survey-profile',
  version: 1,
  name: 'Test hall',
  frame: { origin: 0, xAxis: 1 },
  tiers: ['low', 'high'],
  anchors: Array.from({ length: 8 }, (_, slot) => ({
    slot,
    plan: [slot % 4 < 2 ? 0 : 8, slot % 2 === 0 ? 0 : 8] as [number, number],
    height: slot < 4 ? 1.5 : 5,
    tier: slot < 4 ? 'low' : 'high',
  })),
};

export const LOADED = { cell: CELL, profile: PROFILE };

/** The anchors where the profile plans them: the floor is at -1.5 m. */
export const surveyedAnchors = (
  surveyId = 7,
  change: (slot: number) => Partial<RtlsAnchor> = () => ({})
): RtlsAnchor[] =>
  PROFILE.anchors.map(({ slot, height }) => {
    const down = 1.5 - height;
    return {
      id: `rtls::0::anchor_${slot}`,
      cell: CELL,
      index: slot,
      ned: { north: 0, east: 0, down },
      amsl: ORIGIN_AMSL - down,
      surveyId,
      planar: false,
      active: true,
      systemId: 101 + slot,
      ...change(slot),
    };
  });

export const plannedPads = (...pads: number[]): PlannedPad[] =>
  pads.map((pad, slot) => ({ uavId: String(slot + 1), slot, pad }));

/** Readings at the given heights above the hall floor of `surveyedAnchors`. */
export const readingsAbove = (
  ...heights: number[]
): Record<string, PadReading> =>
  Object.fromEntries(
    heights.map((height, index) => [
      String(index + 1),
      { amsl: ORIGIN_AMSL - 1.5 + height, samples: 6 },
    ])
  );
