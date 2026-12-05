import { describe, expect, jest, test } from '@jest/globals';

import type {
  RtlsSurveyProfile,
  RtlsSurveyProfileAnchor,
} from '~/features/rtls/survey-profile';

const mockProfile: {
  anchors?: RtlsSurveyProfileAnchor[];
  loaded?: Pick<RtlsSurveyProfile, 'name' | 'venue'>;
} = {};

jest.mock('~/features/rtls/survey-profile-selectors', () => ({
  __esModule: true,
  getPlannedSurveyAnchors: () => mockProfile.anchors,
  getLoadedSurveyProfile: () => mockProfile.loaded,
}));

import { setBeaconState } from '~/features/beacons/slice';
import { setRtlsAnchors } from '~/features/rtls/slice';
import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import { createEmptyVenuePlan } from '~/features/venue-plan/plan-file';
import {
  getVenuePlanAnchorPairs,
  getVenuePlanFit,
  getVenuePlanPairs,
  getVenuePlanProfileMismatch,
} from '~/features/venue-plan/selectors';
import {
  addVenuePlanReference,
  loadVenuePlan,
  setVenuePlanFitSource,
} from '~/features/venue-plan/slice';
import type { VenuePlan } from '~/features/venue-plan/types';
import type { GPSPosition } from '~/model/geography';
import type { Latitude, Longitude } from '~/utils/geography';

import {
  anchorId,
  BOX_A,
  boxAAnchors,
  CELL_ORIGIN,
  createVenueTestStore,
  LLOTJA_NORTH,
  rootStateOf,
} from './venue-test-store';

const NULL_ISLAND: GPSPosition = { lon: 0 as Longitude, lat: 0 as Latitude };

const planOf = (cellNorth = LLOTJA_NORTH): VenuePlan => ({
  ...createEmptyVenuePlan('La Llotja'),
  id: 'llotja-salo-contractacions',
  cellNorth,
  pillars: [{ id: 'P2', center: [21.513, 6.98], size: [1.4, 1.4] }],
});

const boxAProfile = (): RtlsSurveyProfileAnchor[] =>
  [...BOX_A, ...BOX_A].map((plan, slot) => ({
    slot,
    plan,
    height: slot < 4 ? 0.2 : 6,
    tier: slot < 4 ? 'floor' : 'top',
  }));

const setProfile = (anchors?: RtlsSurveyProfileAnchor[], venue?: string) => {
  mockProfile.anchors = anchors;
  mockProfile.loaded =
    venue === undefined ? undefined : { name: 'Box A', venue };
};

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

describe('venue plan fit', () => {
  test('matches planned anchors to surveyed ones by slot', () => {
    setProfile(boxAProfile().slice(0, 6), 'llotja-salo-contractacions');
    const anchors = boxAAnchors().filter(({ index }) => index !== 2);
    const store = createVenueTestStore({ anchors });
    const pairs = getVenuePlanAnchorPairs(rootStateOf(store))!;

    expect(pairs.map(({ label }) => label)).toEqual([
      'A0',
      'A1',
      'A3',
      'A4',
      'A5',
    ]);
    expect(pairs[1].plan).toEqual([13, 4]);
    expect(pairs[0].cell.north).toBeCloseTo(0, 9);
  });

  test('lays Box A over the plan from the surveyed anchors', () => {
    setProfile(boxAProfile(), 'llotja-salo-contractacions');
    const store = createVenueTestStore();
    store.dispatch(loadVenuePlan(planOf()));
    const state = getVenuePlanFit(rootStateOf(store));

    expect(state.fit?.registration.origin[0]).toBeCloseTo(29, 6);
    expect(state.fit?.registration.origin[1]).toBeCloseTo(5, 6);
    expect(state.fit?.rms).toBeCloseTo(0, 6);
    expect(state.fit && state.pairCount).toBe(8);
    // A1 is 1 m below A0 on paper over 16 m: north turns counter-clockwise
    expect(state.fit && state.turnDegrees).toBeCloseTo(
      (-Math.atan2(1, 16) * 180) / Math.PI,
      6
    );
    expect(getVenuePlanProfileMismatch(rootStateOf(store))).toBeUndefined();
  });

  test('never fits the two sets together, and says why there is no fit', () => {
    setProfile(undefined);
    const store = createVenueTestStore();
    store.dispatch(loadVenuePlan(planOf()));

    expect(getVenuePlanFit(rootStateOf(store)).reason).toBe('noProfile');

    setProfile(boxAProfile(), 'elsewhere');
    expect(
      getVenuePlanFit(rootStateOf(createVenueTestStore({ anchors: [] }))).reason
    ).toBe('noPlan');
    const unsurveyed = createVenueTestStore({ anchors: [] });
    unsurveyed.dispatch(loadVenuePlan(planOf()));
    expect(getVenuePlanFit(rootStateOf(unsurveyed)).reason).toBe('notSurveyed');

    store.dispatch(setVenuePlanFitSource('points'));
    expect(getVenuePlanFit(rootStateOf(store)).reason).toBe('noPoints');

    store.dispatch(
      addVenuePlanReference({
        pillarId: 'P2',
        plan: [0, 0],
        cell: { north: 7.5, east: 1.9 },
        source: 'drones',
      })
    );
    const state = getVenuePlanFit(rootStateOf(store));
    expect(state.fit && state.pairCount).toBe(1);
    expect(state.fit && state.worst.label).toBe('P2');
    // one pair: oriented by the declared north, placed on the drawn pillar
    expect(state.fit?.registration.north).toEqual([-1, 0]);
    expect(state.fit && state.turnDegrees).toBeCloseTo(0, 9);

    const pairs = getVenuePlanPairs(rootStateOf(store));
    expect(pairs).toHaveLength(9);
    expect(
      pairs.filter(({ inFit }) => inFit).map(({ label }) => label)
    ).toEqual(['P2']);
    expect(pairs.at(-1)?.plan).toEqual([21.513, 6.98]);
    expect(pairs.at(-1)?.residual).toBeCloseTo(0, 9);
    expect(pairs[0].residual).toBeGreaterThan(0);
  });

  test('warns when the profile was made for another venue', () => {
    setProfile(boxAProfile(), 'another-hall');
    const store = createVenueTestStore();
    store.dispatch(loadVenuePlan(planOf()));

    expect(getVenuePlanProfileMismatch(rootStateOf(store))).toEqual({
      profile: 'Box A',
      profileVenue: 'another-hall',
      plan: 'llotja-salo-contractacions',
    });
    expect(getVenuePlanFit(rootStateOf(store)).fit).toBeDefined();
  });
});
