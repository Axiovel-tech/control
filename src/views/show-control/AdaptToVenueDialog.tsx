/**
 * @file The dialog of the "Adapt to venue" step. It previews how the show is
 * moved onto the drones; nothing changes until the operator applies it.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { DraggableDialog, FormHeader } from '@skybrush/mui-components';

import { adaptShowToVenue } from '~/features/auto-fit/actions';
import {
  findBestOrientation,
  getWorstPad,
  isSameFittingProblem,
  placeShow,
  withoutDrones,
} from '~/features/auto-fit/placement';
import { getShowCoordinateSystemFittingProblemFromState } from '~/features/auto-fit/selectors';
import type { ShowPlacement } from '~/features/auto-fit/types';
import { AltitudeReference } from '~/features/show/constants';
import { normalizeShowOrientation } from '~/features/show/orientation';
import {
  getOutdoorShowAltitudeReference,
  getOutdoorShowOrientation,
  getOutdoorShowToWorldCoordinateSystemTransformationObject,
} from '~/features/show/selectors';
import { closeAdaptToVenueDialog } from '~/features/show/slice';
import { getAverageAMSLOfActiveUAVs } from '~/features/uavs/selectors';
import type UAV from '~/model/uav';
import { useAppDispatch } from '~/store/hooks';
import type { RootState } from '~/store/reducers';
import { formatDistance } from '~/utils/formatting';
import { getCentroid } from '~/utils/math';

import AdaptToVenuePreview, { PadLegend } from './AdaptToVenuePreview';

type Rotation = 'none' | 'best' | 'custom';

const parseOrientation = (text: string): number | undefined => {
  const value = text.trim() === '' ? NaN : Number(text.replace(',', '.'));
  return Number.isFinite(value)
    ? Number(normalizeShowOrientation(value))
    : undefined;
};

type RotationOptionProps = Readonly<{
  /** Field that belongs to the option; clicking it selects no radio button */
  children?: ReactNode;
  label: string;
  placement?: ShowPlacement;
  value: Rotation;
}>;

/** One way to rotate the show, with how well the drones fit then. */
const RotationOption = ({
  children,
  label,
  placement,
  value,
}: RotationOptionProps) => {
  const distance = placement && getWorstPad(placement)?.distance;
  const testId = `adapt-to-venue-dialog.rotation-${value}`;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 48 }}>
      {children ? (
        <>
          <Radio
            data-testid={testId}
            slotProps={{ input: { 'aria-label': label } }}
            sx={{ ml: '-11px' }}
            value={value}
          />
          {children}
        </>
      ) : (
        <FormControlLabel
          control={<Radio data-testid={testId} />}
          label={label}
          value={value}
        />
      )}
      <Typography
        data-testid={`adapt-to-venue-dialog.result-${value}`}
        variant='body2'
        sx={{ fontVariantNumeric: 'tabular-nums', ml: 'auto' }}
      >
        {distance === undefined ? '–' : formatDistance(distance, 1)}
      </Typography>
    </Box>
  );
};

const SummaryRow = ({
  children,
  label,
}: Readonly<{ children: ReactNode; label: string }>) => (
  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
    <Typography variant='body2' color='textSecondary'>
      {label}
    </Typography>
    <Typography variant='body2' sx={{ fontVariantNumeric: 'tabular-nums' }}>
      {children}
    </Typography>
  </Box>
);

/** What applying the placement changes besides the rotation. */
const Summary = ({ placement }: Readonly<{ placement: ShowPlacement }>) => {
  const { t } = useTranslation();
  const current = useSelector(
    getOutdoorShowToWorldCoordinateSystemTransformationObject
  );
  const takeoffCoordinates = useSelector(
    getShowCoordinateSystemFittingProblemFromState,
    isSameFittingProblem
  ).takeoffCoordinates;
  const usesAMSL = useSelector(
    (state: RootState) =>
      getOutdoorShowAltitudeReference(state).type === AltitudeReference.AMSL
  );
  const averageAMSL = useSelector((state: RootState) =>
    getAverageAMSLOfActiveUAVs(state)?.toFixed(1)
  );

  const { pads } = placement;
  const [north, west] = current
    ? getCentroid(pads.map(({ position }) => current.fromLonLat(position)))
    : [];
  const [oldNorth, oldWest] = getCentroid(takeoffCoordinates);
  return (
    <>
      <SummaryRow label={t('adaptToVenueDialog.summary.pads')}>
        {t('adaptToVenueDialog.summary.padsWithDrone', {
          filled: pads.filter(({ uavId }) => uavId !== undefined).length,
          total: pads.length,
        })}
      </SummaryRow>
      {north !== undefined && west !== undefined && (
        <SummaryRow label={t('adaptToVenueDialog.summary.moves')}>
          {formatDistance(Math.hypot(north - oldNorth, west - oldWest), 1)}
        </SummaryRow>
      )}
      {usesAMSL && averageAMSL !== undefined && (
        <SummaryRow label={t('adaptToVenueDialog.summary.heightZero')}>
          {`${averageAMSL} m AMSL`}
        </SummaryRow>
      )}
    </>
  );
};

