import { webcrypto } from 'node:crypto';

import { beforeAll, describe, expect, test } from '@jest/globals';

import reducer, {
  retrieveDownloadedLog,
  storeDownloadedLog,
} from '~/features/uavs/log-download';
import { FlightLogKind } from '~/model/enums';
import type { AppDispatch, RootState } from '~/store/reducers';

const createLog = (id: string, body: string) => ({
  id,
  kind: FlightLogKind.ARDUPILOT,
  body,
});

describe('downloaded flight logs', () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, 'window', {
      value: { crypto: webcrypto },
      configurable: true,
    });
  });

  test('each log keeps its own contents after another one is downloaded', async () => {
    let logDownload = reducer(undefined, { type: 'init' });
    const dispatch = ((action: Parameters<typeof reducer>[1]) => {
      logDownload = reducer(logDownload, action);
    }) as AppDispatch;

    const first = createLog('1', 'Zmlyc3Q=');
    const second = createLog('2', 'c2Vjb25k');
    await storeDownloadedLog('05', '1', first)(dispatch);
    await storeDownloadedLog('05', '2', second)(dispatch);

    const state = { logDownload } as RootState;
    expect(retrieveDownloadedLog('05', '1')(state)).toEqual(first);
    expect(retrieveDownloadedLog('05', '2')(state)).toEqual(second);
  });
});
