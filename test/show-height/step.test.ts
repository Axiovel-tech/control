import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';

jest.mock('~/message-hub', () => ({ __esModule: true, default: {} }));
// an ES module, which the CommonJS transform of the tests cannot load
jest.mock(
  'config',
  () => ({
    __esModule: true,
    default: { optimizeForSingleUAV: {}, optimizeUIForTouch: {} },
  }),
  { virtual: true }
);
jest.mock('delay', () => ({
  __esModule: true,
  default: (ms: number) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
}));
jest.mock('~/error-handling', () => ({
  errorToString: String,
  handleError: jest.fn(),
}));

import { type Dispatch } from '@reduxjs/toolkit';

import { adjustMissionMapping } from '~/features/mission/actions/ts-actions';
import { _setMapping } from '~/features/mission/slice';
import { setRtlsAnchors } from '~/features/rtls/slice';
import {
  rtlsSurveyProfileCleared,
  rtlsSurveyProfileLoaded,
} from '~/features/rtls/survey';
import {
  addServerFeatures,
  clearServerFeatures,
} from '~/features/servers/slice';
import { readAnnouncedFeatures } from '~/features/servers/utils';
import { EnvironmentType } from '~/features/show/enums';
import { setEnvironmentType } from '~/features/show/slice';
import { createGdmShowUploadForUav } from '~/features/show/upload';
import {
  changeStageHeight,
  confirmShowHeight,
  declineShowHeight,
  readPadHeights,
  startShowHeightOver,
} from '~/features/show-height/actions';
import {
  getShowHeightDecision,
  getShowHeightDraft,
  getShowHeightProblems,
  getUncheckedPads,
  isShowHeightUsed,
} from '~/features/show-height/selectors';
import { _averagingFinished } from '~/features/show-height/slice';
import { updateUAVs } from '~/features/uavs/slice';
import type { StoredUAV } from '~/features/uavs/types';
import { makeUploadStatusSelectorForMissionMappingByJobType } from '~/features/upload/selectors';
import {
  _notifyUploadFinished,
  _notifyUploadOnUavFailed,
  _notifyUploadOnUavQueued,
  _notifyUploadOnUavStarted,
  _notifyUploadOnUavSucceeded,
  _notifyUploadStartedAt,
  setupNextUploadJob,
} from '~/features/upload/slice';
import { aggregateUAVStatusesFromHistory } from '~/features/upload/utils';
import UAV, { UAVAge } from '~/model/uav';
import type { RootState } from '~/store/reducers';

import {
  CELL,
  ORIGIN_AMSL,
  PROFILE,
  readingsAbove,
  surveyedAnchors,
} from './fixtures';
import { STILL_REPORTS } from './still-reports';
import { createStore, HASH, show } from './store';

const configOf = (state: RootState, uavId: string) =>
  createGdmShowUploadForUav(state, uavId).config;

/** Uploads the show to these drones, successfully. */
const uploadTo = (dispatch: Dispatch, targets: string[]) => {
  dispatch(
    setupNextUploadJob({ type: 'showUpload', payload: undefined, targets })
  );
  dispatch(_notifyUploadStartedAt(1));
  for (const uavId of targets) {
    dispatch(_notifyUploadOnUavQueued(uavId));
    dispatch(_notifyUploadOnUavStarted(uavId));
  }
  dispatch(_notifyUploadOnUavSucceeded(targets));
  dispatch(_notifyUploadFinished({ success: true, cancelled: false }));
};

const uploadedDrones = (state: RootState) =>
  Object.keys(
    aggregateUAVStatusesFromHistory(
      state.upload.history.showUpload,
      (status) => status
    )
  );

const SET = { amslReference: ORIGIN_AMSL - 1.46, padHeightOffset: 0.03 };

/** The same survey through an origin at another altitude. */
const anchorsHigherBy = (metres: number) =>
  surveyedAnchors().map((anchor) => ({
    ...anchor,
    amsl: anchor.amsl! + metres, // non-null: the fixture gives them all one
  }));

const profileHigherBy = (metres: number) => ({
  ...PROFILE,
  anchors: PROFILE.anchors.map((anchor) => ({
    ...anchor,
    height: anchor.height + metres,
  })),
});

