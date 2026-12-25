import { describe, expect, jest, test } from '@jest/globals';
import { renderToStaticMarkup } from 'react-dom/server';

// No i18next instance is initialized under jest (see the `~/i18n` stub):
// translation lookups echo the key, followed by their values so the test can
// see what was interpolated.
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

import {
  type RtlsSurveyControls,
  surveyControls,
} from '~/features/rtls/survey';
import {
  mapRtlsSurvey,
  type RtlsSurvey,
} from '~/features/rtls/survey-messages';
import { PLAN_AS_FRAME } from '~/features/rtls/survey-frame';
import {
  EMPTY_SKETCH,
  type RtlsSurveyAnchor,
  standardCellSketch,
} from '~/features/rtls/survey-sketch';
import SurveyCommit from '~/views/rtls/survey/SurveyCommit';
import SurveyGate from '~/views/rtls/survey/SurveyGate';
import SurveyPlan from '~/views/rtls/survey/SurveyPlan';
import SurveyResult from '~/views/rtls/survey/SurveyResult';
import SurveyRun from '~/views/rtls/survey/SurveyRun';

import {
  COMMIT,
  COMMIT_INCOMPLETE,
  COMMIT_UNCONFIRMED,
  type RecordedMessage,
  RUN,
  RUN_BLOCKED,
  RUN_CANCELLED,
  RUN_FAILED,
  STATUS_IDLE,
} from './survey-recording';

/** The state object of a recorded message, mapped as the app maps it. */
const surveyIn = (message: RecordedMessage): RtlsSurvey => {
  const survey = mapRtlsSurvey(message.body.survey);
  if (survey === undefined) {
    throw new Error('the recording carries no survey here');
  }
  return survey;
};

const READY = surveyIn(RUN[5]);
const BLOCKED = surveyIn(RUN_BLOCKED[1]);

const ANCHORS: RtlsSurveyAnchor[] = [0, 1, 2, 3].map((slot) => ({
  id: String(101 + slot),
  name: `RTLS anchor A${slot}`,
  slot,
}));

/** A3 for 104, as the mocked `t` renders the slot label. */
const nameOf = (id: string): string => `A${Number(id) - 101}`;

const noop = (): void => undefined;

const count = (markup: string, needle: string): number =>
  markup.split(needle).length - 1;

