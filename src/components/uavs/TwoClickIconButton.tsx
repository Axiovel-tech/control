import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Popper from '@mui/material/Popper';
import type React from 'react';
import { useContext } from 'react';
import { useTranslation } from 'react-i18next';

import Colors from '~/components/colors';
import {
  ContainerContext,
  TooltipWithContainerFromContext as Tooltip,
} from '~/containerContext';
import ArmedCountdownBar from '~/features/uav-control/ArmedCountdownBar';
import { useTwoClickConfirm } from '~/features/uav-control/useTwoClickConfirm';

type Props = {
  disabled?: boolean;
  icon: React.ReactNode;

  /** The command as the tooltip names it, e.g. "Land" */
  label: string;

  /** The command as the armed tooltip names it, e.g. "Land all" */
  armedLabel: string;

  /** Text added to the armed tooltip, e.g. what Stop motors does */
  armedWarning?: string;

  size?: 'small' | 'medium';

  /** Whether the button needs a second click (it reaches several drones) */
  twoClick: boolean;

  minGapMs?: number;
  onConfirm: (confirmedInPlace: boolean) => void;
};

/**
 * A toolbar icon button that, while it reaches several drones, sends its command
 * only after a second click on itself. Armed, it turns red, a label under it
 * says what the second click sends (a tooltip would hide again while the
 * pointer rests on the button), and a bar counts down along its bottom edge.
 */
const TwoClickIconButton = ({
  armedLabel,
  armedWarning,
  disabled,
  icon,
  label,
  minGapMs,
  onConfirm,
  size,
  twoClick,
}: Props) => {
  const { t } = useTranslation();
  const { armed, armedAtMs, onClick, ref, windowMs } =
    useTwoClickConfirm<HTMLButtonElement>({
      enabled: twoClick,
      minGapMs,
      onConfirm,
    });

  const container = useContext(ContainerContext);
  const armedText = armedWarning
    ? t('twoClickConfirm.clickAgainWithWarning', {
        command: armedLabel,
        warning: armedWarning,
      })
    : t('twoClickConfirm.clickAgain', { command: armedLabel });

  return (
    <>
      <Tooltip content={label} disabled={armed}>
        <IconButton
          ref={ref}
          aria-label={armed ? armedText : label}
          disabled={disabled}
          size={size}
          sx={
            armed
              ? {
                  backgroundColor: Colors.error,
                  color: 'white',
                  '& .MuiSvgIcon-root': { color: 'white' },
                  '&:hover': { backgroundColor: Colors.error },
                }
              : undefined
          }
          onClick={onClick}
        >
          {icon}
          {armed && <ArmedCountdownBar key={armedAtMs} durationMs={windowMs} />}
        </IconButton>
      </Tooltip>
      {/* Not a tooltip: it must stay while the button is armed. It takes no
          clicks, so the second click cannot land on it. */}
      <Popper
        anchorEl={ref.current}
        container={container}
        open={armed}
        placement='bottom-start'
        sx={{ pointerEvents: 'none', zIndex: 'tooltip' }}
      >
        <Box
          role='status'
          sx={{
            mt: 0.5,
            px: 1,
            py: 0.5,
            maxWidth: 320,
            borderRadius: 1,
            backgroundColor: Colors.error,
            color: 'white',
            fontSize: '0.875rem',
            fontWeight: 'bold',
            boxShadow: 3,
          }}
        >
          {armedText}
        </Box>
      </Popper>
    </>
  );
};

export default TwoClickIconButton;
