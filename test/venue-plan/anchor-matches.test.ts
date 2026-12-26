import { describe, expect, it } from '@jest/globals';

import { setRtlsAnchors } from '~/features/rtls/slice';
import {
  rtlsSurveyPlaceMeasured,
  rtlsSurveyProfileLoaded,
} from '~/features/rtls/survey';
import type { RtlsSurveyProfileAnchor } from '~/features/rtls/survey-profile';
import {
  fitMatches,
  getAnchorCheck,
  getAnchorMatches,
  getCellFloor,
  getSurveyKey,
  getTripods,
} from '~/features/venue-plan/selectors';
import { applyAlignment, loadVenue } from '~/features/venue-plan/slice';

import {
  BOX_A,
  BOX_A_REGISTRATION,
  boxAAnchors,
  boxALayout,
  createVenueTestStore,
  FLOOR,
  hallVenue,
  rootStateOf,
  squareHall,
} from './venue-test-store';

type Move = (anchor: RtlsSurveyProfileAnchor) => RtlsSurveyProfileAnchor;

const storeWith = (move: Move = (anchor) => anchor, venue = 'hall') => {
  const store = createVenueTestStore();
  const layout = boxALayout();
  store.dispatch(loadVenue({ plan: squareHall(), venue: hallVenue() }));
  store.dispatch(
    rtlsSurveyProfileLoaded({
      ...layout,
      venue,
      anchors: layout.anchors.map(move),
    })
  );
  return store;
};

const checkOf = (move?: Move) => getAnchorCheck(rootStateOf(storeWith(move)));

/** A3 and A7 a bit up the page. */
const movedBy =
  (metres: number): Move =>
  (anchor) =>
    anchor.slot % 4 === 3
      ? { ...anchor, plan: [anchor.plan[0], anchor.plan[1] + metres] }
      : anchor;

describe('alignment with the anchor layout', () => {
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
    const check = checkOf(movedBy(0.3));

    expect(check?.slots).toEqual([3, 7]);
    expect(check?.gap).toBeCloseTo(0.3, 3);
    expect(check?.spots.map(({ gap }) => Math.round(gap * 100))).toEqual([
      0, 0, 0, 30,
    ]);
  });

  it('takes the measured place of a tripod for the planned one', () => {
    const store = storeWith(movedBy(0.3));
    const place: [number, number] = [BOX_A[3][0], BOX_A[3][1]];
    store.dispatch(rtlsSurveyPlaceMeasured({ slots: [3, 7], place }));

    expect(getAnchorCheck(rootStateOf(store))?.gap).toBeCloseTo(0, 6);
    expect(getTripods(rootStateOf(store))[3]).toMatchObject({
      slots: [3, 7],
      plan: [BOX_A[3][0], BOX_A[3][1] + 0.3],
      measured: place,
    });

    store.dispatch(rtlsSurveyPlaceMeasured({ slots: [3, 7] }));
    expect(getAnchorCheck(rootStateOf(store))?.gap).toBeCloseTo(0.3, 3);
  });

  it('goes by the measured tripods once there are two', () => {
    const store = storeWith((anchor) => ({
      ...anchor,
      plan: [
        anchor.plan[0] + (anchor.slot % 4 < 2 ? 0.2 : -0.2),
        anchor.plan[1],
      ],
    }));
    for (const slot of [0, 1]) {
      const place: [number, number] = [BOX_A[slot][0], BOX_A[slot][1]];
      store.dispatch(
        rtlsSurveyPlaceMeasured({ slots: [slot, slot + 4], place })
      );
    }
    const state = rootStateOf(store);

    expect(getTripods(state).map(({ gap }) => gap?.toFixed(2))).toEqual([
      '0.00',
      '0.00',
      '0.20',
      '0.20',
    ]);
    expect(
      fitMatches(squareHall(), getAnchorMatches(state))?.registration.origin[0]
    ).toBeCloseTo(BOX_A_REGISTRATION.origin[0], 6);
  });

  it('shows a mistyped place among the measured ones', () => {
    const gapsWith = (measured: number[], wrong: number, by: number) => {
      const store = storeWith();
      for (const slot of measured) {
        const [x, y] = BOX_A[slot];
        store.dispatch(
          rtlsSurveyPlaceMeasured({
            slots: [slot, slot + 4],
            place: [x + (slot === wrong ? by : 0), y],
          })
        );
      }
      return getAnchorCheck(rootStateOf(store))!;
    };

    expect(gapsWith([0, 1], 1, -0.6).gap).toBeGreaterThan(0.55);
    expect(gapsWith([0, 1, 2], 1, -0.6).gap).toBeGreaterThan(0.55);
    expect(gapsWith([0, 1, 2, 3], 1, -0.6).slots).toEqual([1, 5]);
  });

  it('is not misled by a measured tripod that is not surveyed', () => {
    const store = storeWith();
    for (const slot of [0, 3]) {
      const [x, y] = BOX_A[slot];
      store.dispatch(
        rtlsSurveyPlaceMeasured({ slots: [slot, slot + 4], place: [x, y] })
      );
    }
    store.dispatch(
      setRtlsAnchors(boxAAnchors().filter(({ index }) => index % 4 < 3))
    );

    expect(getAnchorCheck(rootStateOf(store))?.gap).toBeCloseTo(0, 6);
  });

  it('names none when two tripods were swapped', () => {
    const check = checkOf((anchor) => {
      const [x, y] = BOX_A[[3, 1, 2, 0][anchor.slot % 4]];
      return { ...anchor, plan: [x, y] };
    });

    expect(check?.slots).toBeUndefined();
    expect(check?.gap).toBeGreaterThan(1);
  });

  it('tells heights apart from places', () => {
    const check = checkOf((anchor) =>
      anchor.slot === 7 ? { ...anchor, height: anchor.height + 0.4 } : anchor
    );

    expect(check?.gap).toBeCloseTo(0, 6);
    expect(check?.heightGap).toBeCloseTo(0.4, 6);
  });

  it('does not judge two tripods, which cannot show a move', () => {
    const checkOnly = (keep: (slot: number) => boolean) => {
      const store = storeWith();
      store.dispatch(
        setRtlsAnchors(boxAAnchors().filter(({ index }) => keep(index)))
      );
      return getAnchorCheck(rootStateOf(store));
    };

    expect(checkOnly((slot) => slot % 4 < 2)).toBeUndefined();
    expect(checkOnly((slot) => slot < 3)).toBeDefined();
  });

  it('leaves out a layout that is not of this venue', () => {
    expect(
      getAnchorMatches(rootStateOf(storeWith(undefined, 'elsewhere')))
    ).toEqual([]);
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
