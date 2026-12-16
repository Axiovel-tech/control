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
import SurveyPlannedCard, {
  SurveyPlanAlarm,
} from '~/views/rtls/survey/SurveyPlannedCard';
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
  planTransform: PLAN_AS_FRAME,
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
    expect(markup).toContain('rtlsSurvey.profile.prefill');
    expect(markup).not.toContain('rtlsSurvey.profile.summary');
    expect(markup).toContain('data-testid="rtls-survey-profile-recent"');
    expect(markup).not.toContain('rtls-survey-profile-loaded');
    expect(markup).not.toContain('rtls-survey-profile-error');
  });

  test('no recent menu before anything was loaded', () => {
    expect(render(undefined, [])).not.toContain('rtls-survey-profile-recent');
  });

  test('shows the geometry and frame without legacy venue metadata', () => {
    const markup = render(profilePage());
    expect(markup).toContain('data-testid="rtls-survey-profile-loaded"');
    expect(markup).toContain('>Llotja Box A<');
    expect(markup).not.toContain('llotja-salo-contractacions');
    expect(markup).toContain(
      'rtlsSurvey.profile.summary(count=8,origin=rtlsAnchor.role.slot(slot=0),axis=rtlsAnchor.role.slot(slot=1))'
    );
    expect(markup).toContain('data-testid="rtls-survey-profile-clear"');
    expect(markup).not.toContain('rtls-survey-profile-missing');
    expect(markup).not.toContain('rtls-survey-profile-unlisted');
  });

  test('shows planned initiators before any anchors connect', () => {
    expect(render(profilePage({ initiators: [] }))).toContain(
      'rtlsSurvey.profile.initiators(anchors=rtlsAnchor.role.slot(slot=0), rtlsAnchor.role.slot(slot=1))'
    );
    const profile = boxAProfile({
      anchors: BOX_A_PROFILE.anchors.map(
        ({ initiator: _role, ...anchor }) => anchor
      ),
    });
    expect(render(profilePage({ profile }))).not.toContain(
      'rtlsSurvey.profile.initiators'
    );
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
  type Fit = Record<string, { x: number; y: number; z: number }>;

  const AS_PLANNED: Fit = Object.fromEntries(
    [...SLOT_OF].map(([id, slot]) => [id, PLANNED[slot]])
  );

  /** A5 put 3.2 m along +x of the frame. */
  const A5_OFF: Fit = {
    ...AS_PLANNED,
    '106': { ...PLANNED[5], x: PLANNED[5].x + 3.2 },
  };

  const render = (fit: Fit, framed = true) =>
    renderToStaticMarkup(
      <SurveyPlannedCard
        comparison={compareWithPlan(fit, PLANNED, SLOT_OF, framed)!}
        profile={BOX_A_PROFILE}
        planTransform={PLAN_AS_FRAME}
        nameOf={nameOf}
      />
    );

  const alarm = (fit: Fit) =>
    renderToStaticMarkup(
      <SurveyPlanAlarm
        comparison={compareWithPlan(fit, PLANNED, SLOT_OF, true)!}
        nameOf={nameOf}
      />
    );

  test('a cell as planned: every anchor ok, a dot each, no alarm', () => {
    const markup = render(AS_PLANNED);
    expect(markup).toContain('data-testid="rtls-survey-planned"');
    expect(markup).toContain('data-level="ok"');
    expect(count(markup, 'data-testid="rtls-survey-planned-1')).toBe(8);
    expect(count(markup, 'data-glyph="dot"')).toBe(8);
    expect(markup).toContain('>low<');
    expect(markup).toContain('>top<');
    expect(markup).toContain('rtlsSurvey.profile.shape(rms=0.0 cm');
    expect(alarm(AS_PLANNED)).toBe('');
  });

  test('an anchor off its spot gets an arrow; a metre and more reads in metres', () => {
    const markup = render(A5_OFF);
    expect(count(markup, 'data-glyph="arrow"')).toBe(1);
    expect(markup).toContain(
      'rtlsSurvey.profile.shape(rms=1.03 m,worst=2.67 m,anchor=A5)'
    );
    const notice = alarm(A5_OFF);
    expect(notice).toContain(
      '<details data-testid="rtls-survey-profile-deviations">'
    );
    expect(notice).toContain(
      'rtlsSurvey.profile.deviations(count=1,worst=2.67 m,anchor=A5)'
    );
    expect(markup).toContain('rtlsSurvey.profile.frameOffsets');
    expect(notice).toMatch(
      /rtlsSurvey\.profile\.misplaced\(anchor=A5,distance=\d\.\d\d m\)/
    );
  });

  test('the arrow points as the plan view does: +x of the plan frame is up', () => {
    const markup = render(A5_OFF);
    // from the centre (12, 12) straight up, full length past 1 m
    expect(markup).toContain('x1="12" y1="12" x2="12" y2="2"');
  });

  test('a swap: the alarm names both, the card shows the cell once it is accepted', () => {
    expect(alarm(SWAPPED_FIT)).toContain(
      'rtlsSurvey.profile.swapped(a=A2,b=A3)'
    );
    const markup = render(SWAPPED_FIT);
    for (const id of ['103', '104']) {
      expect(markup).toContain(
        `data-testid="rtls-survey-planned-${id}" data-level="alarm"`
      );
    }
    expect(count(markup, 'data-level="alarm"')).toBe(2);
    expect(count(markup, 'data-testid="rtls-survey-planned-swapped"')).toBe(2);
    expect(count(markup, 'rtlsSurvey.profile.swappedRow')).toBe(2);
    expect(markup).toContain('rtlsSurvey.profile.shape(rms=0.0 cm');
    expect(markup).not.toContain('rtlsSurvey.profile.horizontal');
    expect(markup).not.toContain('rtlsSurvey.profile.offsetsUnknown');
    expect(markup).not.toContain('data-glyph');
  });

  test('without offsets there is no offset column', () => {
    const markup = render(A5_OFF, false);
    expect(markup).toContain('rtlsSurvey.profile.offsetsUnknown');
    expect(markup).not.toContain('rtlsSurvey.profile.horizontal');
    expect(markup).not.toContain('data-glyph');
  });
});

