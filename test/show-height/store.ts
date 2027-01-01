/**
 * @file The store of the show height tests. A test that uses it must mock
 * `~/message-hub`, `~/error-handling`, `config` and the ES module `delay`
 * first.
 */

import { combineReducers, configureStore } from '@reduxjs/toolkit';
import createSagaMiddleware from 'redux-saga';

import missionReducer, { _setMapping } from '~/features/mission/slice';
import promptReducer from '~/features/prompt/slice';
import rtlsReducer, { setRtlsAnchors } from '~/features/rtls/slice';
import rtlsSurveyReducer, {
  rtlsSurveyProfileLoaded,
} from '~/features/rtls/survey';
import safetyReducer from '~/features/safety/slice';
import selectionReducer from '~/features/selection/slice';
import serversReducer, { addServerFeatures } from '~/features/servers/slice';
import { readAnnouncedFeatures } from '~/features/servers/utils';
import settingsReducer from '~/features/settings/slice';
import { EnvironmentType } from '~/features/show/enums';
import showReducer, {
  loadingPromiseFulfilled,
  setEnvironmentType,
} from '~/features/show/slice';
import showHeightSaga from '~/features/show-height/saga';
import showHeightReducer, {
  _averagingFinished,
  _stageHeightChanged,
} from '~/features/show-height/slice';
import uavsReducer from '~/features/uavs/slice';
import uploadReducer from '~/features/upload/slice';
import type { AppDispatch, AppThunk, RootState } from '~/store/reducers';

import { CELL, PROFILE, readingsAbove, surveyedAnchors } from './fixtures';

export const HASH = 'ab'.repeat(32);

export const show = (showHash: string, pads: number[]) =>
  loadingPromiseFulfilled({
    spec: {
      version: 1,
      environment: { type: 'indoor' },
      settings: {},
      swarm: {
        drones: pads.map((pad) => ({
          type: 'generic',
          settings: {
            trajectory: {
              version: 1,
              points: [
                [0, [0, 0, pad], []],
                [3, [0, 0, 2], []],
                [6, [0, 0, pad], []],
              ],
            },
          },
        })),
      },
    } as unknown as Parameters<typeof loadingPromiseFulfilled>[0]['spec'],
    gdm: {
      showHash,
      generator: { name: 'test', version: '1' },
      certification: { status: 'pass' },
      drones: pads.map((_, index) => ({
        id: `d${index}`,
        gdmb: 'R0RNQg==',
        certified: true,
      })),
    },
  });

/**
 * A store with the slices the step reads, a loaded show, fresh heights and 0
 * entered as the stage height.
 */
export const createStore = () => {
  const sagas = createSagaMiddleware();
  const store = configureStore({
    reducer: combineReducers({
      dialogs: combineReducers({ prompt: promptReducer }),
      mission: missionReducer,
      rtls: rtlsReducer,
      rtlsSurvey: rtlsSurveyReducer,
      safety: safetyReducer,
      selection: selectionReducer,
      servers: serversReducer,
      settings: settingsReducer,
      show: showReducer,
      showHeight: showHeightReducer,
      uavs: uavsReducer,
      upload: uploadReducer,
      map: (state = {}) => state,
      features: (state = { byId: {}, order: [] }) => state,
    }),
    middleware: (defaults) =>
      defaults({ serializableCheck: false, immutableCheck: false }).concat(
        sagas
      ),
  });
  sagas.run(showHeightSaga);

  // the slices the step reads; the app's state has the others as well
  const state = () => store.getState() as unknown as RootState;
  const run = <R>(thunk: AppThunk<R>): R =>
    thunk(store.dispatch as AppDispatch, state, undefined);
  const { dispatch } = store;
  dispatch(addServerFeatures(readAnnouncedFeatures(['show_height_reference'])));
  dispatch(setEnvironmentType(EnvironmentType.INDOOR));
  dispatch(show(HASH, [0, 0, 0.5]));
  dispatch(_setMapping(['1', '2', '3']));
  dispatch(rtlsSurveyProfileLoaded({ cell: CELL, profile: PROFILE }));
  dispatch(setRtlsAnchors(surveyedAnchors()));
  dispatch(_averagingFinished(readingsAbove(0.07, 0.07, 0.57)));
  dispatch(_stageHeightChanged(0));
  return { dispatch, run, state, store };
};
