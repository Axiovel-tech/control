import { describe, expect, it } from '@jest/globals';

import { setRtlsAnchors } from '~/features/rtls/slice';
import {
  fitMatches,
  getAnchorMatches,
  getCellFloor,
  getSurveyKey,
  worstAnchorGap,
} from '~/features/venue-plan/selectors';
import {
  applyAlignment,
  loadVenue,
  type VenueMatch,
} from '~/features/venue-plan/slice';
import type { VenueAnchors } from '~/features/venue-plan/types';

import {
  BOX_A,
  BOX_A_REGISTRATION,
  boxAAnchors,
  createVenueTestStore,
  rootStateOf,
  squareHall,
} from './venue-test-store';

/** The cell's zero is half a metre over the floor. */
const FLOOR = 0.5;

const placesOfBoxA = (): VenueAnchors['places'] =>
  boxAAnchors().map(({ index, ned }) => ({
    slot: index,
    plan: BOX_A[index % 4],
    height: FLOOR - ned.down,
  }));

const storeWith = (places = placesOfBoxA()) => {
  const store = createVenueTestStore();
  store.dispatch(
    loadVenue({
      plan: squareHall(),
      venue: {
        id: 'hall',
        name: 'Hall',
        revision: 'abc',
        hall: { model: 'hall.glb.gz', textures: ['full'], exposure: 1 },
        stages: [],
        anchors: { name: 'Box A', places },
      },
    })
  );
  return store;
};

const gapOf = (matches: VenueMatch[]) =>
  worstAnchorGap(fitMatches(squareHall(), matches)!.registration, matches);

describe('alignment with the anchors of the venue file', () => {
  it('finds the cell and its height from anchors that stand in their places', () => {
    const store = storeWith();
    const matches = getAnchorMatches(rootStateOf(store));
    const fit = fitMatches(squareHall(), matches)!;

    expect(matches).toHaveLength(8);
    expect(fit.registration.origin[0]).toBeCloseTo(
      BOX_A_REGISTRATION.origin[0],
      6
    );
    expect(fit.registration.north[1]).toBeCloseTo(
      BOX_A_REGISTRATION.north[1],
      6
    );
    expect(gapOf(matches)).toBeCloseTo(0, 6);

    expect(getCellFloor(rootStateOf(store))).toBeUndefined();
    store.dispatch(
      applyAlignment({ survey: getSurveyKey(rootStateOf(store)), matches })
    );
    expect(getCellFloor(rootStateOf(store))).toBeCloseTo(FLOOR, 6);
  });

  it('shows an anchor that was moved, and two on one tripod that were swapped', () => {
    const moved = placesOfBoxA();
    moved[3].plan = [moved[3].plan[0], moved[3].plan[1] + 1];
    expect(
      gapOf(getAnchorMatches(rootStateOf(storeWith(moved))))
    ).toBeGreaterThan(0.3);

    const swapped = placesOfBoxA();
    [swapped[0].height, swapped[4].height] = [
      swapped[4].height,
      swapped[0].height,
    ];
    expect(
      gapOf(getAnchorMatches(rootStateOf(storeWith(swapped))))
    ).toBeGreaterThan(5);
  });

  it('uses only anchors that are surveyed and whose slot is not used twice', () => {
    const store = storeWith();
    const [first, second, ...rest] = boxAAnchors();
    store.dispatch(
      setRtlsAnchors([first, { ...second, id: 'other', index: 0 }, ...rest])
    );

    expect(getAnchorMatches(rootStateOf(store))).toHaveLength(6);
  });
});
