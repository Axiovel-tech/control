import {
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';

jest.mock('~/error-handling', () => ({
  errorToString: String,
  handleError: jest.fn(),
}));

import MessageHub, { type ProgressStatus } from '~/flockwave/messages';

const RECEIPT = 'receipt';
const TIMEOUT = 10;

type SentMessage = { id: string; body: { type: string; ids?: string[] } };

describe('timeout of an asynchronous operation', () => {
  let hub: MessageHub;
  let sent: SentMessage[];
  let statuses: ProgressStatus[];
  let outcome: string;

  const receive = (body: Record<string, unknown>, refs?: string) => {
    hub.processIncomingMessage({
      '$fw.version': '1.0',
      id: 'incoming',
      body,
      ...(refs ? { refs } : {}),
    } as Parameters<MessageHub['processIncomingMessage']>[0]);
  };

  const sentTypes = () => sent.map(({ body }) => body.type);

  const elapse = (seconds: number) =>
    jest.advanceTimersByTimeAsync(seconds * 1000);

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    sent = [];
    statuses = [];
    outcome = 'pending';
    hub = new MessageHub(undefined);
    hub.emitter = (_event: string, message: unknown) => {
      sent.push(message as SentMessage);
    };

    hub
      .sendCommandRequest(
        { uavId: '01', command: 'calib' },
        {
          timeout: TIMEOUT,
          onProgress(status: ProgressStatus) {
            statuses.push(status);
          },
        }
      )
      .then(
        () => {
          outcome = 'finished';
        },
        () => {
          outcome = 'failed';
        }
      );
    await elapse(0);
    receive({ type: 'OBJ-CMD', receipt: { '01': RECEIPT } }, sent[0]!.id);
    await elapse(0);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('an operation that stalls after some progress is cancelled on the server', async () => {
    receive({ type: 'ASYNC-ST', id: RECEIPT, progress: { percentage: 30 } });
    await elapse(TIMEOUT + 1);

    expect(outcome).toBe('failed');
    expect(sentTypes()).toEqual(['OBJ-CMD', 'ASYNC-CANCEL']);
    expect(sent[1]!.body.ids).toEqual([RECEIPT]);
  });

  test('an operation that waits for the user times out only after it is resumed', async () => {
    receive({ type: 'ASYNC-ST', id: RECEIPT, suspended: true });
    await elapse(10 * TIMEOUT);
    expect(outcome).toBe('pending');

    void statuses[0]!.resume!(undefined).catch(() => {});
    await elapse(TIMEOUT + 1);
    expect(outcome).toBe('failed');
    expect(sentTypes()).toEqual(['OBJ-CMD', 'ASYNC-RESUME', 'ASYNC-CANCEL']);
  });

  test('an operation that ends while it waits for the user is not cancelled later', async () => {
    receive({ type: 'ASYNC-ST', id: RECEIPT, suspended: true });
    receive({ type: 'ASYNC-RESP', id: RECEIPT, result: true });
    await elapse(0);
    expect(outcome).toBe('finished');

    void statuses[0]!.resume!(undefined).catch(() => {});
    await elapse(TIMEOUT + 1);
    expect(sentTypes()).toEqual(['OBJ-CMD', 'ASYNC-RESUME']);
  });
});
