/**
 * @file The cell settings as Control sees them: the server's `cellSettings`
 * (derived from the `cellcfg` code every device reports running) and the
 * X-RTLS-CELL request. What must match across a cell is the firmware's: see
 * rtls-link-zephyr `docs/reference/uwb-ranging.md`, "Cell settings".
 */

import type MessageHub from '~/flockwave/messages';
import { type Message, type MessageBody } from '~/flockwave/types';

import { type AnyRecord, isRecord, toNumber, toText } from './wire-values';

/** The ranging-rate presets the server applies (Hz). */
export const RTLS_RATE_PRESETS = [33, 50, 83] as const;

/**
 * The anchors' TX gain index range (the firmware's UWB_TX_GAIN). The index is
 * inverted: 0 is the strongest level, and 57 the weakest one the firmware takes.
 */
export const RTLS_TX_GAIN_MIN = 0;
export const RTLS_TX_GAIN_MAX = 57;

/** A device's state against A0's settings. */
export type RtlsCellState = 'ok' | 'differ' | 'unknown';

/** The cell's settings, as A0 runs them, and who does not run them. */
export type RtlsCellSettings = {
  /** The preset of A0's block; `undefined` for any other block. */
  rateHz?: number;
  blockMs?: number;
  txGain?: number;
  /** A0's system id; `undefined` while no initiator is online. */
  reference?: string;
  /** B's system id, the second initiator; `undefined` for none. */
  secondInitiator?: string;
  /**
   * B's MAC as A0 stores it, 0 for none; `undefined` while A0's is not
   * read, and from a server that does not report it.
   */
  secondInitiatorMac?: number;
  differ: string[];
  unknown: string[];
};

const toIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id) => toNumber(id) !== undefined).map(String)
    : [];

const CELL_STATES: readonly RtlsCellState[] = ['ok', 'differ', 'unknown'];

/** A device entry's `cellSettings`; `undefined` when absent or unknown. */
export const mapCellState = (value: unknown): RtlsCellState | undefined =>
  CELL_STATES.find((state) => state === value);

/**
 * Maps the server's `cellSettings`; `undefined` for a server without them,
 * whose clients show no cell-settings UI.
 */
export function mapCellSettings(value: unknown): RtlsCellSettings | undefined {
  if (!isRecord(value) || !Array.isArray(value.differ)) {
    return undefined;
  }
  const reference = toNumber(value.reference);
  const second = toNumber(value.secondInitiator);
  return {
    rateHz: toNumber(value.rateHz),
    blockMs: toNumber(value.blockMs),
    txGain: toNumber(value.txGain),
    reference: reference === undefined ? undefined : String(reference),
    secondInitiator: second === undefined ? undefined : String(second),
    secondInitiatorMac: toNumber(value.secondInitiatorMac),
    differ: toIds(value.differ),
    unknown: toIds(value.unknown),
  };
}

/** A device that refused the write or did not answer. */
export type RtlsCellFailure = { id: string; detail: string };

/** What Apply sends: only what the operator changed. */
export type RtlsCellTarget = { rateHz?: number; txGain?: number };

/** Outcome of an apply. */
export type RtlsCellResult = {
  result: 'applied' | 'incomplete' | 'refused' | 'unknown';
  /** Why the server refused, or why not every device took the change. */
  reason?: string;
  failures: RtlsCellFailure[];
};

const CELL_RESULTS = ['applied', 'incomplete', 'refused'] as const;

/**
 * The server's worst case: a 2 s role read, then the tags' write, then an
 * anchor's two, each up to 5 s plus a 1 s late-ack grace.
 */
const APPLY_TIMEOUT_S = 30;

/** The devices whose entry carries a `detail`: a failed write. */
const mapFailures = (value: unknown): RtlsCellFailure[] =>
  isRecord(value)
    ? Object.entries(value).flatMap(([id, entry]) => {
        const detail = isRecord(entry) ? toText(entry.detail) : undefined;
        return detail === undefined ? [] : [{ id, detail }];
      })
    : [];

/**
 * The fields the operator changed in the form since it opened; a field left
 * as it opened (a custom rate, an unread TX level, a value another client
 * changed meanwhile) is not sent, so the server keeps A0's value for it.
 */
export const changedCellTarget = (
  opened: RtlsCellTarget,
  form: RtlsCellTarget
): RtlsCellTarget => ({
  ...(form.rateHz !== undefined && form.rateHz !== opened.rateHz
    ? { rateHz: form.rateHz }
    : {}),
  ...(form.txGain !== undefined && form.txGain !== opened.txGain
    ? { txGain: form.txGain }
    : {}),
});

/**
 * The i18n key of why Apply is unavailable now; `undefined` when it is. The
 * server refuses the rest (an authorized show) with its own reason.
 */
export const cellApplyRefusalKey = ({
  lockedCount,
  armedCount,
  anyOnline,
}: {
  lockedCount: number;
  /** An armed tag refuses, and then no anchor is written. */
  armedCount: number;
  anyOnline: boolean;
}): string | undefined =>
  lockedCount > 0
    ? 'rtlsCellSettings.unlockFirst'
    : armedCount > 0
      ? 'rtlsCellSettings.disarmFirst'
      : anyOnline
        ? undefined
        : 'rtlsCellSettings.noDevices';

/**
 * Applies the cell settings (X-RTLS-CELL). Only a NAK (an invalid request, a
 * server without the feature) rejects, with its reason.
 */
export async function sendRtlsCell(
  hub: MessageHub,
  target: RtlsCellTarget
): Promise<RtlsCellResult> {
  const response: Message<MessageBody & AnyRecord> = await hub.sendMessage(
    { type: 'X-RTLS-CELL', ...target },
    { timeout: APPLY_TIMEOUT_S }
  );
  const body = response.body;
  if (body?.type !== 'X-RTLS-CELL') {
    throw new Error(
      toText(body?.reason) ??
        `Unexpected response to X-RTLS-CELL (${String(body?.type)})`
    );
  }
  return {
    result: CELL_RESULTS.find((value) => value === body.result) ?? 'unknown',
    reason: toText(body.reason),
    failures: mapFailures(body.results),
  };
}
