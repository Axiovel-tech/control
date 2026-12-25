/**
 * @file Selectors related to the map view.
 */

import { createSelector } from '@reduxjs/toolkit';
import { OriginType } from '~/features/map/types';
import type { RootState } from '~/store/reducers';
import { FlatEarthCoordinateSystem, type LonLat } from '~/utils/geography';

/**
 * Selector that returns a conversion object that can be used to transform
 * longitude-latitude pairs to/from flat Earth coordinates according to the
 * current parameters set in the state object.
 */
export const getFlatEarthCoordinateTransformer = createSelector(
  (state: RootState) => state.map.origin,
  (origin) =>
    origin.position
      ? new FlatEarthCoordinateSystem({
          origin: origin.position,
          type: origin.type,
        })
      : undefined
);

/**
 * Selector that returns the center position of the map view in lon-lat format.
 */
export const getMapViewCenterPosition = (state: RootState): LonLat =>
  state.map.view.position;

/**
 * Selector that returns the zoom level of the map view.
 */
export const getMapViewZoom = (state: RootState) => state.map.view.zoom;

/**
 * Selector that returns whether the current coordinate system is left-handed
 * or right-handed.
 */
export const isMapCoordinateSystemLeftHanded = (state: RootState): boolean =>
  state.map.origin.type === OriginType.NEU;

/**
 * Selector that returns whether the map coordinate system is specified.
 */
export const isMapCoordinateSystemSpecified = (state: RootState): boolean =>
  Array.isArray(state.map.origin.position);
