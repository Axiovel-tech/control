import isNil from 'lodash-es/isNil';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { shallowEqual, useSelector } from 'react-redux';

import {
  getGPSBasedHomePositionsInMission,
  getGPSBasedLandingPositionsInMission,
} from '~/features/mission/selectors';
import { getRtlsAnchors } from '~/features/rtls/selectors';
import type { RtlsAnchor } from '~/features/rtls/types';
import { place } from '~/features/three-d/frame';
import type { World } from '~/features/three-d/world';
import {
  getSelectedUAVIdsForTrajectoryDisplay,
  getTrajectoryPointsInShowCoordinatesByUavId,
} from '~/features/uavs/selectors';
import { getStage } from '~/features/venue-plan/selectors';
import type { GPSPosition } from '~/model/geography';
import type { RootState } from '~/store/reducers';
import type { Coordinate3D } from '~/utils/math';

import type { OverlayContent, ShownAnchor } from './engine/overlays';

const onFloor = (
  { fromGPS }: World,
  positions: Array<GPSPosition | undefined | null>
): Coordinate3D[] =>
  fromGPS === undefined
    ? []
    : positions.flatMap((position) =>
        isNil(position) ? [] : [fromGPS({ ...position, ahl: 0 })]
      );

const anchorsOf = (
  { cell }: World,
  anchors: RtlsAnchor[],
  labelOf: (name: string, online: boolean) => string
): ShownAnchor[] =>
  anchors.flatMap(({ active, id, index, ned }) => {
    if (
      cell === undefined ||
      ned?.north === undefined ||
      ned.east === undefined
    ) {
      return [];
    }

    const online = active === true;
    return [
      {
        position: place(cell, [ned.north, ned.east, -(ned.down ?? 0)]),
        online,
        label: labelOf(index === undefined ? id : `A${index}`, online),
      },
    ];
  });

/** The marks and lines the user wants to see, in world coordinates. */
export const useOverlayContent = (world: World): OverlayContent => {
  const { t } = useTranslation();
  const {
    showAnchors,
    showAxes,
    showHomePositions,
    showLandingPositions,
    showLimits,
    showTrajectoriesOfSelection,
  } = useSelector((state: RootState) => state.settings.threeD);
  const stage = useSelector(getStage);
  const anchors = useSelector(getRtlsAnchors);
  const homes = useSelector(getGPSBasedHomePositionsInMission);
  const landings = useSelector(getGPSBasedLandingPositionsInMission);
  const trajectories = useSelector(
    (state: RootState) =>
      getSelectedUAVIdsForTrajectoryDisplay(state).map((id) =>
        getTrajectoryPointsInShowCoordinatesByUavId(state, id)
      ),
    shallowEqual
  );

  return useMemo(
    () => ({
      takeoff: showHomePositions ? onFloor(world, homes) : [],
      landing: showLandingPositions ? onFloor(world, landings) : [],
      paths: showTrajectoriesOfSelection
        ? trajectories
            .filter((points) => points !== undefined)
            .map((points) => points.map((point) => place(world.show, point)))
        : [],
      axes: showAxes,
      limits: showLimits && world.onPlan ? stage?.limits : undefined,
      anchors: showAnchors
        ? anchorsOf(world, anchors, (name, online) =>
            online ? name : t('threeDView.anchorOffline', { name })
          )
        : [],
    }),
    [
      t,
      world,
      stage,
      anchors,
      homes,
      landings,
      trajectories,
      showAnchors,
      showAxes,
      showHomePositions,
      showLandingPositions,
      showLimits,
      showTrajectoriesOfSelection,
    ]
  );
};
