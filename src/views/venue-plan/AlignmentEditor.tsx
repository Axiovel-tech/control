import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import isEqual from 'lodash-es/isEqual';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import {
  PLANNED_ALARM_M,
  PLANNED_OK_M,
} from '~/features/rtls/survey-profile-compare';
import { getVenueLayout } from '~/features/venue-plan/anchor-layout';
import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import {
  getAlignment,
  getAnchorPlaces,
  getNeedsReview,
  getSurveyedAnchors,
  getSurveyKey,
} from '~/features/venue-plan/selectors';
import { applyAlignment, clearAlignment } from '~/features/venue-plan/slice';
import type { PlanPoint, VenuePlan } from '~/features/venue-plan/types';
import { isGPSPositionValid } from '~/model/geography';
import { UAVAge } from '~/model/uav';
import type { RootState } from '~/store/reducers';
import { createDeepResultSelector } from '~/utils/selectors';

import AnchorLayoutBar from './AnchorLayoutBar';
import AnchorNotice from './AnchorNotice';
import Coordinates from './Coordinates';
import { toCm } from './format';
import MatchList from './MatchList';
import PlanDrawing, { type MapMark } from './PlanDrawing';
import TripodFields from './TripodFields';
import { useMatches } from './useMatches';

const getMarks = createDeepResultSelector(
  getSurveyedAnchors,
  getCellFrameOnMap,
  (state: RootState) => state.uavs.byId,
  (anchors, frame, uavs): MapMark[] => {
    const spots = new Map<string, MapMark>();
    for (const { index, id, north, east } of anchors) {
      const label = index === undefined ? id : `A${index}`;
      const key = [north, east].join(',');
      const old = spots.get(key);
      spots.set(key, {
        north,
        east,
        label: old ? `${old.label} · ${label}` : label,
      });
    }
    const marks = [...spots.values()];
    if (frame) {
      for (const [id, { age, position }] of Object.entries(uavs)) {
        if (age === UAVAge.ACTIVE && isGPSPositionValid(position)) {
          const [north, east] = frame.fromLonLat([position.lon, position.lat]);
          marks.push({ north, east, label: id, drone: true });
        }
      }
    }
    return marks;
  }
);

/** The attributes of an input as MUI types them leave out test ids. */
const ACCEPT_INPUT = { 'data-testid': 'venue-accept' };

type Side = 'plan' | 'map';
type Pending = { side: Side; point: PlanPoint };

type Props = {
  plan: VenuePlan;
  onClose: () => void;
  /** Called with every change, so that a new survey does not discard it. */
  onEdit: () => void;
  onRestart: () => void;
};

/**
 * Lays the drawing over the map by the anchors where their layout has them,
 * or by spots that somebody matches on both sides.
 */
