import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import {
  declineShowHeight,
  openShowHeightDialogAndRead,
} from '~/features/show-height/actions';
import { metres } from '~/features/show-height/labels';
import {
  getShowHeightDecision,
  getShowHeightState,
  getUncheckedPads,
  isShowHeightUsed,
} from '~/features/show-height/selectors';
import type { StaleReason } from '~/features/show-height/slice';
import type { AppDispatch } from '~/store/reducers';

import { isUploadInProgress } from './selectors';
import { closeUploadDialog } from './slice';

const STALE_KEYS: Record<StaleReason, string> = {
  floor: 'showHeight.upload.staleFloor',
  show: 'showHeight.upload.staleShow',
  stage: 'showHeight.upload.staleStage',
  startedOver: 'showHeight.upload.startedOver',
  survey: 'showHeight.upload.staleSurvey',
};

/**
 * Says with which show height the upload runs. While none holds, the
 * operator either sets one or chooses to upload without.
 */
const ShowHeightUploadNotice = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const used = useSelector(isShowHeightUsed);
  const decision = useSelector(getShowHeightDecision);
  const { record, staleReason = 'show' } = useSelector(getShowHeightState);
  const unchecked = useSelector(getUncheckedPads);
  const uploading = useSelector(isUploadInProgress);

  if (!used) {
    return null;
  }

  const complete = decision === 'set' && unchecked.length === 0;
  const message = {
    set:
      record?.stageHeight === undefined
        ? t('showHeight.upload.setFromDrones')
        : t('showHeight.upload.set', { height: metres(record.stageHeight) }),
    stale: t(STALE_KEYS[staleReason]),
    unset: t('showHeight.upload.unset'),
    without: t('showHeight.upload.without'),
  }[decision];

  return (
    <Alert
      data-testid='upload-dialog.show-height'
      data-decision={decision}
      severity={complete ? 'success' : 'warning'}
      sx={{ mb: 2 }}
      action={
        !complete && (
          <>
            <Button
              color='inherit'
              data-testid='upload-dialog.set-show-height'
              disabled={uploading}
              size='small'
              onClick={() => {
                dispatch(closeUploadDialog());
                dispatch(openShowHeightDialogAndRead());
              }}
            >
              {t('showHeight.title')}
            </Button>
            {(decision === 'unset' || decision === 'stale') && (
              <Button
                color='inherit'
                data-testid='upload-dialog.without-show-height'
                disabled={uploading}
                size='small'
                onClick={() => dispatch(declineShowHeight())}
              >
                {t('showHeight.upload.decline')}
              </Button>
            )}
          </>
        )
      }
    >
      {message}
      {decision === 'set' && unchecked.length > 0 && (
        <div data-testid='upload-dialog.unchecked-pads'>
          {t('showHeight.upload.unchecked', {
            drones: unchecked.map(({ uavId }) => uavId).join(', '),
          })}
        </div>
      )}
    </Alert>
  );
};

export default ShowHeightUploadNotice;
