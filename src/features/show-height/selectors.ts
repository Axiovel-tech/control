import { createSelector } from '@reduxjs/toolkit';
import isNil from 'lodash-es/isNil';

import { getMissionMapping } from '~/features/mission/selectors';
import { supportsShowHeightReference } from '~/features/servers/selectors';
import {
  getGdmShowInfo,
  getTrajectories,
  isShowOutdoor,
} from '~/features/show/selectors';
import type { AppSelector, RootState } from '~/store/reducers';
import { createDeepResultSelector } from '~/utils/selectors';

import {
  type DroneHeight,
  evaluateShowHeight,
  mayStillTakeOff,
  type PlannedPad,
  type ShowHeightEvaluation,
  standsTooHigh,
} from './evaluate';
import { type SurveyHeights, surveyHeights } from './floor';
import {
  getHeldShowHeight,
  getShowHeightDecision,
  getShowHeightState,
  isIndoorGdmShow,
  isShowHeightUsed,
} from './held';
import { plannedShowHeights } from './planned';

export {
  getHeldShowHeight,
  getShowHeightDecision,
  getShowHeightState,
  isShowHeightUsed,
  type ShowHeightDecision,
} from './held';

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

/** What the record says of the drones that still stand where it read them. */
const getCheckedDrones: AppSelector<DroneHeight[]> = createSelector(
  getPlannedPads,
  (state: RootState) => getShowHeightState(state).record,
  (pads, record) =>
    pads.flatMap(({ uavId, slot }) => {
      const drone = record?.drones[uavId];
      return drone?.slot === slot ? [drone] : [];
    })
);

export type ShowHeightProblem = {
  kind: 'tooHigh' | 'tooLow' | 'toCheck' | 'unchecked';
  uavIds: string[];
  /** Those of them that may take off all the same. */
  uncertainIds: string[];
};

/** What is wrong with the drones on their pads while a height is set. */
export const getShowHeightProblems: AppSelector<ShowHeightProblem[]> =
  createSelector(
    (state: RootState) =>
      isShowHeightUsed(state) && getShowHeightDecision(state) === 'set',
    getCheckedDrones,
    getUncheckedPads,
    (isSet, checked, unchecked) => {
      const outside = checked.filter((drone) => drone.outside);
      const uncertain = new Set(
        outside.filter(mayStillTakeOff).map(({ uavId }) => uavId)
      );
      const problems: Array<[ShowHeightProblem['kind'], PlannedPad[]]> = [
        ['tooHigh', outside.filter(standsTooHigh)],
        ['tooLow', outside.filter((drone) => !standsTooHigh(drone))],
        ['toCheck', checked.filter(({ toCheck }) => toCheck)],
        ['unchecked', unchecked],
      ];
      return isSet
        ? problems.flatMap(([kind, drones]) => {
            const uavIds = drones.map(({ uavId }) => uavId);
            const uncertainIds = uavIds.filter((id) => uncertain.has(id));
            return uavIds.length > 0 ? [{ kind, uavIds, uncertainIds }] : [];
          })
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