describe('the commit gate', () => {
  const render = (survey: RtlsSurvey, acknowledged = false): string =>
    renderToStaticMarkup(
      <SurveyGate
        survey={survey}
        nameOf={nameOf}
        acknowledged={acknowledged}
        onAcknowledge={noop}
      />
    );

  test('a fit that passes says so: no blocks, no warnings', () => {
    const markup = render({ ...READY, gate: { blocked: [], warnings: [] } });
    expect(markup).toContain('data-verdict="clear"');
    expect(markup).toContain('data-testid="rtls-survey-gate-clear"');
    expect(markup).toContain('MuiAlert-colorSuccess');
    expect(markup).toContain('rtlsSurvey.gate.clear');
    expect(markup).not.toContain('type="checkbox"');
  });

  test("the fit's rms, worst pair and the server's notes come with the gate", () => {
    const markup = render(READY);
    expect(markup).toContain('rtlsSurvey.result.summary(rms=3.1,worst=7.4)');
    expect(markup).toContain('rtlsSurvey.result.planar');
    expect(markup).toContain(
      'anchors 103 and 104 are swapped against the placement'
    );
    // a gate with something to say does not also say it is clear
    expect(markup).not.toContain('rtls-survey-gate-clear');
    expect(markup).toContain('data-verdict="warnings"');
  });

  test('no fit, no gate', () => {
    expect(render(surveyIn(RUN[1]))).toBe('');
  });

  test('warnings come with exactly one acknowledgement box', () => {
    const markup = render(READY);
    expect(markup).toContain('data-testid="rtls-survey-warnings"');
    expect(markup).toContain('MuiAlert-colorWarning');
    // The lower ID measured while the higher ID initiated.
    expect(markup).toContain(
      'rtlsSurvey.gate.lowShare(receiver=A1,source=A2,percent=84)'
    );
    expect(count(markup, 'type="checkbox"')).toBe(1);
    expect(markup).toContain('rtlsSurvey.gate.acknowledge');
    expect(markup).not.toContain('checked=""');
    expect(render(READY, true)).toContain('checked=""');
    expect(markup).not.toContain('rtls-survey-blocked');
  });

  test('valid share follows measurement direction and falls back to the server detail', () => {
    const warning = { ...READY.gate.warnings[0], device: '103', peer: '102' };
    const survey = { ...READY, gate: { blocked: [], warnings: [warning] } };
    expect(
      render({
        ...survey,
        pairs: [
          { a: '102', b: '103', ab: { share: 0.55 }, ba: { share: 0.88 } },
        ],
      })
    ).toContain('rtlsSurvey.gate.lowShare(receiver=A2,source=A1,percent=55)');
    expect(render({ ...survey, pairs: [] })).toContain(warning.detail);
  });

  test('blocks are red and offer nothing to dismiss or acknowledge', () => {
    const markup = render(BLOCKED);
    expect(markup).toContain('data-testid="rtls-survey-blocked"');
    expect(markup).toContain('MuiAlert-colorError');
    expect(markup).toContain('data-code="pair-missing"');
    expect(markup).toContain(
      'rtlsSurvey.gate.pairEntry(a=A2,b=A3,detail=no usable range between 103 and 104)'
    );
    expect(markup).toContain(
      'rtlsSurvey.gate.entry(anchor=A3,detail=the ranges leave 104 undetermined)'
    );
    expect(markup).not.toContain('type="checkbox"');
    expect(markup).not.toContain('<button');
  });

  test('several warnings still share the one box', () => {
    const warning = READY.gate.warnings[0];
    const markup = render({
      ...READY,
      gate: {
        blocked: BLOCKED.gate.blocked,
        warnings: [
          warning,
          { code: 'rms', detail: 'fit rms 0.061 m' },
          { ...warning, code: 'asymmetry' },
        ],
      },
    });
    expect(count(markup, 'type="checkbox"')).toBe(1);
    // a warning about the cell names no anchor
    expect(markup).toContain('<li data-code="rms">');
    expect(markup).toContain('fit rms 0.061 m');
    expect(markup).toContain('rtls-survey-blocked');
  });
});

