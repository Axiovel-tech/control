import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { residualOf } from '~/features/venue-plan/registration';
import type { VenueMatch } from '~/features/venue-plan/slice';

import { toCm, toM } from './format';
import type { useMatches } from './useMatches';

type Props = Pick<
  ReturnType<typeof useMatches>,
  'matches' | 'fit' | 'count' | 'anchorGap' | 'usesAnchors'
> & {
  onRemove: (match: VenueMatch) => void;
};

/** How well the matches fit, and each picked one with its own gap. */
const MatchList = ({
  matches,
  fit,
  count,
  anchorGap,
  usesAnchors,
  onRemove,
}: Props) => {
  const { t } = useTranslation();
  const anchors = matches.filter(({ slot }) => slot !== undefined).length;
  const labelOf = (
    { slot, check }: VenueMatch,
    gap: number | string,
    i: number
  ) =>
    slot === undefined
      ? t(check ? 'venuePlan.checkGap' : 'venuePlan.matchGap', {
          number: i - anchors + 1,
          gap,
        })
      : t('venuePlan.anchorGap', { number: slot, gap });

  return (
    <Stack direction='row' gap={0.75} flexWrap='wrap' alignItems='center'>
      {fit && count > 1 && (
        <Typography variant='subtitle2' data-testid='venue-fit'>
          {t('venuePlan.summary', {
            count,
            gap: toCm(usesAnchors ? anchorGap : Math.max(...fit.residuals)),
          })}
        </Typography>
      )}
      {matches.map((match, i) =>
        usesAnchors && match.slot !== undefined ? null : (
          <Chip
            key={i}
            size='small'
            variant='outlined'
            color={match.check ? 'warning' : 'default'}
            data-testid={match.check ? 'venue-check-gap' : undefined}
            label={labelOf(
              match,
              fit ? toCm(residualOf(fit.registration, match)) : '—',
              i
            )}
            title={t('venuePlan.details', {
              x: toM(match.plan[0]),
              y: toM(match.plan[1]),
              north: toM(match.cell.north),
              east: toM(match.cell.east),
            })}
            onDelete={() => onRemove(match)}
          />
        )
      )}
      {usesAnchors && !matches.some(({ slot }) => slot === undefined) && (
        <Typography variant='body2' color='text.secondary'>
          {t('venuePlan.unchecked')}
        </Typography>
      )}
    </Stack>
  );
};

export default MatchList;