describe('the plan with a profile', () => {
  const ANCHORS: RtlsSurveyAnchor[] = BOX_A_PROFILE.anchors.map(({ slot }) => ({
    id: String(101 + slot),
    name: `RTLS anchor A${slot}`,
    slot,
  }));

  const render = (
    page: RtlsSurveyProfilePage,
    fit?: Record<string, unknown>,
    layer?: React.ComponentProps<typeof SurveyPlan>['layer']
  ) =>
    renderToStaticMarkup(
      <SurveyPlan
        anchors={ANCHORS}
        layer={layer}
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

  /** A2 half a metre off its spot. */
  const A2_OFF = Object.fromEntries(
    [...SLOT_OF].map(([id, slot]) => [
      id,
      slot === 2 ? { ...PLANNED[2], x: PLANNED[2].x + 0.5 } : PLANNED[slot],
    ])
  );

  test('isolated layers show only their own IDs with no draggable sketch or displacement lines', () => {
    const page = profilePage();
    const planned = render(page, A2_OFF, 'planned');
    const measured = render(page, A2_OFF, 'measured');
    for (const layer of [planned, measured]) {
      expect(layer).not.toContain('rtls-survey-anchor-');
      expect(layer).not.toContain('rtls-survey-fitted-line-');
      expect(layer).not.toContain('rtls-survey-profile-overlay');
      for (const { id } of ANCHORS) {
        expect(count(layer, `>${nameOf(id)}</text>`)).toBe(1);
      }
    }
    expect(planned).toContain('rtls-survey-target-103');
    expect(planned).not.toContain('rtls-survey-fitted-');
    expect(measured).toContain('rtls-survey-fitted-103');
    expect(measured).not.toContain('rtls-survey-target-');
  });

  test('a line from each planned spot to the fit, coloured by how far', () => {
    const comparison = compareWithPlan(A2_OFF, PLANNED, SLOT_OF, true);
    const markup = render(profilePage({ comparison }), A2_OFF);
    expect(count(markup, 'rtls-survey-planned-line-')).toBe(8);
    expect(count(markup, 'rtls-survey-fitted-line-')).toBe(8);
    expect(markup).toContain(
      'data-testid="rtls-survey-planned-line-103" data-level="notice"'
    );
    expect(markup).toContain(
      'data-testid="rtls-survey-planned-line-101" data-level="ok"'
    );
    expect(markup).not.toContain('rtls-survey-swap-line');
  });

  test('no line from a spot the frame of the fit cannot express', () => {
    const comparison = compareWithPlan(A2_OFF, PLANNED, SLOT_OF, false);
    const markup = render(profilePage({ comparison }), A2_OFF);
    expect(markup).not.toContain('rtls-survey-planned-line-');
  });

  test('a swap: one dashed line between the two, no planned spots', () => {
    const comparison = compareWithPlan(SWAPPED_FIT, PLANNED, SLOT_OF, true);
    const markup = render(profilePage({ comparison }), SWAPPED_FIT);
    expect(count(markup, 'data-testid="rtls-survey-swap-line"')).toBe(1);
    expect(markup).not.toContain('rtls-survey-planned-at-');
    expect(markup).not.toContain('rtls-survey-planned-line-');
    expect(markup).not.toContain('rtls-survey-fitted-line-');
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
