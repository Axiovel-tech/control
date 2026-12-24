/**
 * @file The "RTLS Survey" panel: the operator sketches where the anchors
 * stand, has the server range them against each other and fit their
 * positions, reads the fit and its commit gate, and commits it to the
 * anchors. The survey on screen is the server's state object
 * (X-RTLS-SURVEY); Control keeps only the sketch, per cell.
 *
 * The run, the fit's summary, the gate and the commit stay at the top of the
 * panel at any size: what the operator presses and what answers it are never
 * under a table. Below them the views and the anchor list sit side by side,
 * or one above the other in a panel too narrow for both.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { BackgroundHint } from '@skybrush/mui-components';

import { getRtlsAnchorLock } from '~/features/rtls/selectors';
import { openRtlsLockDialog } from '~/features/rtls/slice';
import {
  acknowledgeRtlsSurveyWarnings,
  setRtlsSurveyInitiatorChange,
  setRtlsSurveySketch,
  statusQueryDelayMs,
  warningsSignature,
} from '~/features/rtls/survey';
import {
  cancelRtlsSurvey,
  commitRtlsSurvey,
  queryRtlsSurvey,
  refitRtlsSurvey,
  startRtlsSurvey,
} from '~/features/rtls/survey-actions';
import {
  clearRtlsSurveyProfile,
  loadRtlsSurveyProfile,
} from '~/features/rtls/survey-profile-actions';
import { getRtlsSurveyProfilePage } from '~/features/rtls/survey-profile-selectors';
import {
  getRtlsSurveyCells,
  getRtlsSurveyPage,
  getRtlsSurveyState,
} from '~/features/rtls/survey-selectors';
import {
  type RtlsSurveySketch,
  withAnchorMoved,
} from '~/features/rtls/survey-sketch';
import { isConnected } from '~/features/servers/selectors';
import { type AppDispatch, type RootState } from '~/store/reducers';

import { anchorNamer } from './survey/labels';
import SurveyAnchorList from './survey/SurveyAnchorList';
import SurveyCommit from './survey/SurveyCommit';
import SurveyGate from './survey/SurveyGate';
import SurveyPlannedCard, { SurveyPlanAlarm } from './survey/SurveyPlannedCard';
import SurveyProfileBar from './survey/SurveyProfileBar';
import SurveyResult from './survey/SurveyResult';
import SurveyRun from './survey/SurveyRun';
import SurveyStored from './survey/SurveyStored';
import SurveyViews from './survey/SurveyViews';

/**
 * The panel width under which the views and the list no longer fit side by
 * side, px: about what the workbench gives a panel opened from the sidebar.
 */
const NARROW_PANEL_PX = 820;

/**
 * Whether an element is narrower than `limit`; `false` until it is measured.
 * The element is given through `ref` when it mounts, which may be after the
 * first render (the panel shows a hint until the anchors are known): it is
 * measured from then on, whenever that is.
 */
const useNarrow = (limit: number) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (element === null || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(([entry]) => {
      setNarrow(entry.contentRect.width < limit);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element, limit]);
  return { ref: setElement, narrow };
};

