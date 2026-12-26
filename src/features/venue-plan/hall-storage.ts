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

const removeKeys = async (isUnwanted: (key: string) => boolean) => {
  const unwanted = (await store.keys()).filter(isUnwanted);
  await Promise.all(unwanted.map(async (key) => store.removeItem(key)));
};

/**
 * Keeps the files of a hall in place of those of any other. When there is no
 * room for them it leaves none behind and throws a {@link HallStorageError}.
 */
export const saveHall = async (
  venue: Venue,
  files: Map<string, ArrayBuffer>
): Promise<void> => {
  const kept = keyOf(venue, '');
  let isStored = true;
  try {
    isStored = (await store.keys()).some((key) => key.startsWith(kept));
    // together: one by one, each would wait for a frame of the 3D view
    const writes = await Promise.allSettled(
      [...files].map(async ([path, data]) =>
        store.setItem(keyOf(venue, path), data)
      )
    );
    const failed = writes.find((write) => write.status === 'rejected');
    if (failed) {
      throw failed.reason;
    }
  } catch (error) {
    if (!isStored) {
      await removeKeys((key) => key.startsWith(kept));
    }

    throw new HallStorageError(error);
  }

  await removeKeys((key) => !key.startsWith(kept));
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
