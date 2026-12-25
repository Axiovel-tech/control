import { createSelector } from '@reduxjs/toolkit';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector, useStore } from 'react-redux';

import { getReverseMissionMapping } from '~/features/mission/selectors';
import {
  getRtlsDevicesInOrder,
  getRtlsStatsById,
} from '~/features/rtls/selectors';
import { getThreeDViewSettings } from '~/features/settings/selectors';
import {
  distanceToPlan,
  findLimitProblem,
  OFF_PLAN,
} from '~/features/three-d/flight-check';
import { place } from '~/features/three-d/frame';
import type { World } from '~/features/three-d/world';
import { getStage, isStageAssumed } from '~/features/venue-plan/selectors';
import type UAV from '~/model/uav';
import type { RootState } from '~/store/reducers';
import type { Coordinate3D } from '~/utils/math';

import type { ShownShow } from './engine/show-layer';

/** Height over the ground from which a drone counts as flying, metres. */
const FLYING = 0.3;

type Notes = { label: string; problem: boolean };

/** Number of anchors that each drone is positioned with, by drone. */
const getAnchorCounts = createSelector(
  getRtlsDevicesInOrder,
  getRtlsStatsById,
  (devices, stats) =>
    new Map(
      devices.flatMap(({ id, uav }) => {
        const { anchorsUsed, stale } = stats[id] ?? {};
        return uav === undefined || anchorsUsed === undefined || stale
          ? []
          : [[uav, anchorsUsed] as const];
      })
    )
);

/**
 * Returns what there is to say about a drone: what is wrong with where it is,
 * how old its position is, and more when the user picked it.
 *
 * @param planned - the show that the drones fly at the moment
 */
export const useDroneNotes = (
  { onPlan }: World,
  planned: ShownShow | undefined
) => {
  const { t } = useTranslation();
  const { showNames } = useSelector(getThreeDViewSettings);
  const stage = useSelector(getStage);
  const missionIndex = useSelector(getReverseMissionMapping);
  const isGuess = useSelector(isStageAssumed);
  const store = useStore<RootState>();

  return useCallback(
    (
      uav: UAV,
      position: Coordinate3D,
      { old, selected }: { old: boolean; selected: boolean }
    ): Notes => {
      const problems: string[] = [];
      const isFlying =
        uav.armed !== false && position[2] > (stage?.floor ?? 0) + FLYING;
      if (!old && isFlying && onPlan && stage !== undefined && !isGuess) {
        const broken = findLimitProblem(stage.limits, position);
        if (broken !== undefined) {
          problems.push(t(`threeDView.problem.${broken.kind}`, broken));
        }
      }

      const index = missionIndex[uav.id];
      if (!old && planned !== undefined && index < planned.show.size) {
        const { show, placement, getTime } = planned;
        const time = getTime();
        const distance =
          time >= 0 && time <= show.duration
            ? distanceToPlan(
                position,
                (at) => {
                  const point = show.getPositionAt(index, at);
                  return point && place(placement, point);
                },
                time
              )
            : undefined;
        if (distance !== undefined && distance > OFF_PLAN) {
          problems.push(
            t('threeDView.problem.offPlan', { distance: distance.toFixed(1) })
          );
        }
      }

      const notes = [...problems];
      if (old && uav.lastUpdated !== undefined) {
        const age = Math.round((Date.now() - uav.lastUpdated) / 1000);
        notes.push(t('threeDView.old', { age }));
      }

      if (selected) {
        const { percentage, voltage } = uav.battery;
        // read here, as the counts change far more often than anybody looks
        const anchors = getAnchorCounts(store.getState()).get(uav.id);
        notes.push(
          ...(percentage === undefined
            ? voltage === undefined
              ? []
              : [`${voltage.toFixed(1)} V`]
            : [`${Math.round(percentage)}%`]),
          ...(anchors === undefined
            ? []
            : [t('threeDView.anchorsUsed', { count: anchors })])
        );
      }

      return {
        label:
          notes.length > 0 || selected || showNames
            ? [uav.id, ...notes].join(' · ')
            : '',
        problem: problems.length > 0,
      };
    },
    [t, stage, isGuess, onPlan, planned, missionIndex, store, showNames]
  );
};
