import { describe, expect, it } from '@jest/globals';

import type { RtlsSurveyProfile } from '~/features/rtls/survey-profile';
import {
  clearRtlsSurveyProfile,
  setMeasuredPlace,
} from '~/features/rtls/survey-profile-actions';
import { importLayoutFile } from '~/features/venue-plan/actions';
import {
  getVenueLayout,
  loadLayout,
} from '~/features/venue-plan/anchor-layout';
import {
  getAlignment,
  getAnchorMatches,
  getSurveyKey,
} from '~/features/venue-plan/selectors';
import { applyAlignment, loadVenue } from '~/features/venue-plan/slice';

import {
  boxALayout,
  createVenueTestStore,
  dispatchThunk,
  hallVenue,
  rootStateOf,
  squareHall,
  type VenueTestStore,
} from './venue-test-store';

const movedLayout = (): RtlsSurveyProfile => {
  const layout = boxALayout();
  return {
    ...layout,
    name: 'Moved',
    anchors: layout.anchors.map((anchor) => ({
      ...anchor,
      plan: [anchor.plan[0], anchor.plan[1] + 1],
    })),
  };
};

/** The hall aligned by the anchors of its layout. */
const alignedStore = (): VenueTestStore => {
  const store = createVenueTestStore();
  store.dispatch(loadVenue({ plan: squareHall(), venue: hallVenue() }));
  dispatchThunk(store, loadLayout(boxALayout()));
  const state = rootStateOf(store);
  store.dispatch(
    applyAlignment({
      survey: getSurveyKey(state),
      matches: getAnchorMatches(state),
    })
  );
  return store;
};

const isAligned = (store: VenueTestStore) =>
  getAlignment(rootStateOf(store)) !== undefined;

const fileOf = (layout: object) => {
  const text = JSON.stringify(layout);
  return {
    name: 'layout.json',
    text: async () => Promise.resolve(text),
  } as File;
};

describe('the anchor layout of the venue and the survey', () => {
  it('ends the alignment when it puts the anchors elsewhere', () => {
    const store = alignedStore();
    dispatchThunk(store, loadLayout({ ...boxALayout(), name: 'Renamed' }));
    expect(isAligned(store)).toBe(true);
    dispatchThunk(store, loadLayout({ ...movedLayout(), venue: 'other' }));
    expect(isAligned(store)).toBe(true);
    dispatchThunk(store, loadLayout(movedLayout()));
    expect(isAligned(store)).toBe(false);
  });

  it('keeps the alignment when the same layout comes back', () => {
    const store = alignedStore();
    dispatchThunk(store, clearRtlsSurveyProfile());
    expect(getVenueLayout(rootStateOf(store))).toBeUndefined();
    dispatchThunk(store, loadLayout(boxALayout()));
    expect(isAligned(store)).toBe(true);
  });

  it('comes from a file, and the same file again changes nothing', async () => {
    const store = alignedStore();
    dispatchThunk(store, setMeasuredPlace([0, 4], [1, 2]));
    const before = rootStateOf(store).rtlsSurvey;
    await dispatchThunk(store, importLayoutFile(fileOf(boxALayout())));
    expect(rootStateOf(store).rtlsSurvey).toBe(before);

    await dispatchThunk(store, importLayoutFile(fileOf(movedLayout())));
    expect(getVenueLayout(rootStateOf(store))?.profile.name).toBe('Moved');
    expect(getVenueLayout(rootStateOf(store))?.measured).toBeUndefined();
    await expect(
      dispatchThunk(store, importLayoutFile(fileOf({ format: 'other' })))
    ).rejects.toMatchObject({ reason: 'anchors', where: 'layout.json' });
    expect(getVenueLayout(rootStateOf(store))?.profile.name).toBe('Moved');
  });
});