describe('show height step', () => {
  test('uploads need a decision', () => {
    const { run, state } = createStore();
    expect(getShowHeightDecision(state())).toBe('unset');
    expect(() => configOf(state(), '1')).toThrow(/show height/);

    run(declineShowHeight());
    expect(getShowHeightDecision(state())).toBe('without');
    expect(configOf(state(), '1').amslReference).toBeNull();
    expect(configOf(state(), '1')).not.toHaveProperty('padHeightOffset');
  });

  test('every upload sends the frozen record, never later readings', () => {
    const { dispatch, run, state } = createStore();
    run(confirmShowHeight());
    expect(configOf(state(), '1')).toMatchObject(SET);
    expect(state().showHeight.record).toMatchObject({
      surveyId: 7,
      showHash: HASH,
      stageHeight: 0,
    });

    dispatch(_averagingFinished(readingsAbove(0.4, 0.4, 0.9)));
    expect(configOf(state(), '2')).toMatchObject(SET);
  });

  test.each([
    [
      'stage',
      ({ run }: ReturnType<typeof createStore>) => run(changeStageHeight(0.2)),
    ],
    [
      'survey',
      ({ dispatch }: ReturnType<typeof createStore>) =>
        dispatch(setRtlsAnchors(surveyedAnchors(8))),
    ],
    [
      'floor',
      ({ dispatch }: ReturnType<typeof createStore>) =>
        dispatch(
          rtlsSurveyProfileLoaded({ cell: CELL, profile: profileHigherBy(0.4) })
        ),
    ],
    [
      'floor',
      ({ dispatch }: ReturnType<typeof createStore>) =>
        dispatch(setRtlsAnchors(anchorsHigherBy(0.1))),
    ],
    [
      'show',
      ({ dispatch }: ReturnType<typeof createStore>) =>
        dispatch(show('cd'.repeat(32), [0, 0, 0.5])),
    ],
  ])(
    'a changed %s voids the record and the upload results',
    (reason, change) => {
      const store = createStore();
      const { dispatch, run, state } = store;
      run(confirmShowHeight());
      dispatch(
        setupNextUploadJob({
          type: 'showUpload',
          payload: undefined,
          targets: ['1'],
        })
      );
      dispatch(_notifyUploadFinished({ success: true, cancelled: false }));
      expect(state().upload.history.showUpload).toHaveLength(1);

      change(store);
      expect(state().showHeight.staleReason).toBe(reason);
      expect(getShowHeightDecision(state())).toBe('stale');
      expect(state().upload.history.showUpload ?? []).toHaveLength(0);
      expect(() => configOf(state(), '1')).toThrow(/show height/);

      run(confirmShowHeight());
      expect(getShowHeightDecision(state())).toBe('set');
    }
  );

  test('anchors heard one after the other are no other floor', () => {
    const { dispatch, run, state } = createStore();
    // the upper tier gives a floor 6 cm higher than the lower one
    const anchors = surveyedAnchors(7, (slot) =>
      slot < 4 ? {} : { ned: { north: 0, east: 0, down: -3.56 }, amsl: 103.56 }
    );
    dispatch(setRtlsAnchors(anchors));
    run(confirmShowHeight());
    dispatch(setRtlsAnchors([]));
    dispatch(setRtlsAnchors(anchors.slice(0, 4)));
    dispatch(setRtlsAnchors(anchors));
    expect(getShowHeightDecision(state())).toBe('set');
  });

  test('a height the drones gave is void once the floor or origin says more', () => {
    const { dispatch, run, state } = createStore();
    dispatch(rtlsSurveyProfileCleared());
    run(confirmShowHeight());
    expect(getShowHeightDecision(state())).toBe('set');
    dispatch(rtlsSurveyProfileLoaded({ cell: CELL, profile: PROFILE }));
    expect(getShowHeightDecision(state())).toBe('stale');

    dispatch(rtlsSurveyProfileCleared());
    run(confirmShowHeight());
    dispatch(setRtlsAnchors(anchorsHigherBy(0.1)));
    expect(getShowHeightDecision(state())).toBe('stale');
  });

  test('anchors that are not heard and a reload of the show change nothing', () => {
    const { dispatch, run, state } = createStore();
    run(confirmShowHeight());
    dispatch(setRtlsAnchors(anchorsHigherBy(0.01)));
    dispatch(rtlsSurveyProfileCleared());
    dispatch(setRtlsAnchors([]));
    dispatch(show(HASH, [0, 0, 0.5]));
    expect(getShowHeightDecision(state())).toBe('set');
  });

  test('the same anchors listed again leave the evaluation as it is', () => {
    const { dispatch, state } = createStore();
    const shown = getShowHeightDraft(state());
    dispatch(setRtlsAnchors(surveyedAnchors()));
    // the operator's tick is for this very object
    expect(getShowHeightDraft(state())).toBe(shown);

    dispatch(setRtlsAnchors(surveyedAnchors(7, () => ({ amsl: 101 }))));
    expect(getShowHeightDraft(state())).not.toBe(shown);
  });

  test('new readings are checked against the height that is set', () => {
    const { dispatch, run, state } = createStore();
    run(confirmShowHeight());
    const { setAt } = state().showHeight.record!; // non-null: just set
    dispatch(_setMapping(['1', '9', '3']));
    expect(getUncheckedPads(state()).map(({ uavId }) => uavId)).toEqual(['9']);
    expect(configOf(state(), '9')).toMatchObject(SET);

    // drone 1 was moved too, which nothing but its reading tells
    dispatch(
      _averagingFinished({
        ...readingsAbove(0.4, 0.4, 0.57),
        9: { amsl: ORIGIN_AMSL - 1.5 + 0.3, samples: 6 },
      })
    );
    run(confirmShowHeight());
    expect(getUncheckedPads(state())).toEqual([]);
    expect(getShowHeightProblems(state())).toEqual([
      { kind: 'toCheck', uavIds: ['1', '9'], uncertainIds: [] },
    ]);
    expect(state().showHeight.record).toMatchObject({
      setAt,
      commonOffset: 0.03,
      drones: { 1: { error: 0.33 }, 3: { error: 0 }, 9: { error: 0.23 } },
    });
  });

  test('a drone moved to another slot and back is to be checked again', () => {
    const { run, state } = createStore();
    run(confirmShowHeight());
    run(adjustMissionMapping({ uavId: '1', to: 1 }));
    run(adjustMissionMapping({ uavId: '1', to: 0 }));
    expect(getUncheckedPads(state()).map(({ uavId }) => uavId)).toEqual([
      '1',
      '2',
    ]);
  });

  test('a corrected drone needs a new upload, the others do not', () => {
    const { dispatch, run, state } = createStore();
    dispatch(_averagingFinished(readingsAbove(0.07, 0.47, 0.57)));
    run(confirmShowHeight());
    uploadTo(dispatch, ['1', '2', '3']);

    dispatch(_averagingFinished(readingsAbove(0.09, 0.07, 0.57)));
    run(confirmShowHeight());
    expect(getShowHeightProblems(state())).toEqual([]);
    expect(configOf(state(), '2')).toMatchObject(SET);
    expect(uploadedDrones(state())).toEqual(['1', '3']);

    // nobody was put right this time
    uploadTo(dispatch, ['2']);
    run(confirmShowHeight());
    expect(uploadedDrones(state())).toEqual(['1', '2', '3']);
  });

  test('starting over sets a new height for every drone', () => {
    const { dispatch, run, state } = createStore();
    run(confirmShowHeight());
    uploadTo(dispatch, ['1', '2', '3']);
    dispatch(_averagingFinished(readingsAbove(0.12, 0.12, 0.62)));

    run(startShowHeightOver());
    expect(getShowHeightDecision(state())).toBe('stale');
    expect(uploadedDrones(state())).toEqual([]);

    run(confirmShowHeight());
    expect(configOf(state(), '1').padHeightOffset).toBe(0.08);
  });

  test('the drones give the stage height until the operator enters one', () => {
    const { dispatch, run, state } = createStore();
    run(changeStageHeight(undefined));
    dispatch(_averagingFinished(readingsAbove(0.29, 0.29, 0.79)));
    run(confirmShowHeight());
    expect(state().showHeight.record?.stageHeight).toBe(0.25);
    expect(configOf(state(), '1')).toMatchObject({
      amslReference: ORIGIN_AMSL - 1.21,
      padHeightOffset: 0,
    });

    // later readings do not move what is set, nor does the same height typed
    dispatch(_averagingFinished(readingsAbove(0.39, 0.39, 0.89)));
    run(changeStageHeight(0.25));
    expect(getShowHeightDecision(state())).toBe('set');
    expect(getShowHeightDraft(state())?.stageHeight).toBe(0.25);

    run(changeStageHeight(0.2));
    expect(getShowHeightDecision(state())).toBe('stale');
    run(confirmShowHeight());
    expect(configOf(state(), '1')).toMatchObject({
      amslReference: ORIGIN_AMSL - 1.26,
      padHeightOffset: 0.15,
    });
  });

  test('nothing changes the height while an upload runs', () => {
    const { dispatch, run, state } = createStore();
    run(confirmShowHeight());
    dispatch(_notifyUploadStartedAt(1));
    run(changeStageHeight(0.4));
    run(declineShowHeight());
    expect(configOf(state(), '1')).toMatchObject(SET);
    expect(state().showHeight.stageHeight).toBe(0);
  });

  test('a height the server would refuse cannot be set', () => {
    const { dispatch, run, state } = createStore();
    dispatch(_averagingFinished(readingsAbove(0.54, 0.54, 1.04)));
    run(confirmShowHeight());
    expect(getShowHeightDecision(state())).toBe('set');
    expect(configOf(state(), '1').padHeightOffset).toBe(0.5);

    dispatch(_averagingFinished(readingsAbove(0.55, 0.55, 1.05)));
    run(changeStageHeight(0.001));
    run(changeStageHeight(0));
    run(confirmShowHeight());
    expect(getShowHeightDecision(state())).toBe('stale');
  });

  test('a server that does not announce it gets what it got before', () => {
    const { dispatch, run, state } = createStore();
    run(confirmShowHeight());
    dispatch(clearServerFeatures());
    // reconnected: it is not known yet which of the two to send
    expect(() => configOf(state(), '1')).toThrow(/server/);

    dispatch(addServerFeatures(readAnnouncedFeatures(undefined)));
    expect(isShowHeightUsed(state())).toBe(false);
    expect(configOf(state(), '1').amslReference).toBeNull();
    expect(configOf(state(), '1')).not.toHaveProperty('padHeightOffset');
  });

  test('outdoor shows do not use it', () => {
    const { dispatch, state } = createStore();
    dispatch(setEnvironmentType(EnvironmentType.OUTDOOR));
    expect(state().show.environment.type).toBe('outdoor');
    expect(() => configOf(state(), '1')).toThrow(/coordinate system/);
  });
});

