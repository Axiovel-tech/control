/**
 * @file Slice of the state object that holds the venue plan, the reference
 * points the operator measured or typed, and the last spot found by the
 * drones standing around a pillar.
 *
 * The located spot is not persisted (see `src/store/index.js`): after a
 * restart the drones may stand elsewhere.
 */

import { createSlice, nanoid, type PayloadAction } from '@reduxjs/toolkit';

import type { CellPoint, PlanPoint, VenuePlan } from './types';

/** Which reference pairs the plan is fitted from; never both at once. */
export type VenuePlanFitSource = 'anchors' | 'points';

export type VenuePlanReference = {
  id: string;
  /** The pillar the reference was taken at; its drawn centre is the plan point. */
  pillarId?: string;
  label?: string;
  plan: PlanPoint;
  cell: CellPoint;
  source: 'drones' | 'typed';
};

export type VenuePlanLocated = {
  centre: CellPoint;
  /** Largest distance from a drone to the centre, metres. */
  spread: number;
  droneIds: string[];
};

export type VenuePlanSliceState = {
  plan?: VenuePlan;
  fitFrom: VenuePlanFitSource;
  references: VenuePlanReference[];
  located?: VenuePlanLocated;
};

const initialState: VenuePlanSliceState = {
  fitFrom: 'anchors',
  references: [],
};

const { actions, reducer } = createSlice({
  name: 'venuePlan',
  initialState,
  reducers: {
    /**
     * Replaces the plan with an imported one; the reference points of the
     * previous plan go with it.
     */
    loadVenuePlan(state, { payload }: PayloadAction<VenuePlan>) {
      state.plan = payload;
      state.references = [];
      state.located = undefined;
    },

    /** Takes the plan away, with the reference points measured on it. */
    removeVenuePlan(state) {
      state.plan = undefined;
      state.references = [];
      state.located = undefined;
    },

    setVenuePlanFitSource(
      state,
      { payload }: PayloadAction<VenuePlanFitSource>
    ) {
      state.fitFrom = payload;
    },

    addVenuePlanReference: {
      reducer(state, { payload }: PayloadAction<VenuePlanReference>) {
        state.references.push(payload);
      },
      prepare: (reference: Omit<VenuePlanReference, 'id'>) => ({
        payload: { ...reference, id: nanoid() },
      }),
    },

    removeVenuePlanReference(state, { payload }: PayloadAction<string>) {
      state.references = state.references.filter(({ id }) => id !== payload);
    },

    setVenuePlanLocated(
      state,
      { payload }: PayloadAction<VenuePlanLocated | undefined>
    ) {
      state.located = payload;
    },
  },
});

export const {
  addVenuePlanReference,
  loadVenuePlan,
  removeVenuePlan,
  removeVenuePlanReference,
  setVenuePlanFitSource,
  setVenuePlanLocated,
} = actions;

export default reducer;
