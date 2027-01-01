import { type ShowAudioStatus, type ShowAudioSyncState } from './types';

/**
 * Whether the operator can stop the music of the server: while it plays or is
 * armed, and as long as a track is scheduled for a show start, which includes
 * the time after the music is committed to the show but not armed yet. Not
 * once an operator stop holds for that start. A running test can always be
 * stopped.
 */
export const canStopMusic = (server?: ShowAudioStatus): boolean =>
  server?.test === true ||
  server?.state === 'armed' ||
  server?.state === 'playing' ||
  (server?.state !== 'stopped' &&
    Boolean(server?.track && server.startTime !== null));

/**
 * Whether the operator can test the audio output of the server: not while a
 * show start is set, unless its music has finished, nor while the music of the
 * loaded show is on its way to the server, which would end the test.
 */
export const canTestMusic = (
  server: ShowAudioStatus | undefined,
  sync: ShowAudioSyncState
): boolean =>
  server !== undefined &&
  !server.test &&
  (server.startTime === null || server.state === 'finished') &&
  sync.status !== 'checking' &&
  sync.status !== 'uploading';

/**
 * Applies an edited playback offset and returns the text the offset field
 * shows afterwards: the new value if the server accepted it, otherwise the
 * value the server confirmed last.
 */
export async function applyOffsetDraft(
  draft: string,
  confirmedOffsetMs: () => number,
  apply: (offsetMs: number) => Promise<boolean>
): Promise<string> {
  const offsetMs = Number(draft);
  if (
    draft.trim() === '' ||
    !Number.isInteger(offsetMs) ||
    offsetMs === confirmedOffsetMs()
  ) {
    return String(confirmedOffsetMs());
  }

  return (await apply(offsetMs))
    ? String(offsetMs)
    : String(confirmedOffsetMs());
}
