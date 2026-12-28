import { beforeEach, expect, jest, test } from '@jest/globals';

import { HallStorageError, saveHall } from '~/features/venue-plan/hall-storage';

const mockSetItem = jest.fn<() => Promise<void>>();
const mockKeys = jest.fn<() => Promise<string[]>>();
const mockRemoveItem = jest.fn<(key: string) => Promise<void>>();

jest.mock('localforage', () => ({
  createInstance: () => ({
    setItem: async () => mockSetItem(),
    keys: async () => mockKeys(),
    removeItem: async (key: string) => mockRemoveItem(key),
  }),
}));

const venue = {
  id: 'hall',
  name: 'Hall',
  revision: 'new',
  hall: { model: 'hall.glb.gz', textures: [], exposure: 1 },
  stages: [],
};
const files = new Map([['hall.glb.gz', new ArrayBuffer(8)]]);

beforeEach(() => {
  jest.resetAllMocks();
});

test('keeps only the old hall when there is no room for the new one', async () => {
  mockSetItem.mockRejectedValue(new Error('disk full'));
  mockKeys
    .mockResolvedValueOnce(['old/hall.glb.gz'])
    .mockResolvedValue(['old/hall.glb.gz', 'new/hall.glb.gz']);
  await expect(saveHall(venue, files)).rejects.toThrow(HallStorageError);
  expect(mockRemoveItem.mock.calls).toEqual([['new/hall.glb.gz']]);
});

test('leaves a hall alone that is imported again without room', async () => {
  mockSetItem.mockRejectedValue(new Error('disk full'));
  mockKeys.mockResolvedValue(['new/hall.glb.gz']);
  await expect(saveHall(venue, files)).rejects.toThrow(HallStorageError);
  expect(mockRemoveItem).not.toHaveBeenCalled();
});

test('replaces the old hall', async () => {
  mockSetItem.mockResolvedValue();
  mockKeys.mockResolvedValue(['old/hall.glb.gz', 'new/hall.glb.gz']);
  await saveHall(venue, files);
  expect(mockRemoveItem.mock.calls).toEqual([['old/hall.glb.gz']]);
});
