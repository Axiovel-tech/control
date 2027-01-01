import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import { residualOf } from '~/features/venue-plan/registration';
import {
  fitMatches,
  getAlignment,
  getAnchorCheck,
  getAnchorMatches,
  getNeedsReview,
  getSurveyedAnchors,
  getSurveyKey,
  getVenue,
} from '~/features/venue-plan/selectors';
import {
  applyAlignment,
  clearAlignment,
  type VenueMatch,
} from '~/features/venue-plan/slice';
import type { PlanPoint, VenuePlan } from '~/features/venue-plan/types';
import { isGPSPositionValid } from '~/model/geography';
import { UAVAge } from '~/model/uav';
import type { RootState } from '~/store/reducers';
import { createDeepResultSelector } from '~/utils/selectors';

import AnchorNotice, { MOVED } from './AnchorNotice';
import Coordinates from './Coordinates';
import { toCm, toM } from './format';
import PlanDrawing, { type MapMark } from './PlanDrawing';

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
 * Matches spots of the drawing with spots of the map. Starts from the applied
 * matches, or from the anchors when they stand where the venue file has them.
 */
const AlignmentEditor = ({ plan, onClose, onEdit, onRestart }: Props) => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const saved = useSelector(getAlignment);
  const isStale = useSelector(getNeedsReview);
  const survey = useSelector(getSurveyKey);
  const marks = useSelector(getMarks);
  const anchors = useSelector(getVenue)?.anchors;
  const anchorMatches = useSelector(getAnchorMatches);
  const hasFrame = useSelector(getCellFrameOnMap) !== undefined;
  const check = useSelector(getAnchorCheck);
  const canUseAnchors = check !== undefined && check.gap <= MOVED;
  const [openedOn] = useState(survey);
  const [matches, setMatches] = useState<VenueMatch[]>(() => {
    if (saved?.survey === survey) {
      return saved.matches;
    }

    return canUseAnchors ? anchorMatches : [];
  });
  const [pending, setPending] = useState<Pending>();
  const [checking, setChecking] = useState(false);
  const [overlay, setOverlay] = useState(true);
  const [precise, setPrecise] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const count = matches.filter((m) => !m.check).length;
  const fit = fitMatches(plan, matches);
  const changed = openedOn !== survey;
  const resetPending = () => {
    setPending(undefined);
    setChecking(false);
    setError('');
    setConfirmed(false);
  };
  const pick = (side: Side, point: PlanPoint) => {
    onEdit();
    setError('');
    if (
      matches.some((m) => {
        const [a, b] = side === 'plan' ? m.plan : [m.cell.north, m.cell.east];
        return Math.hypot(point[0] - a, point[1] - b) < 0.001;
      })
    ) {
      setError(t('venuePlan.duplicate'));
      return;
    }
    if (!pending || pending.side === side) {
      setPending({ side, point });
      return;
    }
    const [north, east] = side === 'map' ? point : pending.point;
    setMatches([
      ...matches,
      {
        plan: side === 'plan' ? point : pending.point,
        cell: { north, east },
        check: checking,
      },
    ]);
    resetPending();
  };
  const remove = (index: number) => {
    onEdit();
    const next = matches.filter((_, i) => i !== index);
    setMatches(next.some((m) => !m.check) ? next : []);
    resetPending();
  };
  const hint = pending
    ? pending.side === 'map'
      ? t('venuePlan.pickPlan')
      : t('venuePlan.pickMap')
    : checking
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
            <Typography variant='body2' role='status'>
              {hint}
            </Typography>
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
          {anchors && (
            <AnchorNotice
              anchors={anchors}
              isUsed={matches === anchorMatches}
            />
          )}
          {error && <Alert severity='warning'>{error}</Alert>}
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
                      places={map ? undefined : anchors?.places}
                      overlay={overlay ? fit?.registration : undefined}
                      matches={matches}
                      pending={
                        pending?.side === side ? pending.point : undefined
                      }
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
          <Stack direction='row' alignItems='center' flexWrap='wrap' gap={1}>
            <Button
              size='small'
              disabled={!pending && !matches.length}
              onClick={() =>
                pending ? resetPending() : remove(matches.length - 1)
              }
            >
              {t('venuePlan.undo')}
            </Button>
            <Button
              size='small'
              disabled={!pending && !matches.length}
              onClick={() => {
                onEdit();
                setMatches([]);
                resetPending();
              }}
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
            {anchors && (
              <Button
                variant='outlined'
                size='small'
                data-testid='venue-align-anchors'
                disabled={!canUseAnchors || matches === anchorMatches}
                onClick={() => {
                  setMatches(anchorMatches);
                  resetPending();
                }}
              >
                {t('venuePlan.alignAnchors')}
              </Button>
            )}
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
          </Stack>
          {count > 1 && !fit && (
            <Alert severity='warning'>{t('venuePlan.degenerate')}</Alert>
          )}
          {count === 1 && (
            <FormControlLabel
              control={
                <Checkbox
                  size='small'
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
              }
              label={
                <Typography variant='body2'>{t('venuePlan.assume')}</Typography>
              }
            />
          )}
          <Stack direction='row' gap={0.75} flexWrap='wrap' alignItems='center'>
            {fit && count > 1 && (
              <Typography variant='subtitle2' data-testid='venue-fit'>
                {t('venuePlan.summary', {
                  count,
                  gap: toCm(Math.max(...fit.residuals)),
                })}
              </Typography>
            )}
            {matches.map((m, i) => (
              <Chip
                key={i}
                size='small'
                variant='outlined'
                color={m.check ? 'warning' : 'default'}
                label={t(
                  m.slot === undefined
                    ? m.check
                      ? 'venuePlan.checkGap'
                      : 'venuePlan.matchGap'
                    : 'venuePlan.anchorGap',
                  {
                    number: m.slot ?? i + 1,
                    gap: fit ? toCm(residualOf(fit.registration, m)) : '—',
                  }
                )}
                title={t('venuePlan.details', {
                  x: toM(m.plan[0]),
                  y: toM(m.plan[1]),
                  north: toM(m.cell.north),
                  east: toM(m.cell.east),
                })}
                onDelete={() => remove(i)}
              />
            ))}
            {count === 0 && (
              <Typography variant='caption' color='text.secondary'>
                {marks.length ? t('venuePlan.marks') : t('venuePlan.noMarks')}
              </Typography>
            )}
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{ px: 3, py: 1.5, borderTop: 1, borderColor: 'divider' }}
      >
        <Typography variant='caption' color='text.secondary' sx={{ flex: 1 }}>
          {t('venuePlan.independent')}
        </Typography>
        <Button color='inherit' onClick={onClose}>
          {t('venuePlan.cancel')}
        </Button>
        <Button
          variant='contained'
          data-testid='venue-apply'
          disabled={
            !fit ||
            changed ||
            Boolean(pending) ||
            checking ||
            (count === 1 && !confirmed)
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