const AlignmentEditor = ({ plan, onClose, onEdit, onRestart }: Props) => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const saved = useSelector(getAlignment);
  const isStale = useSelector(getNeedsReview);
  const survey = useSelector(getSurveyKey);
  const marks = useSelector(getMarks);
  const layout = useSelector(getVenueLayout);
  const places = useSelector(getAnchorPlaces);
  const hasFrame = useSelector(getCellFrameOnMap) !== undefined;
  const [openedOn] = useState(survey);
  const draft = useMatches(plan);
  const { matches, fit, count, usesAnchors } = draft;
  const isByLayout = layout !== undefined && !draft.byHand;
  const [pending, setPending] = useState<Pending>();
  const [checking, setChecking] = useState(false);
  const [overlay, setOverlay] = useState(true);
  const [precise, setPrecise] = useState(false);
  const [confirmed, setConfirmed] = useState<string>();
  const [error, setError] = useState('');
  const changed = openedOn !== survey;
  const resetPending = () => {
    setPending(undefined);
    setChecking(false);
    setError('');
  };
  const pick = (side: Side, point: PlanPoint) => {
    onEdit();
    setError('');
    if (
      draft.taken[side].some(
        ([a, b]) => Math.hypot(point[0] - a, point[1] - b) < 0.001
      )
    ) {
      setError(t('venuePlan.duplicate'));
      return;
    }
    if (!pending || pending.side === side) {
      setPending({ side, point });
      return;
    }
    const [north, east] = side === 'map' ? point : pending.point;
    draft.add({
      plan: side === 'plan' ? point : pending.point,
      cell: { north, east },
      check: usesAnchors || checking,
    });
    resetPending();
  };
  const change = (edit: () => void) => {
    onEdit();
    edit();
    resetPending();
  };
  const { checkGap } = draft;
  const isRefuted = checkGap !== undefined && checkGap > PLANNED_ALARM_M;
  const worstGap = Math.max(draft.anchorGap, checkGap ?? 0);
  // Anchors turned round fit as well, and so does a check point near their
  // middle: only a person on site can tell. A new statement asks again
  const statement = [
    count === 1 && t('venuePlan.assume'),
    layout &&
      usesAnchors &&
      t('venuePlan.onSite', {
        origin: layout.profile.frame.origin,
        axis: layout.profile.frame.xAxis,
      }),
    worstGap > PLANNED_OK_M && t('venuePlan.accept', { gap: toCm(worstGap) }),
  ]
    .filter(Boolean)
    .join(' ');
  // of this placement only: with another one, somebody looks again
  const confirmation = JSON.stringify([statement, fit?.registration]);
  const isConfirmed = confirmed === confirmation;
  const isUnapplied =
    saved !== undefined &&
    !isStale &&
    matches.length > 0 &&
    !isEqual(saved.matches, matches);
  const hint = pending
    ? pending.side === 'map'
      ? t('venuePlan.pickPlan')
      : t('venuePlan.pickMap')
    : usesAnchors || checking
      ? t('venuePlan.checkHint')
      : count === 0
        ? t('venuePlan.first')
        : count === 1
          ? t('venuePlan.second')
          : t('venuePlan.more');
  return (
    <>
      <DialogContent>
        <Stack spacing={1}>
          <Stack
            direction='row'
            justifyContent='space-between'
            alignItems='center'
          >
            <AnchorLayoutBar onLoaded={onRestart} />
            <Button
              size='small'
              onClick={() => setPrecise(!precise)}
              aria-pressed={precise}
            >
              {precise ? t('venuePlan.hide') : t('venuePlan.precise')}
            </Button>
          </Stack>
          {changed && (
            <Alert
              severity='warning'
              action={
                <Button color='inherit' size='small' onClick={onRestart}>
                  {t('venuePlan.reset')}
                </Button>
              }
            >
              {t('venuePlan.changed')}
            </Alert>
          )}
          {isStale && !changed && (
            <Alert severity='warning'>{t('venuePlan.stale')}</Alert>
          )}
          {marks.length > 0 && !hasFrame && (
            <Alert severity='info'>{t('venuePlan.noFrame')}</Alert>
          )}
          {isByLayout && <AnchorNotice />}
          {isUnapplied && (
            <Alert severity='info' data-testid='venue-unapplied' sx={{ py: 0 }}>
              {t('venuePlan.unapplied')}
            </Alert>
          )}
          {error && <Alert severity='warning'>{error}</Alert>}
          <Typography variant='body2' role='status'>
            {hint}
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              gap: 1.5,
            }}
          >
            {(['plan', 'map'] as const).map((side) => {
              const map = side === 'map';
              const active = pending && pending.side !== side;
              return (
                <Box key={side} sx={{ minWidth: 0 }}>
                  <Stack
                    direction='row'
                    alignItems='center'
                    justifyContent='space-between'
                    sx={{ height: 36 }}
                  >
                    <Typography
                      variant='subtitle2'
                      color={active ? 'primary' : 'text.primary'}
                    >
                      {map ? t('venuePlan.map') : t('venuePlan.plan')}
                    </Typography>
                    {map && (
                      <FormControlLabel
                        sx={{ mr: 0 }}
                        label={
                          <Typography variant='caption'>
                            {t('venuePlan.overlay')}
                          </Typography>
                        }
                        control={
                          <Checkbox
                            size='small'
                            checked={overlay}
                            onChange={(e) => setOverlay(e.target.checked)}
                          />
                        }
                      />
                    )}
                  </Stack>
                  <Box
                    sx={{
                      borderRadius: 1,
                      outline: active ? '2px solid' : 'none',
                      outlineColor: 'primary.main',
                    }}
                  >
                    <PlanDrawing
                      plan={plan}
                      map={map}
                      marks={map ? marks : undefined}
                      places={map ? undefined : places}
                      overlay={overlay ? fit?.registration : undefined}
                      matches={matches}
                      pending={
                        pending?.side === side ? pending.point : undefined
                      }
                      reserved={isByLayout ? 540 : undefined}
                      onPick={(point) => pick(side, point)}
                    />
                  </Box>
                  {precise && (
                    <Coordinates
                      map={map}
                      onEdit={onEdit}
                      onPick={(point) => pick(side, point)}
                    />
                  )}
                </Box>
              );
            })}
          </Box>
          {isByLayout && <TripodFields onEdit={onEdit} />}
          <Stack direction='row' alignItems='center' flexWrap='wrap' gap={1}>
            <Button
              size='small'
              disabled={!pending && !draft.hasPicked}
              onClick={() => (pending ? resetPending() : change(draft.undo))}
            >
              {t('venuePlan.undo')}
            </Button>
            <Button
              size='small'
              disabled={!pending && !draft.hasPicked}
              onClick={() => change(draft.clear)}
            >
              {t('venuePlan.reset')}
            </Button>
            {saved && (
              <Button
                size='small'
                color='inherit'
                data-testid='venue-clear'
                onClick={() => {
                  dispatch(clearAlignment());
                  onRestart();
                }}
              >
                {t('venuePlan.clear')}
              </Button>
            )}
            <Box sx={{ flex: 1 }} />
            {layout && draft.byHand && (
              <Button
                variant='outlined'
                size='small'
                data-testid='venue-align-anchors'
                onClick={() => change(() => draft.switchTo('anchors'))}
              >
                {t('venuePlan.alignAnchors')}
              </Button>
            )}
            {usesAnchors ? (
              <Button
                variant='outlined'
                size='small'
                data-testid='venue-by-hand'
                onClick={() => change(() => draft.switchTo('hand'))}
              >
                {t('venuePlan.byHand')}
              </Button>
            ) : (
              <Button
                variant={checking ? 'contained' : 'outlined'}
                size='small'
                disabled={!fit || count < 2 || Boolean(pending)}
                onClick={() => {
                  setChecking(!checking);
                  setError('');
                }}
              >
                {checking ? t('venuePlan.cancelCheck') : t('venuePlan.check')}
              </Button>
            )}
          </Stack>
          {count > 1 && !fit && (
            <Alert severity='warning'>{t('venuePlan.degenerate')}</Alert>
          )}
          <MatchList
            {...draft}
            onRemove={(match) => change(() => draft.remove(match))}
          />
          {count === 0 && (
            <Typography variant='caption' color='text.secondary'>
              {marks.length ? t('venuePlan.marks') : t('venuePlan.noMarks')}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{ px: 3, py: 1.5, borderTop: 1, borderColor: 'divider' }}
      >
        {isRefuted ? (
          <Alert
            severity='warning'
            data-testid='venue-check-failed'
            sx={{ flex: 1, py: 0 }}
          >
            {t('venuePlan.checkFailed', { gap: toCm(checkGap) })}
          </Alert>
        ) : fit && statement ? (
          <FormControlLabel
            sx={{ flex: 1 }}
            control={
              <Checkbox
                size='small'
                slotProps={{ input: ACCEPT_INPUT }}
                checked={isConfirmed}
                onChange={(e) =>
                  setConfirmed(e.target.checked ? confirmation : undefined)
                }
              />
            }
            label={<Typography variant='body2'>{statement}</Typography>}
          />
        ) : (
          <Typography variant='caption' color='text.secondary' sx={{ flex: 1 }}>
            {t('venuePlan.independent')}
          </Typography>
        )}
        <Button color='inherit' sx={{ flexShrink: 0 }} onClick={onClose}>
          {t('venuePlan.cancel')}
        </Button>
        <Button
          variant='contained'
          data-testid='venue-apply'
          sx={{ flexShrink: 0 }}
          disabled={
            !fit ||
            changed ||
            Boolean(pending) ||
            checking ||
            isRefuted ||
            (statement !== '' && !isConfirmed)
          }
          onClick={() => {
            dispatch(applyAlignment({ survey, matches }));
            onClose();
          }}
        >
          {t('venuePlan.apply')}
        </Button>
      </DialogActions>
    </>
  );
};
export default AlignmentEditor;