const RtlsSurveyPanel = () => {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const connected = useSelector(isConnected);
  const cells = useSelector(getRtlsSurveyCells);
  const { fittedRequest, outcome, pending, recentProfiles, statusFailures } =
    useSelector(getRtlsSurveyState);
  const locked = useSelector(getRtlsAnchorLock)?.locked ?? false;
  const { ref, narrow } = useNarrow(NARROW_PANEL_PX);

  const cellKeys = Object.keys(cells).sort();
  const [chosenCell, setChosenCell] = useState<string>();
  const cell =
    chosenCell !== undefined && cellKeys.includes(chosenCell)
      ? chosenCell
      : (cellKeys[0] ?? '');
  const page = useSelector((state: RootState) =>
    getRtlsSurveyPage(state, cell)
  );
  const { anchors, controls, measured, sketch, survey } = page;
  const profile = useSelector((state: RootState) =>
    getRtlsSurveyProfilePage(state, cell)
  );

  // the survey the server holds: as the page opens, after a reconnect, and
  // again after a status request that got no answer
  useEffect(() => {
    if (!connected) {
      return undefined;
    }
    const timer = setTimeout(
      () => void dispatch(queryRtlsSurvey()),
      statusQueryDelayMs(statusFailures)
    );
    return () => {
      clearTimeout(timer);
    };
  }, [connected, dispatch, statusFailures]);

  const nameOf = useMemo(
    () => anchorNamer([...anchors, ...measured], t),
    [anchors, measured, t]
  );

  const setSketch = (next: RtlsSurveySketch) =>
    dispatch(setRtlsSurveySketch({ cell, sketch: next }));

  if (anchors.length === 0) {
    return (
      <BackgroundHint
        header={t('rtlsSurvey.noAnchors.header')}
        text={t('rtlsSurvey.noAnchors.text')}
      />
    );
  }

  const details = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        p: 1,
        ...(narrow
          ? { flex: 'none' }
          : {
              flex: '0 0 clamp(360px, 42%, 640px)',
              minWidth: 0,
              overflow: 'auto',
              borderLeft: 1,
              borderColor: 'divider',
            }),
        '& > *': { flexShrink: 0 },
        '& .MuiTableCell-sizeSmall': {
          px: 1,
          py: 0.5,
          fontVariantNumeric: 'tabular-nums',
        },
      }}
    >
      {profile?.comparison !== undefined && (
        <SurveyPlannedCard
          comparison={profile.comparison}
          profile={profile.profile}
          planTransform={profile.planTransform}
          nameOf={nameOf}
        />
      )}
      <Typography variant='subtitle2'>{t('rtlsSurvey.list.title')}</Typography>
      <SurveyAnchorList
        anchors={anchors}
        sketch={sketch}
        leftOut={page.leftOut}
        restored={page.sketchRestored}
        groupFixed={page.groupFixed}
        nextGroup={page.nextGroup}
        onChange={setSketch}
      />
      <Divider />
      {survey?.fit === undefined ? (
        <SurveyStored anchors={page.stored} nameOf={nameOf} />
      ) : (
        <>
          <Typography variant='subtitle2'>
            {t('rtlsSurvey.result.title')}
          </Typography>
          <SurveyResult
            // a new fit decides anew whether its pair table opens
            key={`${survey.fit.rmsM}-${survey.fit.worstM}`}
            survey={survey}
            nameOf={nameOf}
          />
        </>
      )}
    </Box>
  );

  return (
    <Box
      ref={ref}
      data-testid='rtls-survey-panel'
      data-state={survey?.state}
      data-layout={narrow ? 'narrow' : 'wide'}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        overflow: 'auto',
      }}
    >
      <Box
        data-testid='rtls-survey-header'
        sx={{
          flex: 'none',
          p: 1,
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1,
          '& > *': { minWidth: 0 },
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        {cellKeys.length > 1 && (
          <TextField
            select
            size='small'
            label={t('rtlsSurvey.cell')}
            value={cell}
            onChange={(event) => setChosenCell(event.target.value)}
          >
            {cellKeys.map((key) => (
              <MenuItem key={key} value={key}>
                {key}
              </MenuItem>
            ))}
          </TextField>
        )}
        <SurveyProfileBar
          page={profile}
          recent={recentProfiles}
          nameOf={nameOf}
          onLoad={(loaded) => dispatch(loadRtlsSurveyProfile(cell, loaded))}
          onClear={() => dispatch(clearRtlsSurveyProfile())}
        />
        {page.heldElsewhere && (
          <Alert severity='info' data-testid='rtls-survey-elsewhere'>
            {t('rtlsSurvey.heldElsewhere')}
          </Alert>
        )}
        <SurveyRun
          survey={survey}
          controls={controls}
          outcome={outcome}
          leftOut={page.leftOut}
          hintKeys={page.hintKeys}
          sketchChanged={page.sketchChanged}
          nameOf={nameOf}
          onStart={() => void dispatch(startRtlsSurvey(cell))}
          onCancel={() => void dispatch(cancelRtlsSurvey(cell))}
          onRefit={() => void dispatch(refitRtlsSurvey(cell))}
        />
        {survey !== undefined && (
          <>
            <SurveyCommit
              survey={survey}
              controls={controls}
              offline={page.offline}
              timeReference={page.timeReference}
              initiators={page.initiators}
              currentInitiators={page.currentInitiators}
              changeInitiators={page.changeInitiators}
              locked={locked}
              nameOf={nameOf}
              onChangeInitiators={(value) =>
                dispatch(setRtlsSurveyInitiatorChange(value))
              }
              onCommit={() => void dispatch(commitRtlsSurvey(cell, survey))}
              onLock={() => dispatch(openRtlsLockDialog())}
            />
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: 1,
                width: '100%',
                '&:empty': { display: 'none' },
              }}
            >
              <SurveyGate
                survey={survey}
                nameOf={nameOf}
                acknowledged={page.acknowledged}
                disabled={pending !== undefined}
                onAcknowledge={(value) =>
                  dispatch(
                    acknowledgeRtlsSurveyWarnings(
                      value ? warningsSignature(survey) : undefined
                    )
                  )
                }
              />
              {profile?.comparison !== undefined && (
                <SurveyPlanAlarm
                  comparison={profile.comparison}
                  planned={profile.planned}
                  measured={survey.fit?.anchors}
                  nameOf={nameOf}
                />
              )}
            </Box>
          </>
        )}
      </Box>
      <Box
        data-testid='rtls-survey-body'
        sx={{
          // Never let a long list of warnings squeeze the map into a strip.
          // Short panels scroll as a whole; wide layouts scroll the tables independently.
          flex: narrow ? 'none' : '1 0 430px',
          minHeight: 0,
          display: 'flex',
          ...(narrow ? { flexDirection: 'column' } : { flexDirection: 'row' }),
        }}
      >
        <SurveyViews
          key={cell}
          anchors={anchors}
          sketch={sketch}
          survey={survey}
          measured={measured}
          fittedRequest={fittedRequest}
          nameOf={nameOf}
          profile={profile}
          narrow={narrow}
          onMove={(id, point) => setSketch(withAnchorMoved(sketch, id, point))}
        />
        {details}
      </Box>
    </Box>
  );
};

export default RtlsSurveyPanel;
