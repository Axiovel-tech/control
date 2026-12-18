/**
 * @file Model objects and classes related to the settings of the app.
 */

import type { TranslateFn } from '~/i18n/types';

export enum CoordinateFormat {
  DEGREES = 'd',
  DEGREES_MINUTES = 'dm',
  DEGREES_MINUTES_SECONDS = 'dms',
  SIGNED_DEGREES = '-d',
  SIGNED_DEGREES_MINUTES = '-dm',
  SIGNED_DEGREES_MINUTES_SECONDS = '-dms',
}

const coordinateFormatDescriptions = {
  [CoordinateFormat.DEGREES]: 'Decimal degrees',
  [CoordinateFormat.DEGREES_MINUTES]: 'Degrees and minutes',
  [CoordinateFormat.DEGREES_MINUTES_SECONDS]: 'Degrees, minutes and seconds',
  [CoordinateFormat.SIGNED_DEGREES]: 'Decimal degrees (signed)',
  [CoordinateFormat.SIGNED_DEGREES_MINUTES]: 'Degrees and minutes (signed)',
  [CoordinateFormat.SIGNED_DEGREES_MINUTES_SECONDS]:
    'Degrees, minutes and seconds (signed)',
};

export const describeCoordinateFormat = (
  format: CoordinateFormat,
  t: TranslateFn | undefined = undefined
): string => {
  const description = coordinateFormatDescriptions[format] || 'Unknown format';
  return t ? t(`coordinateFormat.${format}`, description) : description;
};

export enum BatteryDisplayStyle {
  VOLTAGE = 'voltage',
  PERCENTAGE = 'percentage',
  FORCED_PERCENTAGE = 'forcedPercentage',
}

const batteryDisplayStyleDescriptions = {
  [BatteryDisplayStyle.VOLTAGE]: 'Prefer voltage',
  [BatteryDisplayStyle.PERCENTAGE]:
    'Prefer percentage and show voltage if unknown',
  [BatteryDisplayStyle.FORCED_PERCENTAGE]:
    'Prefer percentage and estimate it from voltage if needed',
};

export const describeBatteryDisplayStyle = (
  style: BatteryDisplayStyle,
  t: TranslateFn | undefined = undefined
): string => {
  const description = batteryDisplayStyleDescriptions[style] || 'Unknown style';
  return t ? t(`batteryDisplayStyle.${style}`, description) : description;
};
