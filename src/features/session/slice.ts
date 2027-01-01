/**
 * @file Slice of the state object that handles the state of the user's session.
 * This slice is used to store ephemeral data that should not be persisted
 * between app restarts.
 */

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { setShowAuthorization } from '~/features/show/slice';
import type { ThreeDContent } from '~/features/three-d/content';
import { type Identifier } from '~/utils/collections';

export type SessionSliceState = {
  /** Whether UAV commands should be broadcast */
  broadcast: boolean;

  /**
   * Whether developer mode is enabled. Dev mode may show additional menu items
   * or other UI elements that are useful for development only,
   */
  developerMode: boolean;

  /**
   * ID of the feature that is (or was) closest to the mouse cursor on the map view
   */
  featureIdForTooltip?: Identifier;

  /** What the user chose to see in the 3D view, if anything */
  threeDContent?: ThreeDContent;

  /** Whether the dialog that imports and aligns the venue is open */
  isVenueSetupOpen: boolean;
};

const initialState: SessionSliceState = {
  broadcast: false,
  developerMode: false,
  featureIdForTooltip: undefined,
  threeDContent: undefined,
  isVenueSetupOpen: false,
};

const { actions, reducer } = createSlice({
  name: 'session',
  initialState,
  reducers: {
    setBroadcast(state, action: PayloadAction<boolean>) {
      state.broadcast = Boolean(action.payload);
    },

    setDeveloperMode(state, action: PayloadAction<boolean>) {
      state.developerMode = Boolean(action.payload);
    },

    setFeatureIdForTooltip(
      state,
      action: PayloadAction<Identifier | undefined>
    ) {
      state.featureIdForTooltip = action.payload;
    },

    setThreeDContent(state, action: PayloadAction<ThreeDContent>) {
      state.threeDContent = action.payload;
    },

    openVenueSetup(state) {
      state.isVenueSetupOpen = true;
    },

    closeVenueSetup(state) {
      state.isVenueSetupOpen = false;
    },
  },

  extraReducers(builder) {
    // Taking the authorization back can abort a show in flight. An earlier
    // choice of the preview must not hide the drones then
    builder.addCase(setShowAuthorization, (state, { payload }) => {
      if (payload) {
        state.threeDContent = 'drones';
      }
    });
  },
});

export const {
  closeVenueSetup,
  openVenueSetup,
  setBroadcast,
  setDeveloperMode,
  setFeatureIdForTooltip,
  setThreeDContent,
} = actions;

export default reducer;
