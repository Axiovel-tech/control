/**
 * @file The show height the operator set: one frozen record that every
 * upload and retry of the fleet sends, never live readings. Nothing here is
 * kept across a page reload.
 */

import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import omit from 'lodash-es/omit';

import { notifyUAVsInMissionMappingChanged } from '~/features/mission/slice';
import { noPayload } from '~/utils/redux';

import type { DroneHeight } from './evaluate';
import type { PadReading } from './reading';

export type ShowHeightRecord = {
  /** Where the show's 0 is above the anchors' height 0 (`S`), metres. */
  showZero: number;
  /** The offset the fleet had in common (`c`), metres. */
  commonOffset: number;
  /** The show's 0 above mean sea level, metres. */
  amslReference: number;
  /** The survey the heights were read on; absent without one. */
  surveyId?: number;
  /** The altitude of the anchors' height 0, when it was known. */
  originAmsl?: number;
  /** The hall floor above mean sea level that each anchor gave, by slot. */
  floorsAmsl?: Record<number, number>;
  showHash: string;
  /** Absent when the drones themselves gave the height. */
  stageHeight?: number;
  setAt: number;
  /** What each drone read on its pad, by drone. */
  drones: Record<string, DroneHeight>;
};

/** What changed since a record was set. */
export type StaleReason = 'survey' | 'floor' | 'show' | 'stage' | 'startedOver';

export type ShowHeightSliceState = {
  dialogOpen: boolean;
  /**
   * Height of the stage above the hall floor that the operator entered,
   * metres; until then the drones give it.
   */
  stageHeight?: number;
  /** The heights read last, by drone. */
  readings: Record<string, PadReading>;
  /** When the average that runs now was started. */
  averagingSince?: number;
  record?: ShowHeightRecord;
  /** Set once the record no longer holds; only a new record clears it. */
  staleReason?: StaleReason;
  /** The hash of the show the operator chose to upload without a height. */
  withoutHeightFor?: string;
};

const initialState: ShowHeightSliceState = {
  dialogOpen: false,
  readings: {},
};

const { actions, reducer } = createSlice({
  name: 'showHeight',
  initialState,
  reducers: {
    openShowHeightDialog: noPayload<ShowHeightSliceState>((state) => {
      state.dialogOpen = true;
    }),

    closeShowHeightDialog: noPayload<ShowHeightSliceState>((state) => {
      state.dialogOpen = false;
    }),

    _stageHeightChanged(state, { payload }: PayloadAction<number | undefined>) {
      state.stageHeight = payload;
    },

    _averagingStarted(state, { payload }: PayloadAction<number>) {
      state.averagingSince = payload;
    },

    _averagingFinished(
      state,
      { payload }: PayloadAction<Record<string, PadReading>>
    ) {
      state.averagingSince = undefined;
      state.readings = payload;
    },

    /** A new record for the whole fleet. */
    showHeightSet(state, { payload }: PayloadAction<ShowHeightRecord>) {
      state.record = payload;
      state.staleReason = undefined;
      state.withoutHeightFor = undefined;
    },

    /**
     * New readings of drones, checked against the record. What the `changed`
     * ones hold of an earlier upload counts no more.
     */
    showHeightDronesChecked(
      state,
      {
        payload,
      }: PayloadAction<{
        drones: Record<string, DroneHeight>;
        changed: string[];
      }>
    ) {
      if (state.record !== undefined) {
        Object.assign(state.record.drones, payload.drones);
      }
    },

    /** The record no longer holds for any drone. */
    showHeightBecameStale(state, { payload }: PayloadAction<StaleReason>) {
      state.staleReason = payload;
    },

    /** The operator uploads this show with each drone's own home as 0. */
    showHeightDeclined(state, { payload }: PayloadAction<string>) {
      state.record = undefined;
      state.staleReason = undefined;
      state.withoutHeightFor = payload;
    },
  },

  extraReducers(builder) {
    // whoever changes slots is carried to another pad, and maybe back
    builder.addCase(
      notifyUAVsInMissionMappingChanged,
      ({ record }, { payload: uavIds }) => {
        if (record !== undefined) {
          record.drones =
            uavIds === undefined ? {} : omit(record.drones, uavIds);
        }
      }
    );
  },
});

export const {
  _averagingFinished,
  _averagingStarted,
  _stageHeightChanged,
  closeShowHeightDialog,
  openShowHeightDialog,
  showHeightBecameStale,
  showHeightDeclined,
  showHeightDronesChecked,
  showHeightSet,
} = actions;

export default reducer;
