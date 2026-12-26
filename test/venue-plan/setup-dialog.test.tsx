import { describe, expect, it, jest } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';

import { setRtlsAnchors } from '~/features/rtls/slice';
import {
  rtlsSurveyPlaceMeasured,
  rtlsSurveyProfileLoaded,
} from '~/features/rtls/survey';
import { planToCell } from '~/features/venue-plan/registration';
import {
  getAnchorMatches,
  getSurveyKey,
} from '~/features/venue-plan/selectors';
import {
  applyAlignment,
  loadVenue,
  loadVenuePlan,
} from '~/features/venue-plan/slice';
import { VenueSetup } from '~/views/venue-plan/VenueSetupDialog';

import {
  BOX_A,
  BOX_A_REGISTRATION,
  boxAAnchors,
  boxALayout,
  createVenueTestStore,
  hallVenue,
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
  const layout = boxALayout();
  store.dispatch(loadVenue({ plan: squareHall(), venue: hallVenue() }));
  store.dispatch(
    rtlsSurveyProfileLoaded({
      ...layout,
      anchors: layout.anchors.map((anchor) =>
        anchor.slot % 4 === 3
          ? { ...anchor, plan: [anchor.plan[0], anchor.plan[1] + moved] }
          : anchor
      ),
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

  it('starts from the anchors of the layout, and applies nothing itself', () => {
    const store = createVenueTestStore();
    importHall(store);
    const html = render(store);

    expect(html).toContain('venue-anchors-matched');
    // the same pattern turned round fits as well: a person has to look
    expect(html).toContain('venuePlan.onSite');
    expect(canApply(html)).toBe(false);
    expect(rootStateOf(store).venuePlan.alignment).toBeUndefined();
  });

  it('asks a person to accept anchors that are a bit off', () => {
    const store = createVenueTestStore();
    importHall(store, { moved: 0.4 });
    const html = render(store);

    expect(html).toContain('venue-anchors-moved');
    expect(html).toContain('venue-tripod-3-gap');
    expect(html).toContain('venue-accept');
    expect(canApply(html)).toBe(false);
  });

  it('does not use anchors that are far off, but lets one correct them', () => {
    const store = createVenueTestStore();
    importHall(store, { moved: 2 });
    const html = render(store);

    expect(html).toContain('venue-anchors-moved');
    expect(html).toContain('venue-tripod-3-x');
    expect(canApply(html)).toBe(false);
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

  it('refuses a check point that is far off', () => {
    const openedWithCheck = (off: number) => {
      const store = createVenueTestStore();
      importHall(store);
      const { north, east } = planToCell(BOX_A_REGISTRATION, [10, 10]);
      const check = {
        plan: [10, 10] as [number, number],
        cell: { north: north + off, east },
        check: true,
      };
      store.dispatch(
        applyAlignment({
          survey: getSurveyKey(rootStateOf(store)),
          matches: [...getAnchorMatches(rootStateOf(store)), check],
        })
      );
      return render(store);
    };

    expect(openedWithCheck(0.1)).not.toContain('venuePlan.accept');
    expect(openedWithCheck(0.4)).toContain('venuePlan.accept');
    expect(openedWithCheck(1.5)).toContain('venue-check-failed');
    expect(openedWithCheck(1.5)).not.toContain('venue-accept');
  });

  it('leads back to the tripods after the anchors became unusable', () => {
    const store = createVenueTestStore();
    importHall(store);
    store.dispatch(
      applyAlignment({
        survey: getSurveyKey(rootStateOf(store)),
        matches: getAnchorMatches(rootStateOf(store)),
      })
    );
    expect(render(store)).not.toContain('venue-unapplied');

    const measure = (x: number) =>
      store.dispatch(
        rtlsSurveyPlaceMeasured({ slots: [1, 5], place: [x, BOX_A[1][1]] })
      );
    measure(BOX_A[1][0] - 0.1);
    expect(render(store)).toContain('venue-unapplied');
    measure(1.3);
    const back = buttonOf(render(store), 'venue-align-anchors');
    expect(back).toBeDefined();
    expect(back).not.toContain('disabled=""');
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