describe('a drone whose upload did not succeed', () => {
  const getUploadStatus =
    makeUploadStatusSelectorForMissionMappingByJobType('showUpload');

  /** Uploads to one drone after a job in which every drone succeeded. */
  const uploadAgain = (finish: 'failed' | 'cancelled') => {
    const { dispatch, state } = createStore();
    const start = (targets: string[]) => {
      dispatch(
        setupNextUploadJob({ type: 'showUpload', payload: undefined, targets })
      );
      dispatch(_notifyUploadStartedAt(1));
      for (const uavId of targets) {
        dispatch(_notifyUploadOnUavQueued(uavId));
        dispatch(_notifyUploadOnUavStarted(uavId));
      }
    };
    start(['1', '2', '3']);
    dispatch(_notifyUploadOnUavSucceeded(['1', '2', '3']));
    dispatch(_notifyUploadFinished({ success: true, cancelled: false }));
    expect(getUploadStatus(state())).toBe('success');

    start(['2']);
    if (finish === 'failed') {
      dispatch(_notifyUploadOnUavFailed('2'));
    }
    dispatch(
      // the job itself is a success when a refusal was final
      _notifyUploadFinished({
        success: finish === 'failed',
        cancelled: finish === 'cancelled',
      })
    );
    return getUploadStatus(state());
  };

  test('is not ready, whatever it took before', () => {
    expect(uploadAgain('failed')).toBe('error');
    expect(uploadAgain('cancelled')).toBe('partial');
  });
});

