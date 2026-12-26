import { describe, expect, it, jest } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';

import { setRtlsAnchors } from '~/features/rtls/slice';
import { getSurveyKey } from '~/features/venue-plan/selectors';
import {
  applyAlignment,
  loadVenue,
  loadVenuePlan,
} from '~/features/venue-plan/slice';
import { VenueSetup } from '~/views/venue-plan/VenueSetupDialog';

import {
  BOX_A,
  boxAAnchors,
  createVenueTestStore,
  rootStateOf,
  squareHall,
  type VenueTestStore,
} from './venue-test-store';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const render = (store: VenueTestStore) =>
  renderToStaticMarkup(
    <Provider store={store}>
      <VenueSetup onClose={jest.fn()} />
    </Provider>
  );

const buttonOf = (html: string, id: string) =>
  new RegExp(`<button[^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0];

const canApply = (html: string) => {
  const button = buttonOf(html, 'venue-apply');
  expect(button).toBeDefined();
  return !button?.includes('disabled=""');
};

const importHall = (store: VenueTestStore, { moved = 0 } = {}) => {
  store.dispatch(
    loadVenue({
      plan: squareHall(),
      venue: {
        id: 'hall',
        name: 'Hall',
        revision: 'abc',
        hall: { model: 'hall.glb.gz', textures: ['full'], exposure: 1 },
        stages: [],
        anchors: {
          name: 'Box A',
          places: boxAAnchors().map(({ index, ned }) => ({
            slot: index,
            plan: [BOX_A[index % 4][0], BOX_A[index % 4][1]],
            height: (index === 7 ? moved : 0) - ned.down,
          })),
        },
      },
    })
  );
};

describe('venue setup', () => {
  it('asks for a venue first', () => {
    const html = render(createVenueTestStore());

    expect(html).toContain('venue-plan-import-input');
    expect(html).not.toContain('venue-apply');
  });

  it('leaves the matches of a plan alone to a person', () => {
    const store = createVenueTestStore();
    store.dispatch(loadVenuePlan(squareHall()));
    const html = render(store);

    expect(html).toContain('venue-plan-drawing');
    expect(html).toContain('venue-map-drawing');
    expect(html).not.toContain('venue-align-anchors');
    expect(canApply(html)).toBe(false);
  });

  it('starts from the anchors of the venue file, and applies nothing itself', () => {
    const store = createVenueTestStore();
    importHall(store);
    const html = render(store);

    expect(html).toContain('venue-anchors-matched');
    expect(canApply(html)).toBe(true);
    expect(rootStateOf(store).venuePlan.alignment).toBeUndefined();
  });

  it('warns of an anchor that was moved, and matches nothing itself', () => {
    const store = createVenueTestStore();
    importHall(store, { moved: 1 });

    const html = render(store);
    expect(html).toContain('venue-anchors-moved');
    expect(canApply(html)).toBe(false);
    expect(buttonOf(html, 'venue-align-anchors')).toContain('disabled=""');
  });

  it('does not match with anchors on two spots only', () => {
    const store = createVenueTestStore();
    importHall(store);
    store.dispatch(
      setRtlsAnchors(boxAAnchors().filter(({ index }) => index % 4 < 2))
    );
    const html = render(store);

    expect(html).toContain('venue-anchors-few');
    expect(canApply(html)).toBe(false);
  });

  it('keeps what a person applied, until the survey changes', () => {
    const store = createVenueTestStore();
    importHall(store);
    store.dispatch(
      applyAlignment({
        survey: getSurveyKey(rootStateOf(store)),
        matches: [{ plan: [0, 0], cell: { north: 1, east: 2 }, check: false }],
      })
    );
    expect(render(store)).toContain('venuePlan.assume');
    expect(render(store)).not.toContain('venue-anchors-matched');

    store.dispatch(setRtlsAnchors(boxAAnchors().slice(1)));
    expect(render(store)).toContain('venuePlan.stale');
    expect(render(store)).toContain('venue-anchors-matched');
  });
});
