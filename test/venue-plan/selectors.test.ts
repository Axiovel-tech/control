import { describe, expect, test } from '@jest/globals';
import { setBeaconState } from '~/features/beacons/slice';
import { setRtlsAnchors } from '~/features/rtls/slice';
import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import {
  fitMatches,
  getNeedsReview,
  getSurveyKey,
  getVenuePlanFit,
  getVenuePlanReferenceCells,
} from '~/features/venue-plan/selectors';
import { applyAlignment, loadVenuePlan } from '~/features/venue-plan/slice';
import { residualOf } from '~/features/venue-plan/registration';
import type { GPSPosition } from '~/model/geography';
import type { Latitude, Longitude } from '~/utils/geography';

import {
  anchorId,
  boxAAnchors,
  CELL_ORIGIN,
  createVenueTestStore,
  rootStateOf,
  squareHall,
} from './venue-test-store';

const NULL_ISLAND: GPSPosition = { lon: 0 as Longitude, lat: 0 as Latitude };

describe('cell frame on the map', () => {
  test('puts the cell origin where the server does, and every anchor on its beacon', () => {
    const store = createVenueTestStore();
    const state = rootStateOf(store);
    const frame = getCellFrameOnMap(state)!;
    const [lon, lat] = frame.toLonLat([0, 0]);

    expect(lon).toBeCloseTo(CELL_ORIGIN[0], 9);
    expect(lat).toBeCloseTo(CELL_ORIGIN[1], 9);
    for (const { id, ned } of boxAAnchors()) {
      const position = state.beacons.byId[id].position!;
      const [north, east] = frame.fromLonLat([position.lon, position.lat]);

      expect(Math.hypot(north - ned.north, east - ned.east)).toBeLessThan(
        0.001
      );
    }
  });

  test('stays the same object while the anchors are only reported again', () => {
    const store = createVenueTestStore();
    const before = getCellFrameOnMap(rootStateOf(store));
    store.dispatch(setRtlsAnchors(boxAAnchors()));

    expect(getCellFrameOnMap(rootStateOf(store))).toBe(before);
  });

  test('starts from the lowest slot that has both halves', () => {
    const anchors = boxAAnchors().reverse();
    const store = createVenueTestStore({ anchors });

    expect(getCellFrameOnMap(rootStateOf(store))).toBeDefined();
  });

  test('skips an anchor whose beacon has no valid position', () => {
    const store = createVenueTestStore();
    store.dispatch(
      setBeaconState({
        id: anchorId(0),
        active: true,
        position: null as unknown as GPSPosition,
      })
    );
    store.dispatch(
      setBeaconState({
        id: anchorId(1),
        active: true,
        position: NULL_ISLAND,
      })
    );
    const [lon, lat] = getCellFrameOnMap(rootStateOf(store))!.toLonLat([0, 0]);

    expect(lon).toBeCloseTo(CELL_ORIGIN[0], 9);
    expect(lat).toBeCloseTo(CELL_ORIGIN[1], 9);
  });

  test('is unknown while no surveyed anchor is on the map', () => {
    expect(
      getCellFrameOnMap(rootStateOf(createVenueTestStore({ beacons: false })))
    ).toBeUndefined();

    const store = createVenueTestStore();
    store.dispatch(
      setRtlsAnchors(
        boxAAnchors().map((anchor) => ({ ...anchor, ned: { down: 0 } }))
      )
    );
    expect(getCellFrameOnMap(rootStateOf(store))).toBeUndefined();
  });
});

const matches = [
  {
    plan: [0, 0] as [number, number],
    cell: { north: 1, east: 2 },
    check: false,
  },
  {
    plan: [0, 10] as [number, number],
    cell: { north: 11, east: 2 },
    check: false,
  },
];
describe('explicit venue alignment', () => {
  test('surveyed anchors alone never position a drawing', () => {
    const store = createVenueTestStore();
    store.dispatch(loadVenuePlan(squareHall()));
    expect(getVenuePlanFit(rootStateOf(store))).toBeUndefined();
  });
  test('an independent check exposes a gap without moving the plan', () => {
    const store = createVenueTestStore();
    const check = {
      plan: [2, 2] as [number, number],
      cell: { north: 3, east: 4.08 },
      check: true,
    };
    store.dispatch(loadVenuePlan(squareHall()));
    store.dispatch(
      applyAlignment({
        survey: getSurveyKey(rootStateOf(store)),
        matches: [...matches, check],
      })
    );
    const state = rootStateOf(store);
    const fit = getVenuePlanFit(state);
    expect(fit).toEqual(fitMatches(squareHall(), matches));
    expect(fit && residualOf(fit.registration, check)).toBeCloseTo(0.08);
    expect(getVenuePlanReferenceCells(state)).toEqual(
      matches.map((m) => m.cell)
    );
  });
  test('a reordered survey stays aligned, a changed ID or position hides the overlay until reviewed', () => {
    const store = createVenueTestStore();
    store.dispatch(loadVenuePlan(squareHall()));
    store.dispatch(
      applyAlignment({ survey: getSurveyKey(rootStateOf(store)), matches })
    );
    store.dispatch(setRtlsAnchors(boxAAnchors().reverse()));
    expect(getNeedsReview(rootStateOf(store))).toBe(false);
    for (const anchors of [
      [],
      boxAAnchors().map((a) => ({ ...a, surveyId: 9 })),
      boxAAnchors().map((a) => ({
        ...a,
        ned: { ...a.ned, east: a.ned.east + 0.1 },
      })),
    ]) {
      store.dispatch(setRtlsAnchors(anchors));
      expect(getNeedsReview(rootStateOf(store))).toBe(true);
      expect(getVenuePlanFit(rootStateOf(store))).toBeUndefined();
    }
    store.dispatch(setRtlsAnchors(boxAAnchors()));
    expect(getVenuePlanFit(rootStateOf(store))).toBeDefined();
  });
  test('one match can establish position, coincident matches cannot establish an angle', () => {
    expect(fitMatches(squareHall(), [matches[0]])?.registration.origin).toEqual(
      [-2, -1]
    );
    expect(fitMatches(squareHall(), [matches[0], matches[0]])).toBeUndefined();
    expect(
      fitMatches(
        squareHall(),
        matches.map((m) => ({ ...m, check: true }))
      )
    ).toBeUndefined();
  });
});
