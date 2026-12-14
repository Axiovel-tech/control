import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { ReferencePair, VenuePlan } from './types';

export type VenueMatch = ReferencePair & { check: boolean };

export type Alignment = {
  survey: string;
  matches: VenueMatch[];
};

export type VenuePlanSliceState = {
  plan?: VenuePlan;
  alignment?: Alignment;
};

const initialState: VenuePlanSliceState = {};

const { actions, reducer } = createSlice({
  name: 'venuePlan',
  initialState,
  reducers: {
    loadVenuePlan: (_, { payload }: PayloadAction<VenuePlan>) => ({
      plan: payload,
    }),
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
  removeVenuePlan,
  applyAlignment,
  clearAlignment,
} = actions;
export default reducer;
