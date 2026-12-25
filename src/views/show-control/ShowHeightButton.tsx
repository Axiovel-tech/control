import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { StatusLight } from '@skybrush/mui-components';

import { Status } from '~/components/semantics';
import { getSetupStageStatuses } from '~/features/show/stages';
import { openShowHeightDialogAndRead } from '~/features/show-height/actions';
import { metres } from '~/features/show-height/labels';
import {
  getShowHeightDecision,
  getShowHeightProblems,
  getShowHeightState,
  isShowHeightUsed,
  isShowWithAnchorsMarkedOutdoor,
} from '~/features/show-height/selectors';
import ShowHeightProblems from '~/features/show-height/ShowHeightProblems';
import type { AppDispatch, RootState } from '~/store/reducers';

const STEP_KEYS = {
  stale: 'showHeight.step.stale',
  unset: 'showHeight.step.unset',
  without: 'showHeight.step.without',
};

const describeStep = (state: RootState, t: TFunction): string => {
  const decision = getShowHeightDecision(state);
  if (decision !== 'set') {
    return t(STEP_KEYS[decision]);
  }
  const stage = getShowHeightState(state).record?.stageHeight;
  return stage === undefined
    ? t('showHeight.step.setFromDrones')
    : t('showHeight.step.set', { height: metres(stage) });
};

/**
 * The "Set show height" step, after the take-off area. Hidden for shows that
 * do not use it.
 */
const ShowHeightButton = () => {
  const { t } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const used = useSelector(isShowHeightUsed);
  const markedOutdoor = useSelector(isShowWithAnchorsMarkedOutdoor);
  const status = useSelector(
    (state: RootState) => getSetupStageStatuses(state).setShowHeight
  );
  const description = useSelector((state: RootState) => describeStep(state, t));
  const hasProblems = useSelector(getShowHeightProblems).length > 0;

  if (!used) {
    return markedOutdoor ? (
      <ListItem data-testid='show-control.show-height-outdoor'>
        <ListItemText secondary={t('showHeight.step.outdoor')} />
      </ListItem>
    ) : null;
  }

  return (
    <ListItem disablePadding>
      <ListItemButton
        data-testid='show-control.show-height'
        disabled={status === Status.OFF}
        onClick={() => dispatch(openShowHeightDialogAndRead())}
      >
        <StatusLight status={status} />
        <ListItemText
          primary={t('showHeight.title')}
          secondary={hasProblems ? <ShowHeightProblems /> : description}
        />
      </ListItemButton>
    </ListItem>
  );
};

export default ShowHeightButton;
