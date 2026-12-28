/**
 * @file Layout pieces shared by the tag and the anchor rows of the RTLS role
 * panels: a header-line figure and the expandable detail lines.
 */

import ExpandMore from '@mui/icons-material/ExpandMore';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import React from 'react';
import { useTranslation } from 'react-i18next';

import { StatusLight, Tooltip } from '@skybrush/mui-components';

import { Status } from '~/components/semantics';

import { describeLastSeen } from '~/features/rtls/anchor-utils';
import { type RtlsDevice } from '~/features/rtls/types';

/**
 * A figure on a row's header line: its name, with the value below it. A
 * figure out of bounds gets a dot in its status color beside its name.
 */
export const HeaderStat = ({
  label,
  status,
  testId,
  value,
}: {
  label: string;
  status?: Status;
  testId?: string;
  value: string;
}) => (
  <Box
    sx={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      minWidth: 52,
      whiteSpace: 'nowrap',
    }}
  >
    <Typography
      variant='caption'
      color='textSecondary'
      data-testid={testId}
      sx={{ lineHeight: 1.2, display: 'flex', alignItems: 'center', gap: 0.5 }}
    >
      {label}
      {(status === Status.WARNING || status === Status.ERROR) && (
        <StatusLight inline size='small' status={status} />
      )}
    </Typography>
    <Typography variant='body2' sx={{ lineHeight: 1.2 }}>
      {value}
    </Typography>
  </Box>
);

export type DetailLine = { key: string; name: React.ReactNode; value: string };

/**
 * A row's detail lines: each value beside its name, the values in one column
 * that starts `leadWidth` px in, under the header line's figures.
 */
export const DetailLines = ({
  leadWidth,
  lines,
}: {
  leadWidth: number;
  lines: DetailLine[];
}) => (
  <Box
    sx={{
      display: 'grid',
      // same gap as the header line's, so the values line up with its figures
      gridTemplateColumns: `minmax(0, ${leadWidth}px) minmax(0, 1fr)`,
      columnGap: 1,
      '& > div': { py: 0.5 },
    }}
  >
    {lines.map(({ key, name, value }) => (
      <React.Fragment key={key}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>{name}</Box>
        <Box sx={{ color: 'text.secondary' }}>{value}</Box>
      </React.Fragment>
    ))}
  </Box>
);

/** The "show more" / "show less" toggle under a row's header line. */
export const ShowMoreButton = ({
  expanded,
  onClick,
}: {
  expanded: boolean;
  onClick: () => void;
}) => {
  const { t } = useTranslation();
  return (
    <Button
      data-testid='rtls-device-show-more'
      size='small'
      color='inherit'
      endIcon={
        <ExpandMore
          sx={{
            transform: expanded ? 'rotate(180deg)' : 'none',
            transition: 'transform 150ms',
          }}
        />
      }
      sx={{ color: 'text.secondary', textTransform: 'none', py: 0 }}
      onClick={onClick}
    >
      {t(expanded ? 'rtlsTagDetails.showLess' : 'rtlsTagDetails.showMore')}
    </Button>
  );
};

/** When a lost device was last heard, beside its name. */
export const LastSeen = ({ device }: { device: RtlsDevice }) => {
  const { t } = useTranslation();
  const { key, values } = describeLastSeen(device.age);
  return (
    <Typography
      data-testid='rtls-device-last-seen'
      variant='caption'
      color='textSecondary'
      noWrap
    >
      {t(key, values)}
    </Typography>
  );
};

/**
 * An action button. While a device it acts on is locked (`lockedOut`) it
 * stays visible but disabled, and says why.
 */
export const ActionButton = ({
  icon,
  lockedOut = false,
  onClick,
  testId,
  tooltip,
}: {
  icon: React.ReactNode;
  lockedOut?: boolean;
  onClick: () => void;
  testId: string;
  tooltip: string;
}) => {
  const { t } = useTranslation();
  return (
    <Tooltip content={lockedOut ? t('rtlsAnchorLock.locked') : tooltip}>
      {/* a disabled button gets no pointer events: the span keeps the
       * tooltip */}
      <Box component='span'>
        <IconButton
          data-testid={testId}
          size='small'
          disabled={lockedOut}
          onClick={onClick}
        >
          {icon}
        </IconButton>
      </Box>
    </Tooltip>
  );
};
