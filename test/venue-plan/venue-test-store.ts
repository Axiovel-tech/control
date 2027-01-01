/**
 * @file A small store for the venue plan tests: the venue plan, the RTLS
 * anchors and the beacons the server makes of them, with Box A of La Llotja
 * surveyed (origin on A0, north through A1, the tops right above).
 */

import { configureStore } from '@reduxjs/toolkit';

import beaconsReducer, { setBeaconState } from '~/features/beacons/slice';
import rtlsReducer, { setRtlsAnchors } from '~/features/rtls/slice';
import uavsReducer from '~/features/uavs/slice';
import { planToCell } from '~/features/venue-plan/registration';
import venuePlanReducer from '~/features/venue-plan/slice';
import type {
  PlanPoint,
  Registration,
  VenuePlan,
} from '~/features/venue-plan/types';
import type { AppDispatch, AppThunk, RootState } from '~/store/reducers';
import {
  FlatEarthCoordinateSystem,
  type Latitude,
  type Longitude,
} from '~/utils/geography';

/** A 20 m square hall with cell north up the page. */
export const squareHall = (name = 'Hall'): VenuePlan => ({
  format: 'axio-venue-plan',
  version: 1,
  id: 'hall',
  name,
  cellNorth: [0, 1],
  walls: [
    [0, 0],
    [20, 0],
    [20, 20],
    [0, 20],
  ],
  openings: [],
  pillars: [],
  lines: [],
});

/** La Llotja: cell north runs against plan x. */
export const LLOTJA_NORTH: PlanPoint = [-1, 0];

export const BOX_A: PlanPoint[] = [
  [29, 5],
  [13, 4],
  [29, 16.12],
  [13, 17.12],
];

const length = Math.hypot(16, 1);

/** Where the survey of Box A put the cell on the plan. */
export const BOX_A_REGISTRATION: Registration = {
  origin: BOX_A[0],
  north: [-16 / length, -1 / length],
};

/** Where the cell origin lies on the map. */
export const CELL_ORIGIN: [Longitude, Latitude] = [
  2.1803 as Longitude,
  41.3825 as Latitude,
];

export const cellOnMap = new FlatEarthCoordinateSystem({
  origin: CELL_ORIGIN,
  type: 'neu',
  orientation: 0,
});

export const anchorId = (slot: number) => `rtls::cell::anchor_${slot}`;

/** The eight anchors of Box A: A0..A3 on the floor, A4..A7 above them. */
export const boxAAnchors = () =>
  [...BOX_A, ...BOX_A].map((plan, slot) => {
    const { north, east } = planToCell(BOX_A_REGISTRATION, plan);
    return {
      id: anchorId(slot),
      cell: 'cell',
      index: slot,
      ned: { north, east, down: slot < 4 ? -0.2 : -6 },
    };
  });

export const createVenueTestStore = ({
  anchors = boxAAnchors(),
  beacons = true,
}: { anchors?: ReturnType<typeof boxAAnchors>; beacons?: boolean } = {}) => {
  const store = configureStore({
    reducer: {
      beacons: beaconsReducer,
      rtls: rtlsReducer,
      uavs: uavsReducer,
      venuePlan: venuePlanReducer,
    },
  });
  store.dispatch(setRtlsAnchors(anchors));
  if (beacons) {
    for (const { id, ned } of anchors) {
      const [lon, lat] = cellOnMap.toLonLat([ned.north, ned.east]);
      store.dispatch(
        setBeaconState({ id, active: true, position: { lon, lat } })
      );
    }
  }

  return store;
};

export type VenueTestStore = ReturnType<typeof createVenueTestStore>;

/**
 * The test store's state as the app's: it carries only the slices the venue
 * plan reads, and the real state has them all.
 */
export const rootStateOf = (store: VenueTestStore): RootState =>
  store.getState() as RootState;

export const dispatchThunk = <R>(store: VenueTestStore, thunk: AppThunk<R>) =>
  thunk(store.dispatch as AppDispatch, () => rootStateOf(store), undefined);