describe('reading the heights', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  type Reports = Record<string, Array<[number, number]>>;

  /**
   * Reads the drones while they report these heights (ms, cm); the reading
   * starts `start` ms after the first report.
   */
  const readWhile = async (reports: Reports, start = 0) => {
    const { dispatch, run, state } = createStore();
    dispatch(_setMapping(Object.keys(reports)));
    const store = (until: number) => {
      const latest = Object.entries(reports).flatMap(
        ([id, all]): Array<[string, StoredUAV]> => {
          const report = all.findLast(([time]) => time <= until);
          return report === undefined
            ? []
            : [
                [
                  id,
                  {
                    ...new UAV(id).toJSON(),
                    age: UAVAge.ACTIVE,
                    lastUpdated: report[0],
                    positionUpdatedAt: report[0],
                    position: {
                      lat: 1,
                      lon: 1,
                      amsl: report[1] / 100,
                    } as never,
                  },
                ],
              ];
        }
      );
      dispatch(updateUAVs(Object.fromEntries(latest)));
    };
    store(start);
    const startedAt = Date.now();
    const timer = setInterval(() => store(start + Date.now() - startedAt), 100);
    let duration: number | undefined;
    void run(readPadHeights()).then(() => {
      duration = Date.now() - startedAt;
    });
    expect(state().showHeight.averagingSince).toBeDefined();
    while (duration === undefined) {
      await jest.advanceTimersByTimeAsync(250);
    }
    clearInterval(timer);
    expect(state().showHeight.averagingSince).toBeUndefined();
    return { duration, readings: state().showHeight.readings };
  };

  /** Reports every half second at these heights, cm. */
  const every500 = (heights: number[]) =>
    heights.map((cm, index): [number, number] => [index * 500, cm]);

  test('end as soon as every drone was calm for three seconds', async () => {
    const calm = every500(Array.from({ length: 30 }, () => 9850));
    const { duration, readings } = await readWhile({ 1: calm, 2: calm });
    expect(duration).toBeGreaterThanOrEqual(3000);
    expect(duration).toBeLessThanOrEqual(3750);
    expect(readings['1']).toMatchObject({ amsl: expect.closeTo(98.5) });
  });

  test('wait for a drone that is put down and give its new height', async () => {
    const calm = Array.from({ length: 30 }, () => 9850);
    const moved = calm.map((cm, index) => (index < 5 ? cm + 60 : cm + 30));
    const { duration, readings } = await readWhile({
      1: every500(calm),
      2: every500(moved),
    });
    expect(duration).toBeGreaterThan(5000);
    expect(duration).toBeLessThan(6500);
    expect(readings['1']).toMatchObject({ amsl: expect.closeTo(98.5) });
    expect(readings['2']).toMatchObject({ amsl: expect.closeTo(98.8) });
  });

  test('give up after ten seconds on a drone that is never calm', async () => {
    const calm = Array.from({ length: 30 }, () => 9850);
    const { duration, readings } = await readWhile({
      1: every500(calm),
      2: every500(calm.map((cm, index) => cm + (index % 2) * 10)),
    });
    expect(duration).toBeGreaterThanOrEqual(10_000);
    expect(duration).toBeLessThan(10_500);
    expect(readings).toMatchObject({
      1: { amsl: expect.closeTo(98.5) },
      2: { missing: 'moving' },
    });
  });

  test('succeed on drones that stand still, whenever they start', async () => {
    const failed: number[] = [];
    let starts = 0;
    let longest = 0;
    // leaves the longest reading within the recording
    for (let start = 500; start <= 89_500; start += 500) {
      const { duration, readings } = await readWhile(STILL_REPORTS, start);
      starts += 1;
      longest = Math.max(longest, duration);
      if (Object.values(readings).some(({ missing }) => missing)) {
        failed.push(start);
      }
    }
    expect({ starts, failed }).toEqual({ starts: 179, failed: [] });
    expect(longest).toBeLessThan(10_000);
  });
});
