import isEqual from 'lodash-es/isEqual';

import type { RtlsSurveyProfile } from '~/features/rtls/survey-profile';
import { getLoadedSurveyProfile } from '~/features/rtls/survey-profile-selectors';
import type { AppThunk } from '~/store/reducers';

import { loadLayout } from './anchor-layout';
import { forgetHalls, saveHall } from './hall-storage';
import { isVenuePackage, parseLayout, parseVenuePackage } from './package-file';
import { parseVenuePlan } from './plan-file';
import { loadVenue, loadVenuePlan, removeVenuePlan } from './slice';

/** Loads the layout of a file, unless it is the one in use. */
const loadLayoutOfFile =
  (layout: RtlsSurveyProfile): AppThunk =>
  (dispatch, getState) => {
    if (!isEqual(getLoadedSurveyProfile(getState()), layout)) {
      dispatch(loadLayout(layout));
    }
  };

/** Loads an anchor layout alone. Rejects when the file cannot be read. */
export const importLayoutFile =
  (file: File): AppThunk<Promise<void>> =>
  async (dispatch) => {
    dispatch(loadLayoutOfFile(parseLayout(await file.text(), file.name)));
  };

/**
 * Loads a venue from a file: a package with a 3D hall, or a plan alone.
 * Rejects when the file cannot be read, and leaves the current venue then.
 */
export const importVenueFile =
  (file: File): AppThunk<Promise<void>> =>
  async (dispatch) => {
    const data = await file.arrayBuffer();
    if (isVenuePackage(data)) {
      const { venue, plan, layout, files } = await parseVenuePackage(data);
      await saveHall(venue, files);
      dispatch(loadVenue({ venue, plan }));
      if (layout) {
        dispatch(loadLayoutOfFile(layout));
      }
    } else {
      dispatch(loadVenuePlan(parseVenuePlan(new TextDecoder().decode(data))));
      await forgetHalls();
    }
  };

export const removeVenue = (): AppThunk<Promise<void>> => async (dispatch) => {
  dispatch(removeVenuePlan());
  await forgetHalls();
};
