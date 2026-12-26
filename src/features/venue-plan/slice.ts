import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import isEqual from 'lodash-es/isEqual';

import type { ReferencePair, Venue, VenuePlan } from './types';

export type VenueMatch = ReferencePair & {
  check: boolean;
  /** Height of the cell's zero over the floor of the hall, if this tells it. */
  floor?: number;
  /** The anchor that was matched, if it is one. */
  slot?: number;
};

/** An anchor and its place in the venue file. */
export type AnchorMatch = VenueMatch & { slot: number };

export type Alignment = {
  survey: string;
  matches: VenueMatch[];
};

export type VenuePlanSliceState = {
  plan?: VenuePlan;
  alignment?: Alignment;
  /** The 3D hall and the stages, when the plan came with them. */
  venue?: Venue;
  /** Stage chosen for each show, by the title of the show. */
  stages?: Record<string, string>;
};

const initialState: VenuePlanSliceState = {};

const { actions, reducer } = createSlice({
  name: 'venuePlan',
  initialState,
  reducers: {
    loadVenuePlan: (_, { payload }: PayloadAction<VenuePlan>) => ({
      plan: payload,
    }),
    loadVenue(
      { plan, alignment, venue, stages },
      { payload }: PayloadAction<{ plan: VenuePlan; venue: Venue }>
    ) {
      return {
        ...payload,
        // a new model of the same place leaves its place on the map alone
        ...(alignment &&
        isEqual(plan, payload.plan) &&
        isEqual(venue?.anchors, payload.venue.anchors)
          ? { alignment }
          : {}),
        ...(stages && venue?.id === payload.venue.id ? { stages } : {}),
      };
    },
    chooseStage(
      state,
      { payload }: PayloadAction<{ show: string; stage: string }>
    ) {
      state.stages = { ...state.stages, [payload.show]: payload.stage };
    },
    removeVenuePlan: () => initialState,
    applyAlignment(state, { payload }: PayloadAction<Alignment>) {
      if (state.plan) {
        state.alignment = payload;
      }
    },
    clearAlignment(state) {
      delete state.alignment;
    },
  },
});

export const {
  loadVenuePlan,
  loadVenue,
  chooseStage,
  removeVenuePlan,
  applyAlignment,
  clearAlignment,
} = actions;
export default reducer;