describe('the result', () => {
  const markup = renderToStaticMarkup(
    <SurveyResult survey={READY} nameOf={nameOf} />
  );

  test('the pair table is folded away unless a pair is past a bound', () => {
    // the recorded fit has a pair over the warning bound: it opens
    expect(markup).toContain('data-testid="rtls-survey-pairs"');
    expect(markup).toContain('rtlsSurvey.result.pairs(count=6,worst=7.4)');
    expect(markup.indexOf('rtls-survey-anchors-fit')).toBeLessThan(
      markup.indexOf('rtls-survey-pairs-toggle')
    );

    const calm = renderToStaticMarkup(
      <SurveyResult
        survey={{
          ...READY,
          pairs: READY.pairs.map((pair) => ({ ...pair, residualM: 0.004 })),
        }}
        nameOf={nameOf}
      />
    );
    expect(calm).toContain('data-testid="rtls-survey-pairs-toggle"');
    expect(calm).toContain('aria-expanded="false"');
    expect(calm).not.toContain('data-testid="rtls-survey-pairs"');
    expect(calm).toContain('data-testid="rtls-survey-anchors-fit"');
  });

  test('a value that rounds to zero has no sign', () => {
    const rounded = renderToStaticMarkup(
      <SurveyResult
        survey={{
          ...READY,
          fit: {
            ...READY.fit!, // non-null: the recorded run ends with a fit
            anchors: {
              ...READY.fit!.anchors,
              '103': { ...READY.fit!.anchors['103'], x: -0.004, y: -0.0049 },
            },
          },
        }}
        nameOf={nameOf}
      />
    );
    expect(rounded).not.toContain('-0.00');
    expect(rounded).not.toContain('-0.0<');
  });

  test("each anchor's offset from its height group, when the server sends it", () => {
    expect(markup).not.toContain('rtlsSurvey.result.heightOffset');
    const fit = READY.fit!; // non-null: the recorded run ends with a fit
    const offsets = renderToStaticMarkup(
      <SurveyResult
        survey={{
          ...READY,
          fit: {
            ...fit,
            anchors: {
              ...fit.anchors,
              '101': { ...fit.anchors['101'], heightOffsetM: 0.012 },
              '102': { ...fit.anchors['102'], heightOffsetM: -0.004 },
              '103': { ...fit.anchors['103'], heightOffsetM: 0 },
            },
          },
        }}
        nameOf={nameOf}
      />
    );
    expect(offsets).toContain('rtlsSurvey.result.heightOffset');
    const offsetOf = (id: string): string | undefined =>
      new RegExp(`rtls-survey-offset-${id}"[^>]*>([^<]*)<`).exec(offsets)?.[1];
    expect(offsetOf('101')).toBe('+1.2');
    expect(offsetOf('102')).toBe('-0.4');
    expect(offsetOf('103')).toBe('0.0');
    // an anchor in no group has none
    expect(offsetOf('104')).toBe('—');
  });

  test("each anchor's quality; no move for one that stored no position", () => {
    const row = (id: string): string =>
      markup.slice(
        markup.indexOf(`data-testid="rtls-survey-fit-${id}"`),
        markup.indexOf('</tr>', markup.indexOf(`rtls-survey-fit-${id}`))
      );
    const cells = (id: string): string[] =>
      [...row(id).matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((match) => match[1]);
    // name, x, y, z, links, rms, worst pair, sigma, moved (no offsets sent)
    expect(cells('103')).toEqual([
      'A2',
      '0.00',
      '3.00',
      '0.00',
      '3',
      '2.1',
      '7.4',
      '3.1',
      '15.4',
    ]);
    expect(cells('104').at(-1)).toBe('—');
  });

  test('the pair table is coloured by residual, the worst pair first', () => {
    const levels = [...markup.matchAll(/data-level="(\w+)"/g)].map(
      (match) => match[1]
    );
    expect(levels).toEqual(['warning', 'ok', 'ok', 'ok', 'ok', 'ok']);
    expect(markup.indexOf('rtlsSurvey.pair(a=A1,b=A2)')).toBeLessThan(
      markup.indexOf('rtlsSurvey.pair(a=A0,b=A1)')
    );
    // both directions' valid shares
    expect(markup).toContain('rtlsSurvey.result.shares(ab=98,ba=84)');
  });

  test('an anchor the ranges leave undetermined shows no uncertainty', () => {
    const blocked = renderToStaticMarkup(
      <SurveyResult survey={BLOCKED} nameOf={nameOf} />
    );
    const row = blocked.slice(blocked.indexOf('rtls-survey-fit-104'));
    expect(row.slice(0, row.indexOf('</tr>'))).toContain('>2</td>');
    expect([
      ...row.slice(0, row.indexOf('</tr>')).matchAll(/>—<\/td>/g),
    ]).toHaveLength(2);
  });

  test('nothing without a fit', () => {
    expect(
      renderToStaticMarkup(
        <SurveyResult survey={surveyIn(RUN[1])} nameOf={nameOf} />
      )
    ).toBe('');
  });
});

describe('the run', () => {
  const controlsFor = (
    survey: RtlsSurvey | undefined,
    refusalKey?: string
  ): RtlsSurveyControls =>
    surveyControls({ survey, acknowledged: false, refusalKey });

  const render = (
    survey: RtlsSurvey | undefined,
    extra: Partial<React.ComponentProps<typeof SurveyRun>> = {}
  ): string =>
    renderToStaticMarkup(
      <SurveyRun
        survey={survey}
        controls={controlsFor(survey)}
        leftOut={[]}
        hintKeys={[]}
        sketchChanged={false}
        nameOf={nameOf}
        onStart={noop}
        onCancel={noop}
        onRefit={noop}
        {...extra}
      />
    );

  const button = (markup: string, id: string): string => {
    const start = markup.indexOf(`data-testid="${id}"`);
    return start < 0
      ? ''
      : markup.slice(
          markup.lastIndexOf('<button', start),
          markup.indexOf('>', start)
        );
  };

  test('measuring: the step, who initiates, and Cancel', () => {
    const markup = render(surveyIn(RUN[2]));
    expect(markup).toContain('rtlsSurvey.run.step(step=3,steps=4,anchor=A2)');
    expect(markup).toContain('aria-valuenow="50"');
    expect(button(markup, 'rtls-survey-cancel')).not.toContain('disabled');
    expect(button(markup, 'rtls-survey-start')).toContain('disabled');
    expect(markup).toContain('rtlsSurvey.refusal.running');
    expect(markup).not.toContain('rtls-survey-refit');
  });

  test('returning: no Cancel', () => {
    const markup = render(surveyIn(RUN[4]));
    expect(markup).toContain('rtlsSurvey.run.returning');
    expect(markup).not.toContain('rtls-survey-cancel');
  });

  test('ready: Survey again and Refit; a changed sketch says so', () => {
    const markup = render(READY);
    expect(markup).toContain('rtlsSurvey.run.startAgain');
    expect(button(markup, 'rtls-survey-refit')).not.toContain('disabled');
    expect(markup).not.toContain('rtlsSurvey.run.sketchChanged');
    expect(render(READY, { sketchChanged: true })).toContain(
      'rtlsSurvey.run.sketchChanged'
    );
  });

  test('disabled with the reason shown', () => {
    const markup = render(READY, {
      controls: controlsFor(READY, 'rtlsCellSettings.disarmFirst'),
    });
    expect(button(markup, 'rtls-survey-start')).toContain('disabled');
    expect(markup).toContain('data-testid="rtls-survey-start-blocked"');
    expect(markup).toContain('rtlsCellSettings.disarmFirst');
  });

  test("failed: the server's reason", () => {
    const markup = render(surveyIn(RUN_FAILED[3]));
    expect(markup).toContain('data-testid="rtls-survey-failed"');
    expect(markup).toContain('RTLS anchor A2 refused the survey step: locked');
    expect(button(markup, 'rtls-survey-start')).not.toContain('disabled');
  });

  test("a refusal shows the server's reason; an effect shows nothing", () => {
    const refused = render(undefined, {
      outcome: {
        action: 'start',
        result: 'refused',
        reason: 'RTLS anchor A3 is asleep; wake it first',
      },
    });
    expect(refused).toContain('data-result="refused"');
    expect(refused).toContain('RTLS anchor A3 is asleep; wake it first');
    expect(
      render(READY, { outcome: { action: 'fit', result: 'fitted' } })
    ).not.toContain('rtls-survey-outcome');
    // without a reason the result is put in words
    expect(
      render(READY, { outcome: { action: 'commit', result: 'blocked' } })
    ).toContain('rtlsSurvey.outcome.blocked');
  });

  test('a cancelled run is a neutral notice, not a failure', () => {
    const markup = render(surveyIn(RUN_CANCELLED[2]));
    expect(markup).toContain('data-testid="rtls-survey-ended"');
    expect(markup).toContain('MuiAlert-colorInfo');
    expect(markup).toContain('rtlsSurvey.run.cancelled');
    expect(markup).not.toContain('rtls-survey-failed');
    expect(markup).not.toContain('MuiAlert-colorError');
    expect(button(markup, 'rtls-survey-start')).not.toContain('disabled');
    // a fresh server's idle says nothing
    expect(render(surveyIn(STATUS_IDLE))).not.toContain('rtls-survey-ended');
  });

  test('hints about the sketch are listed', () => {
    expect(
      render(undefined, { hintKeys: ['rtlsSurvey.hint.partialSketch'] })
    ).toContain('rtlsSurvey.hint.partialSketch');
  });
});

describe('the commit', () => {
  const render = (
    survey: RtlsSurvey,
    options: {
      acknowledged?: boolean;
      refusalKey?: string;
      locked?: boolean;
      offline?: string[];
    } = {}
  ): string =>
    renderToStaticMarkup(
      <SurveyCommit
        survey={survey}
        controls={surveyControls({
          survey,
          acknowledged: options.acknowledged ?? false,
          refusalKey: options.refusalKey,
          groupOffline: (options.offline ?? []).length > 0,
        })}
        offline={options.offline ?? []}
        locked={options.locked ?? false}
        nameOf={nameOf}
        currentInitiators={[]}
        changeInitiators={false}
        onChangeInitiators={noop}
        onCommit={noop}
        onLock={noop}
      />
    );

  const commitButton = (markup: string): string => {
    const start = markup.indexOf('data-testid="rtls-survey-commit"');
    return markup.slice(
      markup.lastIndexOf('<button', start),
      markup.indexOf('</button>', start)
    );
  };

  test('waits for the acknowledgement, with the reason shown', () => {
    const waiting = render(READY);
    expect(commitButton(waiting)).toContain('disabled');
    expect(commitButton(waiting)).toContain('rtlsSurvey.commit.action');
    expect(waiting).toContain('rtlsSurvey.commit.acknowledgeFirst');

    const open = render(READY, { acknowledged: true });
    expect(commitButton(open)).not.toContain('disabled');
    expect(open).not.toContain('rtls-survey-commit-blocked');
  });

  test('disabled by the guard and by a block, each with its reason', () => {
    const guarded = render(READY, {
      acknowledged: true,
      refusalKey: 'rtlsCellSettings.unlockFirst',
    });
    expect(commitButton(guarded)).toContain('disabled');
    expect(guarded).toContain('rtlsCellSettings.unlockFirst');

    const blocked = render(BLOCKED, { acknowledged: true });
    expect(commitButton(blocked)).toContain('disabled');
    expect(blocked).toContain('rtlsSurvey.commit.blocked');
  });

  test('incomplete: the anchors left behind, per-anchor results, and Retry', () => {
    const markup = render(surveyIn(COMMIT_INCOMPLETE), { acknowledged: true });
    expect(commitButton(markup)).toContain('rtlsSurvey.commit.retry');
    expect(commitButton(markup)).not.toContain('disabled');
    expect(markup).toContain('rtlsSurvey.commit.incomplete(anchors=A3)');
    expect(markup).toContain('rtlsSurvey.commit.surveyId(id=12)');
    expect(markup).toContain(
      'rtlsSurvey.commit.result(anchor=A3,written=rtlsSurvey.commit.written.failed) rtlsSurvey.commit.detail(detail=no answer)'
    );
    // the three that took it already run the new ID; the fourth does not
    expect(count(markup, 'rtlsSurvey.commit.running')).toBe(3);
    expect(count(markup, 'data-written="failed"')).toBe(1);
  });

  test('incomplete with every write taken: the anchor that never confirmed, and Retry', () => {
    const markup = render(surveyIn(COMMIT_UNCONFIRMED), { acknowledged: true });
    expect(markup).toContain('rtlsSurvey.commit.incomplete(anchors=A3)');
    expect(commitButton(markup)).toContain('rtlsSurvey.commit.retry');
    expect(commitButton(markup)).not.toContain('disabled');
    expect(count(markup, 'data-written="failed"')).toBe(0);
  });

  test('an anchor of the survey offline: no commit, and the way out', () => {
    const markup = render(READY, { acknowledged: true, offline: ['103'] });
    expect(commitButton(markup)).toContain('disabled');
    expect(markup).toContain('rtlsSurvey.commit.surveyAgain');
    expect(markup).toContain('data-testid="rtls-survey-offline"');
    expect(markup).toContain('rtlsSurvey.commit.offline(anchors=A2)');
    expect(render(READY, { acknowledged: true })).not.toContain(
      'rtls-survey-offline'
    );
  });

  test('committing: no button, the anchors that already run the new ID', () => {
    const markup = render(surveyIn(COMMIT[1]));
    expect(markup).not.toContain('data-testid="rtls-survey-commit"');
    expect(count(markup, 'rtlsSurvey.commit.running')).toBe(2);
  });

  test('committed: the way to the lock, until the anchors are locked', () => {
    const markup = render(surveyIn(COMMIT[2]));
    expect(markup).toContain('data-testid="rtls-survey-committed"');
    expect(markup).toContain('data-testid="rtls-survey-lock"');
    expect(markup).not.toContain('data-testid="rtls-survey-commit"');
    expect(count(markup, 'rtlsSurvey.commit.running')).toBe(4);
    expect(render(surveyIn(COMMIT[2]), { locked: true })).not.toContain(
      'rtls-survey-lock'
    );
  });
});

describe('the plan', () => {
  const render = (
    props: Partial<React.ComponentProps<typeof SurveyPlan>> = {}
  ): string =>
    renderToStaticMarkup(
      <SurveyPlan
        anchors={ANCHORS}
        sketch={standardCellSketch(ANCHORS)}
        nameOf={nameOf}
        fitTransformOf={() => PLAN_AS_FRAME}
        onMove={noop}
        {...props}
      />
    );

  test('every online anchor is a marker, named by its slot', () => {
    const markup = render();
    for (const { id } of ANCHORS) {
      expect(markup).toContain(`data-testid="rtls-survey-anchor-${id}"`);
    }
    expect(markup).toContain('>A3</text>');
    expect(markup).toContain('data-testid="rtls-survey-axis"');
    expect(markup).not.toContain('rtls-survey-fitted');
  });

  test('an anchor that was never placed is drawn to be dragged', () => {
    const markup = render({ sketch: EMPTY_SKETCH });
    expect(count(markup, 'data-known="false"')).toBe(4);
    expect(markup).not.toContain('rtls-survey-axis');
  });

  test('the initiating anchor is ringed while measuring only', () => {
    const measuring = render({ survey: surveyIn(RUN[1]) });
    const ring = measuring.indexOf('rtls-survey-initiator');
    expect(ring).toBeGreaterThan(
      measuring.indexOf('data-testid="rtls-survey-anchor-102"')
    );
    expect(ring).toBeLessThan(
      measuring.indexOf('data-testid="rtls-survey-anchor-103"')
    );
    // the last initiator of a finished run is no longer one
    expect(render({ survey: { ...READY, initiator: '104' } })).not.toContain(
      'rtls-survey-initiator'
    );
  });

  test("the fit is drawn over the sketch with each anchor's move", () => {
    const markup = render({ survey: READY });
    for (const { id } of ANCHORS) {
      expect(markup).toContain(`data-testid="rtls-survey-fitted-${id}"`);
    }
    expect(markup).toContain('rtlsSurvey.plan.moved(anchor=A2,cm=15.4)');
    // no stored position: no move to show
    expect(markup).not.toContain('rtlsSurvey.plan.moved(anchor=A3');
  });

  test('nothing to draw without anchors', () => {
    expect(render({ anchors: [], sketch: EMPTY_SKETCH })).toBe('');
  });
});
