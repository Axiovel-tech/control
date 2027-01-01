import { describe, expect, it } from '@jest/globals';

import { setRtlsAnchors } from '~/features/rtls/slice';
import {
  fitMatches,
  getAnchorCheck,
  getAnchorMatches,
  getCellFloor,
  getSurveyKey,
} from '~/features/venue-plan/selectors';
import { applyAlignment, loadVenue } from '~/features/venue-plan/slice';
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

const checkOf = (places?: VenueAnchors['places']) =>
  getAnchorCheck(rootStateOf(storeWith(places)));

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
    expect(checkOf()?.gap).toBeCloseTo(0, 6);

    expect(getCellFloor(rootStateOf(store))).toBeUndefined();
    store.dispatch(
      applyAlignment({ survey: getSurveyKey(rootStateOf(store)), matches })
    );
    expect(getCellFloor(rootStateOf(store))).toBeCloseTo(FLOOR, 6);
  });

  it('names the tripod that was moved, and by how much', () => {
    const moved: VenueAnchors['places'] = placesOfBoxA().map((place) => ({
      ...place,
      plan:
        place.slot % 4 === 3
          ? [place.plan[0], place.plan[1] + 0.3]
          : place.plan,
    }));
    const check = checkOf(moved);

    expect(check?.slots).toEqual([3, 7]);
    expect(check?.gap).toBeCloseTo(0.3, 3);
  });

  it('names none when two tripods were swapped', () => {
    const swapped: VenueAnchors['places'] = placesOfBoxA().map((place) => ({
      ...place,
      plan: BOX_A[[3, 1, 2, 0][place.slot % 4]],
    }));
    const check = checkOf(swapped);

    expect(check?.slots).toBeUndefined();
    expect(check?.gap).toBeGreaterThan(1);
  });

  it('names the tripod whose two anchors were swapped', () => {
    const swapped = placesOfBoxA();
    [swapped[0].height, swapped[4].height] = [
      swapped[4].height,
      swapped[0].height,
    ];
    const check = checkOf(swapped);

    expect(check?.slots).toEqual([0, 4]);
    expect(check?.gap).toBeGreaterThan(5);
  });

  it('does not judge two tripods, which cannot show a move', () => {
    const two = placesOfBoxA().filter(({ slot }) => slot % 4 < 2);
    expect(checkOf(two)).toBeUndefined();
    expect(
      checkOf(placesOfBoxA().filter(({ slot }) => slot < 3))
    ).toBeDefined();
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
