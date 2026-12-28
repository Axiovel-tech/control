import type React from 'react';
import { useTranslation } from 'react-i18next';

import ColoredButton from '~/components/ColoredButton';
import Colors from '~/components/colors';
import ArmedCountdownBar from '~/features/uav-control/ArmedCountdownBar';
import { useTwoClickConfirm } from '~/features/uav-control/useTwoClickConfirm';

type Props = {
  className?: string;
  color: string;
  icon: React.ReactNode;

  /** The command as the button names it, e.g. "Land all" */
  label: string;

  /** The command as the armed button names it; `label` when left out */
  armedLabel?: string;

  /** Text added to the armed label, e.g. what Stop motors does */
  armedWarning?: string;

  /** Whether the button needs a second click (it reaches several drones) */
  twoClick: boolean;

  minGapMs?: number;
  onConfirm: (confirmedInPlace: boolean) => void;
};

/**
 * A large show-panel button that sends a fleet-wide command only after a
 * second click on itself; with `twoClick` off it acts on the first click.
 */
const TwoClickColoredButton = ({
  armedLabel,
  armedWarning,
  className,
  color,
  icon,
  label,
  minGapMs,
  onConfirm,
  twoClick,
}: Props) => {
  const { t } = useTranslation();
  const { armed, armedAtMs, onClick, ref, windowMs } =
    useTwoClickConfirm<HTMLButtonElement>({
      enabled: twoClick,
      minGapMs,
      onConfirm,
    });

  return (
    <ColoredButton
      ref={ref}
      className={className}
      color={armed ? Colors.error : color}
      icon={icon}
      overlay={
        armed && <ArmedCountdownBar key={armedAtMs} durationMs={windowMs} />
      }
      onClick={onClick}
    >
      {armed
        ? armedWarning
          ? t('twoClickConfirm.clickAgainWithWarning', {
              command: armedLabel ?? label,
              warning: armedWarning,
            })
          : t('twoClickConfirm.clickAgain', { command: armedLabel ?? label })
        : label}
    </ColoredButton>
  );
};

export default TwoClickColoredButton;
