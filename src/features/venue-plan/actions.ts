import type { AppThunk } from '~/store/reducers';

import { forgetHalls, saveHall } from './hall-storage';
import { isVenuePackage, parseVenuePackage } from './package-file';
import { parseVenuePlan } from './plan-file';
import { loadVenue, loadVenuePlan, removeVenuePlan } from './slice';

/**
 * Loads a venue from a file: a package with a 3D hall, or a plan alone.
 * Rejects when the file cannot be read, and leaves the current venue then.
 */
export const importVenueFile =
  (file: File): AppThunk<Promise<void>> =>
  async (dispatch) => {
    const data = await file.arrayBuffer();
    if (isVenuePackage(data)) {
      const { venue, plan, files } = await parseVenuePackage(data);
      await saveHall(venue, files);
      dispatch(loadVenue({ venue, plan }));
    } else {
      dispatch(loadVenuePlan(parseVenuePlan(new TextDecoder().decode(data))));
      await forgetHalls();
    }
  };

export const removeVenue = (): AppThunk<Promise<void>> => async (dispatch) => {
  dispatch(removeVenuePlan());
  await forgetHalls();
};
