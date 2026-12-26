import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { StatusLight, Tooltip } from '@skybrush/mui-components';

import PrerequisiteList from '~/components/PrerequisiteList';
import { Status } from '~/components/semantics';
import { canEstimateShowCoordinateSystemFromActiveUAVs } from '~/features/auto-fit/selectors';
import {
  getOutdoorShowOrientation,
  hasLoadedShowFile,
  isShowOutdoor,
} from '~/features/show/selectors';
import { openAdaptToVenueDialog } from '~/features/show/slice';
import { getSetupStageStatuses } from '~/features/show/stages';
import { getActiveUAVIds } from '~/features/uavs/selectors';
import {
  useConstPrerequisites,
  type Prerequisite,
} from '~/hooks/useConstPrerequisites';
import { tt } from '~/i18n';
import type { RootState } from '~/store/reducers';
import { type Nullable } from '~/utils/types';

const PREREQUISITES: readonly Prerequisite[] = Object.freeze([
  {
    selector: hasLoadedShowFile,
    message: tt('show.adaptToVenue.prerequisites.loaded'),
  },
  {
    selector: isShowOutdoor,
    message: tt('show.adaptToVenue.prerequisites.outdoor'),
  },
  {
    selector: (state: RootState) => getActiveUAVIds(state).length > 0,
    message: tt('show.adaptToVenue.prerequisites.drones'),
  },
]);

type Props = Readonly<{
  canEstimate: boolean;
  orientation: number;
  onAdaptToVenue: () => void;
  status: Status;
}>;

/**
 * Button that opens the dialog that moves the show to the current positions of
 * the connected drones. It also points out when the show is rotated.
 */
const AdaptToVenueButton = (props: Props) => {
  const { canEstimate, onAdaptToVenue, orientation, status } = props;

  const { t } = useTranslation();

  // NOTE: Using a `ref` here broke when rearranging the GoldenLayout panels
  //       in `ShowConfiguratorButton`, hence the state-based trigger target.
  const [tooltipTriggerTarget, setTooltipTriggerTarget] =
    useState<Nullable<HTMLElement>>();

  const { prerequisites, prerequisitesFulfilled } =
    useConstPrerequisites(PREREQUISITES);

  const disabled = !canEstimate || !prerequisitesFulfilled;
  const tooltipVisible = !prerequisitesFulfilled;
  const isRotated = prerequisitesFulfilled && orientation !== 0;

  return (
    <ListItem disablePadding ref={setTooltipTriggerTarget}>
      <ListItemButton
        data-testid='show-control.adapt-to-venue'
        disabled={disabled}
        onClick={onAdaptToVenue}
      >
        <StatusLight status={disabled ? Status.OFF : status} />
        <ListItemText
          primary={
            <Tooltip
              content={<PrerequisiteList prerequisites={prerequisites} />}
              disabled={!tooltipVisible}
              maxWidth={500}
              placement='left'
              triggerTarget={tooltipTriggerTarget}
            >
              <span>{t('show.adaptToVenue.button')}</span>
            </Tooltip>
          }
          slotProps={
            isRotated ? { secondary: { color: 'warning.main' } } : undefined
          }
          secondary={
            isRotated
              ? t('show.adaptToVenue.rotated', { angle: orientation })
              : t('show.adaptToVenue.description')
          }
        />
      </ListItemButton>
    </ListItem>
  );
};

const ConnectedAdaptToVenueButton = connect(
  // mapStateToProps
  (state: RootState) => ({
    canEstimate: canEstimateShowCoordinateSystemFromActiveUAVs(state),
    orientation: getOutdoorShowOrientation(state),
    status: getSetupStageStatuses(state).adaptToVenue,
  }),
  // mapDispatchToProps
  {
    onAdaptToVenue: openAdaptToVenueDialog,
  }
)(AdaptToVenueButton);

export default ConnectedAdaptToVenueButton;