const AdaptToVenueForm = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const orientation = useSelector(getOutdoorShowOrientation);
  const problem = useSelector(
    getShowCoordinateSystemFittingProblemFromState,
    isSameFittingProblem
  );
  const [rotation, setRotation] = useState<Rotation>(
    orientation === 0 ? 'none' : 'custom'
  );
  const [customText, setCustomText] = useState(
    orientation === 0 ? '' : String(orientation)
  );
  const [leftOut, setLeftOut] = useState<ReadonlySet<UAV['id']>>(new Set());
  const [wholeShow, setWholeShow] = useState(false);

  const customOrientation = parseOrientation(customText);
  const usedProblem = useMemo(
    () => withoutDrones(problem, leftOut),
    [problem, leftOut]
  );
  const canPlace =
    usedProblem.uavIds.length > 0 && usedProblem.takeoffCoordinates.length > 0;
  const fits = useMemo(
    () =>
      canPlace
        ? {
            none: placeShow(usedProblem, 0),
            best: placeShow(usedProblem, findBestOrientation(usedProblem)),
          }
        : undefined,
    [canPlace, usedProblem]
  );
  const custom = useMemo(
    () =>
      canPlace && customOrientation !== undefined
        ? placeShow(usedProblem, customOrientation)
        : undefined,
    [canPlace, customOrientation, usedProblem]
  );
  const placements: Record<Rotation, ShowPlacement | undefined> = {
    none: fits?.none,
    best: fits?.best,
    custom,
  };
  const placement = placements[rotation];

  const close = () => {
    dispatch(closeAdaptToVenueDialog());
  };

  const toggleDrone = (uavId: UAV['id']) => {
    const next = new Set(leftOut);
    if (!next.delete(uavId)) {
      next.add(uavId);
    }

    setLeftOut(next);
  };

  return (
    <>
      <DialogContent sx={{ display: 'flex', gap: 3 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <AdaptToVenuePreview
            leftOut={leftOut}
            placement={placement}
            problem={problem}
            wholeShow={wholeShow}
            onToggleDrone={toggleDrone}
          />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, pt: 1 }}>
            <PadLegend />
            <Typography
              variant='caption'
              color='textSecondary'
              sx={{ flex: 1 }}
            >
              {t('adaptToVenueDialog.preview.hint')}
            </Typography>
            <ToggleButtonGroup
              exclusive
              size='small'
              value={wholeShow}
              onChange={(_event, value: boolean | null) => {
                setWholeShow((previous) => value ?? previous);
              }}
            >
              <ToggleButton value={false}>
                {t('adaptToVenueDialog.preview.takeoffArea')}
              </ToggleButton>
              <ToggleButton
                data-testid='adapt-to-venue-dialog.whole-show'
                value={true}
              >
                {t('adaptToVenueDialog.preview.wholeShow')}
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
        </Box>

        <Box sx={{ width: 300 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <FormHeader>{t('adaptToVenueDialog.rotation.title')}</FormHeader>
            <FormHeader>{t('adaptToVenueDialog.rotation.farthest')}</FormHeader>
          </Box>
          <RadioGroup
            aria-label={t('adaptToVenueDialog.rotation.title')}
            value={rotation}
            onChange={(_event, value) => {
              setRotation(value as Rotation);
            }}
          >
            <RotationOption
              label={t('adaptToVenueDialog.rotation.none')}
              placement={placements.none}
              value='none'
            />
            <RotationOption
              label={
                placements.best
                  ? t('adaptToVenueDialog.rotation.best', {
                      angle: placements.best.orientation,
                    })
                  : t('adaptToVenueDialog.rotation.bestUnknown')
              }
              placement={placements.best}
              value='best'
            />
            <RotationOption
              label={t('adaptToVenueDialog.rotation.custom')}
              placement={placements.custom}
              value='custom'
            >
              <TextField
                error={rotation === 'custom' && customOrientation === undefined}
                label={t('adaptToVenueDialog.rotation.custom')}
                size='small'
                slotProps={{
                  htmlInput: {
                    'data-testid': 'adapt-to-venue-dialog.angle',
                    inputMode: 'decimal',
                  },
                  input: {
                    endAdornment: (
                      <InputAdornment position='end'>°</InputAdornment>
                    ),
                  },
                }}
                sx={{ width: 120 }}
                value={customText}
                variant='filled'
                onChange={(event) => {
                  setCustomText(event.target.value);
                }}
                onFocus={() => {
                  setRotation('custom');
                }}
              />
            </RotationOption>
          </RadioGroup>

          <FormHeader>{t('adaptToVenueDialog.summary.title')}</FormHeader>
          {placement ? (
            <Summary placement={placement} />
          ) : (
            <Alert severity='warning'>
              {t(
                canPlace
                  ? 'adaptToVenueDialog.invalidAngle'
                  : 'adaptToVenueDialog.noDrones'
              )}
            </Alert>
          )}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>{t('general.action.cancel')}</Button>
        <Button
          color='primary'
          data-testid='adapt-to-venue-dialog.apply'
          disabled={!placement}
          variant='contained'
          onClick={() => {
            if (placement) {
              dispatch(adaptShowToVenue(placement));
              close();
            }
          }}
        >
          {t('general.action.apply')}
        </Button>
      </DialogActions>
    </>
  );
};

const AdaptToVenueDialog = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const open = useSelector(
    (state: RootState) => state.show.adaptToVenueDialog.open
  );
  return (
    <DraggableDialog
      fullWidth
      open={open}
      maxWidth='md'
      slotProps={{ paper: { 'data-testid': 'adapt-to-venue-dialog.dialog' } }}
      title={t('show.adaptToVenue.button')}
      onClose={() => dispatch(closeAdaptToVenueDialog())}
    >
      <AdaptToVenueForm />
    </DraggableDialog>
  );
};

export default AdaptToVenueDialog;
