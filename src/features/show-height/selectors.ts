import { createSelector } from '@reduxjs/toolkit';
import isNil from 'lodash-es/isNil';

import { getMissionMapping } from '~/features/mission/selectors';
import { supportsShowHeightReference } from '~/features/servers/selectors';
import {
  getGdmShowInfo,
  getTrajectories,
  isShowIndoor,
  isShowOutdoor,
} from '~/features/show/selectors';
import type { AppSelector, RootState } from '~/store/reducers';
import { createDeepResultSelector } from '~/utils/selectors';

import {
  type DroneHeight,
  evaluateShowHeight,
  type PlannedPad,
  type ShowHeightEvaluation,
  standsTooHigh,
} from './evaluate';
import { type SurveyHeights, surveyHeights } from './floor';
import { plannedShowHeights } from './planned';
import type { ShowHeightRecord, ShowHeightSliceState } from './slice';

export const getShowHeightState: AppSelector<ShowHeightSliceState> = (state) =>
  state.showHeight;

const isIndoorGdmShow: AppSelector<boolean> = (state) =>
  isShowIndoor(state) && getGdmShowInfo(state) !== undefined;

/**
 * The show height is set for indoor `.gdm` shows only, and only with a server
 * that has the drones check it.
 */
export const isShowHeightUsed: AppSelector<boolean> = (state) =>
  isIndoorGdmShow(state) && supportsShowHeightReference(state) === true;

/**
 * Whether a show marked outdoor is loaded while anchors are online: probably
 * an indoor show with the wrong mark, whose height nobody sets.
 */
export const isShowWithAnchorsMarkedOutdoor: AppSelector<boolean> = (state) =>
  isShowOutdoor(state) &&
  getGdmShowInfo(state) !== undefined &&
  supportsShowHeightReference(state) === true &&
  state.rtls.anchors.some(({ active }) => active);

const getPlannedShowHeights = createSelector(
  getTrajectories,
  plannedShowHeights
);

/** Every drone of the mission with the pad planned for its slot. */
export const getPlannedPads: AppSelector<PlannedPad[]> = createSelector(
  getMissionMapping,
  getPlannedShowHeights,
  (mapping, { pads }) =>
    mapping.flatMap((uavId, slot) => {
      const pad = pads[slot];
      return isNil(uavId) || pad === undefined ? [] : [{ uavId, slot, pad }];
    })
);

/** Keeps its result while the server lists the same anchors again. */
export const getSurveyHeights: AppSelector<SurveyHeights> =
  createDeepResultSelector(
    (state: RootState) => state.rtls.anchors,
    (state: RootState) => state.rtlsSurvey.profile,
    surveyHeights
  );

/**
 * - `set`: the record holds and is sent;
 * - `stale`: it was set, but no longer holds;
 * - `without`: the operator chose to upload without a height;
 * - `unset`: nothing was decided yet.
 */
export type ShowHeightDecision = 'set' | 'stale' | 'without' | 'unset';

export const getShowHeightDecision: AppSelector<ShowHeightDecision> = (
  state
) => {
  const { record, staleReason, withoutHeightFor } = getShowHeightState(state);
  const showHash = getGdmShowInfo(state)?.showHash;
  return record !== undefined
    ? staleReason === undefined && record.showHash === showHash
      ? 'set'
      : 'stale'
    : withoutHeightFor !== undefined && withoutHeightFor === showHash
      ? 'without'
      : 'unset';
};

/** Whether an upload may start: the show height is decided or not used. */
export const isShowHeightDecided: AppSelector<boolean> = (state) =>
  !isShowHeightUsed(state) ||
  ['set', 'without'].includes(getShowHeightDecision(state));

/** The drones the record says nothing about where they stand now. */
export const getUncheckedPads: AppSelector<PlannedPad[]> = createSelector(
  getPlannedPads,
  (state: RootState) => getShowHeightState(state).record,
  (pads, record) =>
    record === undefined
      ? []
      : pads.filter(({ uavId, slot }) => record.drones[uavId]?.slot !== slot)
);

/**
 * The record, while it holds: the fleet's height stays as it is then, and new
 * readings are only checked against it.
 */
export const getHeldShowHeight: AppSelector<ShowHeightRecord | undefined> = (
  state
) =>
  getShowHeightDecision(state) === 'set'
    ? getShowHeightState(state).record
    : undefined;

/**
 * The altitude of a drone that stands on the hall floor, by the show height
 * that is set: above it, drones from different pads show heights that compare.
 * When the drones themselves gave the show height, this is the show's 0.
 */
export const getFloorAmslOfShow: AppSelector<number | undefined> = (state) => {
  const record = isShowHeightUsed(state) ? getHeldShowHeight(state) : undefined;
  return record && record.amslReference - (record.stageHeight ?? 0);
};

/** The show height as the last readings give it; nothing sends this. */
export const getShowHeightDraft: AppSelector<ShowHeightEvaluation | undefined> =
  createSelector(
    getPlannedPads,
    getSurveyHeights,
    getPlannedShowHeights,
    (state: RootState) => getShowHeightState(state).readings,
    (state: RootState) => getShowHeightState(state).stageHeight,
    getHeldShowHeight,
    (pads, survey, { lowest }, readings, stageHeight, held) =>
      evaluateShowHeight({ pads, readings, survey, stageHeight, lowest, held })
  );

/** The drones the record found outside their margin, where they still stand. */
export const getOutsideDrones: AppSelector<DroneHeight[]> = createSelector(
  getPlannedPads,
  (state: RootState) => getShowHeightState(state).record,
  (pads, record) =>
    pads.flatMap(({ uavId, slot }) => {
      const drone = record?.drones[uavId];
      return drone?.outside && drone.slot === slot ? [drone] : [];
    })
);

export type ShowHeightProblem = {
  kind: 'tooHigh' | 'tooLow' | 'unchecked';
  uavIds: string[];
};

/** What is wrong with the drones on their pads while a height is set. */
export const getShowHeightProblems: AppSelector<ShowHeightProblem[]> =
  createSelector(
    (state: RootState) =>
      isShowHeightUsed(state) && getShowHeightDecision(state) === 'set',
    getOutsideDrones,
    getUncheckedPads,
    (isSet, outside, unchecked) => {
      const problems: Array<[ShowHeightProblem['kind'], PlannedPad[]]> = [
        ['tooHigh', outside.filter(standsTooHigh)],
        ['tooLow', outside.filter((drone) => !standsTooHigh(drone))],
        ['unchecked', unchecked],
      ];
      return isSet
        ? problems.flatMap(([kind, drones]) =>
            drones.length > 0
              ? [{ kind, uavIds: drones.map(({ uavId }) => uavId) }]
              : []
          )
        : [];
    }
  );

/**
 * What an upload sends of the show height: the record's values, or nothing
 * when the operator chose so or the server cannot take it. Throws while
 * nothing holds and right after a reconnection, so that no drone gets another
 * reference than the rest of the fleet.
 */
export const getShowHeightForUpload: AppSelector<
  { amslReference: number; padHeightOffset: number } | undefined
> = (state) => {
  if (
    isIndoorGdmShow(state) &&
    supportsShowHeightReference(state) === undefined
  ) {
    throw new Error('The server has not told yet what it supports');
  }
  if (!isShowHeightDecided(state)) {
    throw new Error('The show height is not set or no longer holds');
  }
  const { record } = getShowHeightState(state);
  return isShowHeightUsed(state) && record !== undefined
    ? {
        amslReference: record.amslReference,
        padHeightOffset: record.commonOffset,
      }
    : undefined;
};
