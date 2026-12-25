/**
 * @file Where the files of the hall are kept: in the browser's database, since
 * they are far too large for the state of the app.
 */

import localForage from 'localforage';

import type { Venue } from './types';

const store = localForage.createInstance({
  name: 'axio-control',
  storeName: 'venue-hall',
});

const keyOf = ({ revision }: Venue, path: string) => `${revision}/${path}`;

/** The browser did not keep the hall, mostly because its disk is full. */
export class HallStorageError extends Error {
  constructor(cause: unknown) {
    super('The hall could not be stored', { cause });
    this.name = 'HallStorageError';
  }
}

/**
 * Keeps the files of a hall in place of those of any other. Throws a
 * {@link HallStorageError} when there is no room for them.
 */
export const saveHall = async (
  venue: Venue,
  files: Map<string, ArrayBuffer>
): Promise<void> => {
  try {
    for (const [path, data] of files) {
      await store.setItem(keyOf(venue, path), data);
    }
  } catch (error) {
    throw new HallStorageError(error);
  }

  const kept = keyOf(venue, '');
  const old = (await store.keys()).filter((key) => !key.startsWith(kept));
  await Promise.all(old.map(async (key) => store.removeItem(key)));
};

export const forgetHalls = async (): Promise<void> => store.clear();

export const readHallFile = async (
  venue: Venue,
  path: string
): Promise<ArrayBuffer> => {
  const data = await store.getItem<ArrayBuffer>(keyOf(venue, path));
  if (data === null) {
    throw new Error(`The hall has no file ${path}`);
  }

  return data;
};
