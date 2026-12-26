/**
 * @file Reducer function for handling the center and zoom level of the map.
 * The map itself is never rotated: north is always up.
 *
 * Due to how OpenLayers works, we cannot make the Redux store the single source
 * of truth for the center and zoom level of the map. When the map view is
 * visible, the view manages its own center and zoom level, and dispatches
 * actions to update the stored center and zoom level in the store whenever the
 * user finished moving the map. When the map view is not visible, the Redux
 * store is the source of the truth. When the map view is mounted for the first
 * time, it is initialized from the state of the store.
 */

import config from 'config';

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { type LonLat } from '~/utils/geography';

import { type View } from './types';

type MapViewSliceState = View;

const initialState: MapViewSliceState = config.map.view;

const { actions, reducer } = createSlice({
  name: 'map/view',
  initialState,
  reducers: {
    updateMapViewSettings(
      state,
      action: PayloadAction<{
        position: LonLat;
        zoom: number;
      }>
    ) {
      const { position, zoom } = action.payload;
      state.position = position;
      state.zoom = Math.max(Math.min(zoom, 20), 0);
    },
  },
});

export const { updateMapViewSettings } = actions;

export default reducer;
