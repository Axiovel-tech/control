/**
 * @file The settings of the start time dialog and how the show takes them over.
 */

import { add, getUnixTime, startOfDay, startOfSecond } from 'date-fns';

import type { CommonClockId } from '~/features/clocks/types';
import { authorizeIfAndOnlyIfHasStartTime } from '~/features/show/actions';
import { confirmAuthorization } from '~/features/show/authorization';
import type { StartMethod } from '~/features/show/enums';
import {
  closeStartTimeDialog,
  setStartMethod,
  setStartTime,
  synchronizeShowSettings,
} from '~/features/show/slice';
import type { AppThunk } from '~/store/reducers';
import { parseDurationHMS } from '~/utils/parsing';

export enum LocalClockId {
  ABSOLUTE = '__local__',
  RELATIVE = '__local_relative__',
}

/* Not all clock IDs are allowed for the start time; here we explicitly
 * describe which ones are allowed. */
export type AllowedClockIdsForStartTime =
  | LocalClockId.ABSOLUTE
  | LocalClockId.RELATIVE
  | CommonClockId.MTC;

export type StartTimeFormValues = {
  authorizeWhenSettingStartTime: boolean;
  clock: AllowedClockIdsForStartTime;
  method: StartMethod;
  timeOnClock: string;
  utcDate: Date;
  utcTime: Date;
};

export function createDateTimeFromParts(date: Date, time: Date): Date {
  const result = startOfDay(date);
  result.setHours(time.getHours(), time.getMinutes(), time.getSeconds());
  return result;
}

/** The start time as entered, on the clock it is given for. */
const parseStartTime = ({
  clock,
  timeOnClock,
  utcDate,
  utcTime,
}: StartTimeFormValues): Parameters<typeof setStartTime>[0] => {
  if (clock === LocalClockId.ABSOLUTE) {
    /* Absolute start time formed from utcDate and utcTime */
    return {
      time: getUnixTime(createDateTimeFromParts(utcDate, utcTime)),
      clock: undefined,
    };
  }

  const parsedTime = parseDurationHMS(timeOnClock);
  if (clock === LocalClockId.RELATIVE) {
    /* Relative start time formed by adding timeOnClock to the current time */
    return {
      time: Number.isNaN(parsedTime)
        ? undefined
        : getUnixTime(startOfSecond(add(Date.now(), { seconds: parsedTime }))),
      clock: undefined,
    };
  }

  /* Server clock based start time formed by parsing timeOnClock */
  return { time: Number.isNaN(parsedTime) ? undefined : parsedTime, clock };
};

/**
 * Takes over the settings of the form. Changes nothing and leaves the dialog
 * open when they would authorize the start and the operator then does not.
 */
export const updateStartSettings =
  (values: StartTimeFormValues): AppThunk<Promise<void>> =>
  async (dispatch) => {
    const { authorizeWhenSettingStartTime, method } = values;
    if (
      authorizeWhenSettingStartTime &&
      parseStartTime(values).time !== undefined &&
      !(await dispatch(confirmAuthorization()))
    ) {
      return;
    }

    dispatch(setStartMethod(method));
    // a relative time counts from now, not from before the question
    dispatch(setStartTime(parseStartTime(values)));
    if (authorizeWhenSettingStartTime) {
      dispatch(authorizeIfAndOnlyIfHasStartTime());
    }
    dispatch(synchronizeShowSettings('toServer'));
    dispatch(closeStartTimeDialog({ authorizeWhenSettingStartTime }));
  };
