import { describe, expect, jest, test } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

// Translation lookups echo the key and what was interpolated, as in
// survey-views.test.tsx.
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

import { PLAN_AS_FRAME } from '~/features/rtls/survey-frame';
import { mapRtlsSurvey } from '~/features/rtls/survey-messages';
import { plannedInFrame } from '~/features/rtls/survey-profile';
import { compareWithPlan } from '~/features/rtls/survey-profile-compare';
import { type RtlsSurveyProfilePage } from '~/features/rtls/survey-profile-page';
import {
  EMPTY_SKETCH,
  type RtlsSurveyAnchor,
} from '~/features/rtls/survey-sketch';
import SurveyPlan from '~/views/rtls/survey/SurveyPlan';
import SurveyPlannedCard from '~/views/rtls/survey/SurveyPlannedCard';
import SurveyProfileBar from '~/views/rtls/survey/SurveyProfileBar';
import SurveyResult from '~/views/rtls/survey/SurveyResult';

import { BOX_A_PROFILE, boxAProfile } from './survey-profile-fixture';

const nameOf = (id: string): string => `A${Number(id) - 101}`;

const noop = (): void => undefined;

const count = (markup: string, needle: string): number =>
  markup.split(needle).length - 1;

const PLANNED = plannedInFrame(BOX_A_PROFILE, 0, 1)!;

const SLOT_OF = new Map(
  BOX_A_PROFILE.anchors.map(({ slot }) => [String(101 + slot), slot])
);

/** Box A as fitted, with A2 and A3 standing in each other's place. */
const SWAPPED_FIT = Object.fromEntries(
  BOX_A_PROFILE.anchors.map(({ slot }) => [
    String(101 + slot),
    PLANNED[slot === 2 ? 3 : slot === 3 ? 2 : slot],
  ])
);

const profilePage = (
  change: Partial<RtlsSurveyProfilePage> = {}
): RtlsSurveyProfilePage => ({
  profile: BOX_A_PROFILE,
  missingSlots: [],
  unlisted: [],
  planned: Object.fromEntries(
    [...SLOT_OF].map(([id, slot]) => [id, PLANNED[slot]])
  ),
  initiators: ['101', '102'],
  skipPairs: [],
  ...change,
});

describe('the profile bar', () => {
  const render = (
    page?: RtlsSurveyProfilePage,
    recent = [BOX_A_PROFILE]
  ): string =>
    renderToStaticMarkup(
      <SurveyProfileBar
        page={page}
        recent={recent}
        nameOf={nameOf}
        onLoad={noop}
        onClear={noop}
      />
    );

  test('offers a file and the recent profiles while none is loaded', () => {
    const markup = render();
    expect(markup).toContain('data-testid="rtls-survey-profile-load"');
    expect(markup).toContain('accept=".json,application/json"');
    expect(markup).toContain('data-testid="rtls-survey-profile-recent"');
    expect(markup).not.toContain('rtls-survey-profile-loaded');
    expect(markup).not.toContain('rtls-survey-profile-error');
  });

  test('no recent menu before anything was loaded', () => {
    expect(render(undefined, [])).not.toContain('rtls-survey-profile-recent');
  });

  test('names the loaded profile and its venue, with a way to clear it', () => {
    const markup = render(profilePage());
    expect(markup).toContain('data-testid="rtls-survey-profile-loaded"');
    expect(markup).toContain('Llotja Box A · llotja-salo-contractacions');
    expect(markup).toContain('data-testid="rtls-survey-profile-clear"');
    expect(markup).not.toContain('rtls-survey-profile-missing');
    expect(markup).not.toContain('rtls-survey-profile-unlisted');
  });

  test('a profile without a venue is named alone', () => {
    const { venue: _venue, ...bare } = BOX_A_PROFILE;
    expect(render(profilePage({ profile: bare }))).toContain('>Llotja Box A<');
  });

  test('shows the slots nobody is in and the anchors it does not list', () => {
    const markup = render(
      profilePage({ missingSlots: [6, 7], unlisted: ['109'] })
    );
    expect(markup).toContain('data-testid="rtls-survey-profile-missing"');
    expect(markup).toContain(
      'rtlsSurvey.profile.missing(count=2,anchors=rtlsAnchor.role.slot(slot=6), rtlsAnchor.role.slot(slot=7))'
    );
    expect(markup).toContain('rtlsSurvey.profile.unlisted(count=1,anchors=A8)');
  });
});

