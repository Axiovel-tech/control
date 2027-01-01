/**
 * @file The dialog of the "Set show height" step: the drones where they
 * stand against the hall floor, the planned stage and their planned pads.
 */

import Refresh from '@mui/icons-material/Refresh';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import {
  DraggableDialog,
  SmallProgressIndicator,
} from '@skybrush/mui-components';

import {
  changeStageHeight,
  confirmShowHeight,
  readPadHeights,
  startShowHeightOver,
} from '~/features/show-height/actions';
import {
  MAX_PAD_OFFSET_M,
  MAX_STAGE_HEIGHT_M,
} from '~/features/show-height/constants';
import {
  canBeUploaded,
  isAlarming,
  needsConfirmation,
} from '~/features/show-height/evaluate';
import { centimetres } from '~/features/show-height/labels';
import {
  getHeldShowHeight,
  getPlannedPads,
  getShowHeightDraft,
  getShowHeightState,
  getSurveyHeights,
} from '~/features/show-height/selectors';
import { closeShowHeightDialog } from '~/features/show-height/slice';
import { isUploadInProgress } from '~/features/upload/selectors';
import type { AppDispatch } from '~/store/reducers';

import {
  DroneHeightList,
  HeightNotices,
  UnreadDrones,
} from './ShowHeightNotices';
import ShowHeightSideView from './ShowHeightSideView';

const parseStageHeight = (text: string): number | undefined => {
  const value = text.trim() === '' ? NaN : Number(text.replace(',', '.'));
  return value >= 0 && value <= MAX_STAGE_HEIGHT_M ? value : undefined;
};

type StageHeightFieldProps = {
  disabled: boolean;
  /** What the operator typed; `undefined` while the drones give the height. */
  text: string | undefined;
  /** What to show then, and whether it is still open. */
  measured: number | undefined;
  isOpen: boolean;
  onChange: (text: string | undefined) => void;
};

const StageHeightField = ({
  disabled,
  text,
  measured,
  isOpen,
  onChange,
}: StageHeightFieldProps) => {
  const { t } = useTranslation();
  return (
    <TextField
      disabled={disabled}
      error={text !== undefined && parseStageHeight(text) === undefined}
      helperText={
        isOpen && text === undefined && measured !== undefined
          ? t('showHeight.stageFromDrones')
          : undefined
      }
      label={t('showHeight.stageHeight')}
      size='small'
      slotProps={{
        htmlInput: {
          'data-testid': 'show-height-dialog.stage-height',
          inputMode: 'decimal',
        },
        input: {
          endAdornment: <InputAdornment position='end'>m</InputAdornment>,
        },
      }}
      sx={{ width: 220 }}
      value={text ?? measured?.toFixed(2) ?? ''}
      variant='filled'
      onBlur={() => {
        if (text?.trim() === '') {
          onChange(undefined);
        }
      }}
      onChange={(event) => onChange(event.target.value)}
    />
  );
};

