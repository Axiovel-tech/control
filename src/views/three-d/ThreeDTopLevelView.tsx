import CenterFocusStrong from '@mui/icons-material/CenterFocusStrong';
import Settings from '@mui/icons-material/Settings';
import Alert from '@mui/material/Alert';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Toolbar from '@mui/material/Toolbar';
import { lazy, Suspense, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { Tooltip } from '@skybrush/mui-components';

import DarkModeSwitch from '~/components/DarkModeSwitch';
import NearestItemTooltip from '~/features/session/NearestItemTooltip';
import { openVenueSetup, setThreeDContent } from '~/features/session/slice';
import {
  setAppSettingsDialogTab,
  showAppSettingsDialog,
} from '~/features/settings/actions';
import { getThreeDViewSettings } from '~/features/settings/selectors';
import { toggleLightingConditionsInThreeDView } from '~/features/settings/slice';
import { AppSettingsDialogTab } from '~/features/settings/types';
import { hasLoadedShowFile } from '~/features/show/selectors';
import {
  getThreeDContent,
  isPreviewLocked,
  type ThreeDContent,
} from '~/features/three-d/content';
import { getWorld, type World } from '~/features/three-d/world';
import { getUAVIdList } from '~/features/uavs/selectors';
import {
  getNeedsReview,
  getVenuePlan,
  isStageAssumed,
} from '~/features/venue-plan/selectors';
import { useAppDispatch } from '~/store/hooks';

import LayersMenu from './LayersMenu';
import PlaybackBar from './PlaybackBar';
import type { ThreeDViewHandle } from './ThreeDView';
import VenueBar from './VenueBar';

const ThreeDView = lazy(
  () => import(/* webpackChunkName: "three-d" */ './ThreeDView')
);

/** What to know about where the drones are drawn. */
const noticeOf = (isPreview: boolean, kind: World['kind'], placed: boolean) => {
  if (isPreview) {
    return 'dronesHidden';
  }

  if (kind === 'stage') {
    return placed ? 'placedByShow' : 'notAligned';
  }

  return placed ? undefined : 'noPlace';
};

/** What the setup of the venue solves. */
const SETUP_NOTICES = new Set(['notAligned', 'placedByShow', 'surveyChanged']);

const ThreeDTopLevelView = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { lighting } = useSelector(getThreeDViewSettings);
  const { fromGPS, kind } = useSelector(getWorld);
  const hasVenue = useSelector(getVenuePlan) !== undefined;
  const hasShow = useSelector(hasLoadedShowFile);
  const content = useSelector(getThreeDContent);
  const isLocked = useSelector(isPreviewLocked);
  const hasDrones = useSelector(getUAVIdList).length > 0;
  const isPreview = content === 'show';
  const isStageGuess = useSelector(isStageAssumed);
  const isOutdated = useSelector(getNeedsReview);
  const notice =
    hasShow && isStageGuess
      ? 'chooseStage'
      : hasDrones &&
        (noticeOf(isPreview, kind, fromGPS !== undefined) ??
          ((hasVenue && isOutdated && 'surveyChanged') ||
            (isStageGuess && 'limitsUnchecked')));
  const viewRef = useRef<ThreeDViewHandle>(null);

  const openSettings = () => {
    dispatch(setAppSettingsDialogTab(AppSettingsDialogTab.THREE_D));
    dispatch(showAppSettingsDialog());
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <AppBar color='default' position='static'>
        <Toolbar disableGutters variant='dense' sx={{ px: 1 }}>
          <Tooltip content={t('threeDView.fit')}>
            <IconButton
              aria-label={t('threeDView.fit')}
              data-testid='three-d-fit'
              onClick={() => viewRef.current?.fit()}
            >
              <CenterFocusStrong />
            </IconButton>
          </Tooltip>
          {hasShow && (
            <Tooltip
              content={t('threeDView.previewLocked')}
              disabled={!isLocked}
            >
              <ToggleButtonGroup
                exclusive
                disabled={isLocked}
                size='small'
                value={content}
                onChange={(_event, value: ThreeDContent | null) => {
                  if (value !== null) {
                    dispatch(setThreeDContent(value));
                  }
                }}
              >
                <ToggleButton value='drones'>
                  {t('threeDView.drones')}
                </ToggleButton>
                <ToggleButton value='show'>{t('threeDView.show')}</ToggleButton>
              </ToggleButtonGroup>
            </Tooltip>
          )}
          <Box sx={{ flex: 1 }} />
          <VenueBar />
          <LayersMenu />
          <Tooltip content={t('threeDView.showNight')}>
            <DarkModeSwitch
              selected={lighting === 'dark'}
              onChange={() => dispatch(toggleLightingConditionsInThreeDView())}
            />
          </Tooltip>
          <Tooltip content={t('threeDView.settings')}>
            <IconButton
              aria-label={t('threeDView.settings')}
              onClick={openSettings}
            >
              <Settings />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>
      <NearestItemTooltip>
        <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
          <Suspense fallback={null}>
            <ThreeDView ref={viewRef} />
          </Suspense>
          {notice && (
            <Alert
              severity='info'
              sx={{ position: 'absolute', left: 8, right: 8, top: 8 }}
              action={
                SETUP_NOTICES.has(notice) && (
                  <Button
                    color='inherit'
                    size='small'
                    onClick={() => dispatch(openVenueSetup())}
                  >
                    {t('venuePlan.setup')}
                  </Button>
                )
              }
            >
              {t(`threeDView.${notice}`)}
            </Alert>
          )}
        </Box>
      </NearestItemTooltip>
      {isPreview && <PlaybackBar />}
    </Box>
  );
};

export default ThreeDTopLevelView;
