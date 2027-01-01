/**
 * @file What the show height dialog says in words: the drones, those outside
 * their margin first, and the notices about the stage and the anchors.
 */

import Alert, { type AlertColor } from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { PAD_CHECK_M, PAD_MARGIN_M } from '~/features/show-height/constants';
import {
  type DroneHeight,
  type HeightNotice,
  isAlarming,
  type UnreadDrone,
} from '~/features/show-height/evaluate';
import type { NoFloorReason } from '~/features/show-height/floor';
import {
  centimetres,
  metres,
  signedCentimetres,
} from '~/features/show-height/labels';
import type { NoReadingReason } from '~/features/show-height/reading';

const severityOf = (notice: HeightNotice): AlertColor =>
  isAlarming(notice)
    ? 'error'
    : notice.level === 'info'
      ? 'success'
      : 'warning';

const NO_FLOOR_KEYS: Record<NoFloorReason, string> = {
  noOrigin: 'showHeight.noFloor.noOrigin',
  noProfile: 'showHeight.noFloor.noProfile',
  noSurvey: 'showHeight.noFloor.noSurvey',
  otherAnchors: 'showHeight.noFloor.otherAnchors',
  planar: 'showHeight.noFloor.planar',
};

const MISSING_KEYS: Record<NoReadingReason, string> = {
  armed: 'showHeight.missing.armed',
  asleep: 'showHeight.missing.asleep',
  moving: 'showHeight.missing.moving',
  noHeight: 'showHeight.missing.noHeight',
  offline: 'showHeight.missing.offline',
};

const describeCommonOffset = (offset: number, t: TFunction): string => {
  const cm = centimetres(offset);
  return cm === 0
    ? t('showHeight.stage.asPlanned')
    : t(offset > 0 ? 'showHeight.stage.higher' : 'showHeight.stage.lower', {
        cm,
      });
};

const describeNotice = (notice: HeightNotice, t: TFunction): string => {
  switch (notice.kind) {
    case 'noFloor':
      return t(NO_FLOOR_KEYS[notice.reason]);
    case 'commonOffset':
      return describeCommonOffset(notice.offset, t);
    case 'stageMeasured':
      return t('showHeight.stage.measured', {
        cm: centimetres(notice.stageHeight),
      });
    case 'lowClearance':
      return t('showHeight.lowClearance', {
        cm: Math.round(notice.clearance * 100),
      });
    case 'groupsDiffer':
      return t('showHeight.groupsDiffer', {
        cm: centimetres(notice.difference),
      });
    case 'groupSpread':
      return t('showHeight.groupSpread', {
        pad: metres(notice.pad),
        cm: centimetres(notice.difference),
      });
    case 'fewRead':
      return t('showHeight.fewRead', {
        read: notice.read,
        total: notice.total,
      });
    case 'twoHeights':
      return t('showHeight.twoHeights', {
        cm: centimetres(notice.difference),
        low: notice.low.join(', '),
        high: notice.high.join(', '),
      });
    case 'singleDrone':
      return t('showHeight.singleDrone');
    case 'tiersDiffer':
      return t('showHeight.tiersDiffer');
  }
};

export const HeightNotices = ({ notices }: { notices: HeightNotice[] }) => {
  const { t } = useTranslation();
  return notices.map((notice) => (
    <Alert
      key={notice.kind}
      data-testid='show-height-dialog.notice'
      data-kind={notice.kind}
      data-level={notice.level}
      severity={severityOf(notice)}
    >
      {describeNotice(notice, t)}
      {notice.kind === 'commonOffset' && notice.level !== 'info' && (
        <Typography variant='body2'>{t('showHeight.stage.measure')}</Typography>
      )}
    </Alert>
  ));
};

const describeOff = (
  { error, offset, outside }: DroneHeight,
  t: TFunction
): string =>
  !outside || Math.abs(error) > PAD_MARGIN_M
    ? t(error > 0 ? 'showHeight.drone.tooHigh' : 'showHeight.drone.tooLow', {
        cm: centimetres(error),
      })
    : t('showHeight.drone.farFromPlan', { cm: centimetres(offset) });

/** The drones that stand wrong, one line each. */
const DronesOff = ({ drones }: { drones: DroneHeight[] }) => {
  const { t } = useTranslation();
  return (
    <Box
      component='ul'
      sx={{ m: 0, pl: 2.5, maxHeight: 120, overflowY: 'auto' }}
    >
      {drones.map((drone) => (
        <li
          key={drone.uavId}
          data-testid='show-height-dialog.drone'
          data-uav={drone.uavId}
          data-outside={drone.outside}
        >
          {t('showHeight.drone.row', {
            drone: drone.uavId,
            pad: metres(drone.pad),
            problem: describeOff(drone, t),
          })}
        </li>
      ))}
    </Box>
  );
};

/**
 * Every drone with its own error: those outside their margin first, then those
 * to be checked.
 */
export const DroneHeightList = ({ drones }: { drones: DroneHeight[] }) => {
  const { t } = useTranslation();
  const outside = drones.filter((drone) => drone.outside);
  const toCheck = drones.filter((drone) => drone.toCheck);
  const inside = drones.filter((drone) => !drone.outside && !drone.toCheck);
  const margin = centimetres(PAD_CHECK_M);
  return (
    <>
      {outside.length > 0 && (
        <Alert severity='error' data-testid='show-height-dialog.outside'>
          {t('showHeight.drone.outside', {
            count: outside.length,
            margin: centimetres(PAD_MARGIN_M),
          })}
          <DronesOff drones={outside} />
          {t('showHeight.drone.outsideAction', { count: outside.length })}
        </Alert>
      )}
      {toCheck.length > 0 && (
        <Alert severity='warning' data-testid='show-height-dialog.to-check'>
          {t('showHeight.drone.toCheck', { count: toCheck.length, margin })}
          <DronesOff drones={toCheck} />
          {t('showHeight.drone.toCheckAction', { count: toCheck.length })}
        </Alert>
      )}
      {inside.length > 0 && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            columnGap: 2,
            px: 2,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <Typography variant='body2' color='textSecondary'>
            {t('showHeight.drone.inside', { count: inside.length, margin })}
          </Typography>
          {inside.map(({ uavId, error }) => (
            <Typography
              key={uavId}
              variant='body2'
              data-testid='show-height-dialog.drone'
              data-uav={uavId}
              data-outside='false'
            >
              {t('showHeight.drone.error', {
                drone: uavId,
                cm: signedCentimetres(error),
              })}
            </Typography>
          ))}
        </Box>
      )}
    </>
  );
};

export const UnreadDrones = ({ drones }: { drones: UnreadDrone[] }) => {
  const { t } = useTranslation();
  return drones.length === 0 ? null : (
    <Alert severity='warning' data-testid='show-height-dialog.unread'>
      {t('showHeight.missing.title', {
        drones: drones
          .map(({ uavId, missing }) =>
            t(MISSING_KEYS[missing], { drone: uavId })
          )
          .join(', '),
      })}
    </Alert>
  );
};