const ShowHeightForm = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const { averagingSince, stageHeight } = useSelector(getShowHeightState);
  const pads = useSelector(getPlannedPads);
  const evaluation = useSelector(getShowHeightDraft);
  const survey = useSelector(getSurveyHeights);
  const held = useSelector(getHeldShowHeight) !== undefined;
  const uploading = useSelector(isUploadInProgress);
  const [text, setText] = useState(
    stageHeight === undefined ? undefined : String(stageHeight)
  );
  // an acknowledgement is for the very readings on screen
  const [acknowledged, setAcknowledged] = useState<unknown>();

  const averaging = averagingSince !== undefined;
  const uploadable = evaluation !== undefined && canBeUploaded(evaluation);
  const strong = uploadable && needsConfirmation(evaluation.notices);
  const canConfirm =
    uploadable &&
    !averaging &&
    !uploading &&
    (text === undefined || parseStageHeight(text) !== undefined) &&
    (!strong || acknowledged === evaluation);

  const onStageHeightChanged = (value: string | undefined) => {
    setText(value);
    const height = parseStageHeight(value ?? '');
    if (height !== undefined || !value?.trim()) {
      dispatch(changeStageHeight(height));
    }
  };

  const onConfirm = () => {
    dispatch(confirmShowHeight());
    dispatch(closeShowHeightDialog());
  };

  return (
    <>
      <DialogContent
        sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pt: 1 }}>
          <StageHeightField
            disabled={uploading || survey.floor === undefined}
            text={text}
            measured={evaluation?.stageHeight}
            isOpen={!held}
            onChange={onStageHeightChanged}
          />
          <Button
            data-testid='show-height-dialog.read-again'
            disabled={averaging}
            startIcon={<Refresh />}
            onClick={() => void dispatch(readPadHeights())}
          >
            {t('showHeight.readAgain')}
          </Button>
          <SmallProgressIndicator
            label={t('showHeight.averaging')}
            visible={averaging}
          />
        </Box>

        <Box
          sx={{ opacity: averaging && evaluation !== undefined ? 0.5 : 1 }}
          data-testid='show-height-dialog.result'
          data-averaging={averaging}
        >
          <ShowHeightSideView
            pads={pads}
            evaluation={evaluation}
            stageHeight={
              survey.floor === undefined
                ? undefined
                : (evaluation?.stageHeight ?? stageHeight ?? 0)
            }
          />
        </Box>

        {evaluation ? (
          <>
            <HeightNotices
              notices={evaluation.notices.filter(
                ({ level }) => level === 'strong'
              )}
            />
            {uploadable ? (
              <DroneHeightList drones={evaluation.drones} />
            ) : (
              <Alert
                severity='error'
                data-testid='show-height-dialog.impossible'
              >
                {t('showHeight.tooFar', { cm: centimetres(MAX_PAD_OFFSET_M) })}
              </Alert>
            )}
            <HeightNotices
              notices={evaluation.notices.filter(
                ({ level }) => level !== 'strong'
              )}
            />
            <UnreadDrones drones={evaluation.unread} />
          </>
        ) : (
          !averaging && (
            <Alert severity='error' data-testid='show-height-dialog.impossible'>
              {t(
                survey.planar
                  ? 'showHeight.noFloor.planar'
                  : 'showHeight.noReadings'
              )}
            </Alert>
          )
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5, gap: 1 }}>
        <Box sx={{ flex: 1 }}>
          {uploading ? (
            <Typography variant='body2' color='warning.main'>
              {t('showHeight.uploading')}
            </Typography>
          ) : (
            strong && (
              <FormControlLabel
                control={
                  <Checkbox
                    checked={acknowledged === evaluation}
                    data-testid='show-height-dialog.acknowledge'
                    disabled={averaging}
                    onChange={(_event, checked) =>
                      setAcknowledged(checked ? evaluation : undefined)
                    }
                  />
                }
                label={t('showHeight.acknowledge')}
              />
            )
          )}
        </Box>
        {held && (
          <Button
            data-testid='show-height-dialog.start-over'
            disabled={uploading}
            onClick={() => dispatch(startShowHeightOver())}
          >
            {t('showHeight.startOver')}
          </Button>
        )}
        <Button onClick={() => dispatch(closeShowHeightDialog())}>
          {t('general.action.close')}
        </Button>
        <Button
          color={
            strong && evaluation.notices.some(isAlarming) ? 'error' : 'primary'
          }
          data-testid='show-height-dialog.confirm'
          disabled={!canConfirm}
          variant='contained'
          onClick={onConfirm}
        >
          {t(held ? 'showHeight.confirmDrones' : 'showHeight.confirm')}
        </Button>
      </DialogActions>
    </>
  );
};

const ShowHeightDialog = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const { dialogOpen } = useSelector(getShowHeightState);
  return (
    <DraggableDialog
      fullWidth
      open={dialogOpen}
      maxWidth='md'
      slotProps={{ paper: { 'data-testid': 'show-height-dialog.dialog' } }}
      title={t('showHeight.title')}
      onClose={() => dispatch(closeShowHeightDialog())}
    >
      <ShowHeightForm />
    </DraggableDialog>
  );
};

export default ShowHeightDialog;
