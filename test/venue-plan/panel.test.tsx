import { describe, expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';

import type { RtlsSurveyProfileAnchor } from '~/features/rtls/survey-profile';

// Thin mocks for the heavy import chains: the show, the UAV registry and
// the survey profile the panel reads.
jest.mock('~/features/show/selectors', () => ({
  __esModule: true,
  getOutdoorShowOrientation: () => 90,
}));
jest.mock('~/features/show/actions', () => ({
  __esModule: true,
  updateOutdoorShowSettings: jest.fn(),
}));
const mockSelected = ['1', '2', '3'];
jest.mock('~/features/uavs/selectors', () => ({
  __esModule: true,
  getSelectedUAVIds: () => mockSelected,
  getCurrentGPSPositionByUavId: () => undefined,
}));
const mockProfile: { anchors?: RtlsSurveyProfileAnchor[] } = {};
jest.mock('~/features/rtls/survey-profile-selectors', () => ({
  __esModule: true,
  getPlannedSurveyAnchors: () => mockProfile.anchors,
  getLoadedSurveyProfile: () =>
    mockProfile.anchors === undefined
      ? undefined
      : { name: 'Box A', venue: 'another-hall' },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>): string =>
      values === undefined
        ? key
        : `${key}(${Object.entries(values)
            .map(([name, value]) => `${name}=${String(value)}`)
            .join(',')})`,
  }),
}));

import { parseVenuePlan } from '~/features/venue-plan/plan-file';
import {
  loadVenuePlan,
  setVenuePlanLocated,
} from '~/features/venue-plan/slice';
import VenuePlanPanel from '~/views/venue-plan';

import { BOX_A, createVenueTestStore } from './venue-test-store';

const LLOTJA = parseVenuePlan(
  readFileSync(
    path.join(__dirname, 'fixtures/llotja-salo-contractacions.venue-plan.json'),
    'utf8'
  )
);

const render = (store: ReturnType<typeof createVenueTestStore>) =>
  renderToStaticMarkup(
    <Provider store={store}>
      <VenuePlanPanel />
    </Provider>
  );

describe('venue plan panel', () => {
  test('offers Import until there is a plan, and no way to edit it', () => {
    mockProfile.anchors = undefined;
    const html = render(createVenueTestStore());

    expect(html).toContain('data-testid="venue-plan-import"');
    expect(html).not.toContain('data-testid="venue-plan-new"');
    expect(html).not.toContain('data-testid="venue-plan-export"');
    expect(html).not.toContain('data-testid="venue-plan-drawing"');
  });

  test('draws La Llotja laid over Box A, with the pairs and the located spot', () => {
    mockProfile.anchors = [...BOX_A, ...BOX_A].map((plan, slot) => ({
      slot,
      plan,
      height: slot < 4 ? 0.2 : 6,
      tier: slot < 4 ? 'floor' : 'top',
    }));
    const store = createVenueTestStore();
    store.dispatch(loadVenuePlan(LLOTJA));
    store.dispatch(
      setVenuePlanLocated({
        centre: { north: 7.5, east: 1.9 },
        spread: 0.3,
        droneIds: ['1', '2', '3'],
      })
    );
    const html = render(store);

    expect(html).toContain('data-testid="venue-plan-drawing"');
    expect(html).toContain('data-testid="venue-plan-import"');
    expect(html).not.toContain('data-testid="venue-plan-edit-toggle"');
    // the panel scrolls: the drawing keeps its height above the long tables
    expect(html).toMatch(/data-testid="venue-plan-drawing"[^>]*flex-shrink:0/);
    expect(html).toContain('data-testid="venue-plan-fit-from"');
    expect(html).toContain('data-fitted="true"');
    expect(html).toContain('venuePlan.fit.status(count=8,rms=0');
    expect(html).toContain('data-testid="venue-plan-pairs"');
    expect(html).toContain('data-testid="venue-plan-pair-anchor-7"');
    expect(html).toContain('data-testid="venue-plan-venue-mismatch"');
    expect(html).toContain('data-testid="venue-plan-drawing-located"');
    expect(html).toContain('data-testid="venue-plan-drawing-north"');
    expect(html).toContain('venuePlan.locate.button(count=3)');
    expect(html).toContain('data-testid="venue-plan-locate-offset"');
    expect(html).toContain('venuePlan.locate.orientationNotZero(degrees=90)');
    // a floor anchor and the one above it share one ring and one label
    for (const label of ['A0 · A4', 'A1 · A5', 'A2 · A6', 'A3 · A7']) {
      expect(html.split(`>${label}</text>`)).toHaveLength(2);
    }
    // the four pillars of the hall, each with its id
    for (const id of ['P1', 'P2', 'P3', 'P4']) {
      expect(html).toContain(`>${id}</text>`);
    }
  });
});
