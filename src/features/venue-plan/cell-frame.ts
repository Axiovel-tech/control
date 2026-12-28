/**
 * @file Where the anchor cell lies on the map.
 *
 * The server places every surveyed anchor on the map from the cell origin,
 * north along cell x and east along cell y, and publishes it as a beacon
 * with the anchor's id. One anchor with both halves is enough to find the
 * cell origin again.
 */

import { createSelector, lruMemoize } from '@reduxjs/toolkit';
import isEqual from 'lodash-es/isEqual';

import { isGPSPositionValid } from '~/model/geography';
import type { RootState } from '~/store/reducers';
import { FlatEarthCoordinateSystem } from '~/utils/geography';

/**
 * The cell frame on the map: `toLonLat([north, east])` and
 * `fromLonLat(lonLat)` give `[north, east]`. Undefined while no anchor is
 * both surveyed and on the map.
 */
export const getCellFrameOnMap = createSelector(
  (state: RootState) => state.rtls.anchors,
  (state: RootState) => state.beacons.byId,
  (anchors, beacons): FlatEarthCoordinateSystem | undefined => {
    const placed = anchors
      .flatMap(({ id, index, ned }) => {
        const position = beacons[id]?.position;
        return ned?.north === undefined ||
          ned.east === undefined ||
          !isGPSPositionValid(position)
          ? []
          : [
              {
                index: index ?? Infinity,
                north: ned.north,
                east: ned.east,
                position,
              },
            ];
      })
      .sort((a, b) => a.index - b.index);
    const [first] = placed;
    if (first === undefined) {
      return undefined;
    }

    const { north, east, position } = first;
    const aroundAnchor = new FlatEarthCoordinateSystem({
      origin: [position.lon, position.lat],
      type: 'neu',
      orientation: 0,
    });
    return new FlatEarthCoordinateSystem({
      origin: aroundAnchor.toLonLat([-north, -east]),
      type: 'neu',
      orientation: 0,
    });
  },
  {
    // the anchors are reported again and again without having moved
    memoize: lruMemoize,
    memoizeOptions: { resultEqualityCheck: isEqual },
  }
);
