import { updateFlatEarthCoordinateSystem } from '~/features/map/origin';
import { OriginType } from '~/features/map/types';
import { replaceMapping } from '~/features/mission/actions';
import { getMissionMapping } from '~/features/mission/selectors';
import {
  setOutdoorShowAltitudeReferenceToAverageAMSL,
  updateOutdoorShowSettings,
} from '~/features/show/actions';
import type { AppThunk } from '~/store/reducers';

import type { ShowPlacement } from './types';

/**
 * Action thunk that puts the show at the given place and assigns the drones to
 * the takeoff positions as planned there.
 */
export const adaptShowToVenue =
  ({ origin, orientation, pads }: ShowPlacement): AppThunk =>
  (dispatch, getState) => {
    dispatch(
      updateOutdoorShowSettings({ origin, orientation, setupMission: true })
    );
    dispatch(setOutdoorShowAltitudeReferenceToAverageAMSL());
    const uavIdBySlot = new Map(pads.map(({ slot, uavId }) => [slot, uavId]));
    dispatch(
      replaceMapping(
        getMissionMapping(getState()).map(
          (_uavId, slot) => uavIdBySlot.get(slot) ?? null
        )
      )
    );

    /* Keep the origin of the map coordinate system in sync with the show
     * coordinate system. The map does not follow the orientation of the show */
    dispatch(
      updateFlatEarthCoordinateSystem({
        position: origin,
        type: OriginType.NWU,
      })
    );
  };
