import IconButton from '@mui/material/IconButton';
import type React from 'react';
import { useTranslation } from 'react-i18next';

import Colors from '~/components/colors';
import { TooltipWithContainerFromContext as Tooltip } from '~/containerContext';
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
 * only after a second click on itself. Armed, it turns red, its tooltip says
 * to click again, and a bar counts down along its bottom edge.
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

  const tooltip = armed
    ? armedWarning
      ? t('twoClickConfirm.clickAgainWithWarning', {
          command: armedLabel,
          warning: armedWarning,
        })
      : t('twoClickConfirm.clickAgain', { command: armedLabel })
    : label;

  return (
    <Tooltip content={tooltip}>
      <IconButton
        ref={ref}
        aria-label={tooltip}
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
  );
};

export default TwoClickIconButton;
