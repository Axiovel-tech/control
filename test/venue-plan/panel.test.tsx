import { expect, jest, test } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';

import { setRtlsAnchors } from '~/features/rtls/slice';
import { getSurveyKey } from '~/features/venue-plan/selectors';
import { loadVenuePlan, applyAlignment } from '~/features/venue-plan/slice';
import VenuePlanPanel from '~/views/venue-plan';

import {
  createVenueTestStore,
  rootStateOf,
  squareHall,
} from './venue-test-store';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

test('offers one alignment action, independently of show and survey profile state', () => {
  const store = createVenueTestStore();
  const render = () =>
    renderToStaticMarkup(
      <Provider store={store}>
        <VenuePlanPanel />
      </Provider>
    );
  expect(render()).toContain('venue-plan-import');
  expect(render()).not.toContain('venue-align');
  store.dispatch(loadVenuePlan(squareHall()));
  expect(render()).toContain('venue-plan-drawing');
  expect(render()).toContain('venue-align');
  expect(render()).not.toContain('venuePlan.locate');
  expect(render()).not.toContain('venue-align-anchors');
  store.dispatch(
    applyAlignment({
      survey: getSurveyKey(rootStateOf(store)),
      matches: [{ plan: [0, 0], cell: { north: 1, east: 2 }, check: false }],
    })
  );
  expect(render()).toContain('venuePlan.edit');
  store.dispatch(setRtlsAnchors([]));
  expect(render()).toContain('venuePlan.stale');
});
