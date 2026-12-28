import { showNotification } from '~/features/snackbar/actions';
import type { AppDispatch, RootState } from '~/store/reducers';

import { setDeveloperMode } from './slice';
import { isDeveloperModeEnabled } from './selectors';

export const toggleDeveloperMode =
  () =>
  (dispatch: AppDispatch, getState: () => RootState): void => {
    dispatch(setDeveloperMode(!isDeveloperModeEnabled(getState())));
    if (isDeveloperModeEnabled(getState())) {
      showNotification('Developer mode is enabled');
    } else {
      showNotification('Developer mode is disabled');
    }
  };