describe('the planned vs measured card', () => {
  const render = (fit: Record<string, { x: number; y: number; z: number }>) =>
    renderToStaticMarkup(
      <SurveyPlannedCard
        comparison={compareWithPlan(fit, PLANNED, SLOT_OF)!}
        profile={BOX_A_PROFILE}
        nameOf={nameOf}
      />
    );

  test('a cell as planned: every anchor ok, no alarm', () => {
    const fit = Object.fromEntries(
      [...SLOT_OF].map(([id, slot]) => [id, PLANNED[slot]])
    );
    const markup = render(fit);
    expect(markup).toContain('data-testid="rtls-survey-planned"');
    expect(markup).toContain('data-level="ok"');
    expect(count(markup, 'data-testid="rtls-survey-planned-1')).toBe(8);
    expect(markup).not.toContain('rtls-survey-profile-swap');
    expect(markup).toContain('>low<');
    expect(markup).toContain('>top<');
  });

  test('a swap raises the alarm and names both anchors', () => {
    const markup = render(SWAPPED_FIT);
    expect(markup).toContain('data-testid="rtls-survey-profile-swap"');
    expect(markup).toContain('rtlsSurvey.profile.swapped(a=A2,b=A3)');
    expect(markup).toContain(
      'data-testid="rtls-survey-planned-103" data-level="alarm"'
    );
  });

  test('an anchor far from its spot is named with how far', () => {
    const fit = Object.fromEntries(
      [...SLOT_OF].map(([id, slot]) => [
        id,
        slot === 5 ? { ...PLANNED[5], x: PLANNED[5].x + 3.2 } : PLANNED[slot],
      ])
    );
    const markup = render(fit);
    expect(markup).toMatch(
      /rtlsSurvey\.profile\.misplaced\(anchor=A5,distance=\d\.\d\d\)/
    );
  });
});

describe('the plan with a profile', () => {
  const ANCHORS: RtlsSurveyAnchor[] = BOX_A_PROFILE.anchors.map(({ slot }) => ({
    id: String(101 + slot),
    name: `RTLS anchor A${slot}`,
    slot,
  }));

  const render = (page: RtlsSurveyProfilePage, fit?: Record<string, unknown>) =>
    renderToStaticMarkup(
      <SurveyPlan
        anchors={ANCHORS}
        sketch={EMPTY_SKETCH}
        survey={
          fit === undefined
            ? undefined
            : mapRtlsSurvey({
                state: 'ready',
                anchors: ANCHORS.map(({ id }) => Number(id)),
                pairs: [],
                fit: { anchors: fit },
                gate: { blocked: [], warnings: [] },
              })
        }
        nameOf={nameOf}
        fitTransformOf={() => PLAN_AS_FRAME}
        profile={page}
        onMove={noop}
      />
    );

  test('draws a ghost for each planned anchor and marks the initiators', () => {
    const markup = render(profilePage());
    expect(count(markup, 'data-testid="rtls-survey-planned-at-')).toBe(8);
    expect(count(markup, 'rtls-survey-planned-initiator-')).toBe(2);
    expect(markup).not.toContain('rtls-survey-planned-line-');
  });

  test('draws the skipped pairs', () => {
    const skipping = boxAProfile({ skipPairs: [[0, 5]] });
    const markup = render(
      profilePage({ profile: skipping, skipPairs: [['101', '106']] })
    );
    expect(markup).toContain('data-testid="rtls-survey-skipped-101-106"');
  });

  test('a line from each planned spot to the fit, coloured by how far', () => {
    const comparison = compareWithPlan(SWAPPED_FIT, PLANNED, SLOT_OF);
    const markup = render(profilePage({ comparison }), SWAPPED_FIT);
    expect(count(markup, 'rtls-survey-planned-line-')).toBe(8);
    expect(markup).toContain(
      'data-testid="rtls-survey-planned-line-103" data-level="alarm"'
    );
    expect(markup).toContain(
      'data-testid="rtls-survey-planned-line-101" data-level="ok"'
    );
  });
});

describe('a skipped pair in the pair table', () => {
  const render = (residualM: number): string => {
    const survey = mapRtlsSurvey({
      state: 'ready',
      anchors: [101, 102, 103],
      pairs: [
        { a: 101, b: 102, rangeM: 4, fittedM: 4 + residualM, residualM },
        {
          a: 101,
          b: 103,
          rangeM: 6,
          fittedM: 5.2,
          residualM: -0.8,
          skipped: true,
        },
      ],
      fit: { rmsM: 0.01, worstM: residualM, anchors: {} },
      gate: { blocked: [], warnings: [] },
    })!;
    return renderToStaticMarkup(
      <SurveyResult survey={survey} nameOf={nameOf} />
    );
  };

  test('does not open the table by itself', () => {
    expect(render(0.001)).not.toContain('data-testid="rtls-survey-pairs"');
  });

  test('is greyed, marked, uncoloured and last', () => {
    // a pair past its bound opens the table
    const markup = render(0.2);
    expect(markup).toContain('data-testid="rtls-survey-pairs"');
    expect(markup).toContain('rtlsSurvey.profile.skipped');
    expect(markup.indexOf('data-level="error"')).toBeLessThan(
      markup.indexOf('data-level="skipped"')
    );
    expect(count(markup, 'data-level="error"')).toBe(1);
  });
});
