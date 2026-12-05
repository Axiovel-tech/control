/**
 * @file The "Venue plan" panel: the hall drawn from its plan file, laid over
 * the anchor cell from the surveyed anchors or from reference points, and a
 * way to find a pillar in the cell with drones standing around it.
 *
 * Nothing here acts on a drone or an anchor. The only command it gives is
 * the operator's "Set show origin here", which moves the show like the
 * map's context menu does.
 */

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import type React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';

import { updateOutdoorShowSettings } from '~/features/show/actions';
import { getOutdoorShowOrientation } from '~/features/show/selectors';
import { getSelectedUAVIds } from '~/features/uavs/selectors';
import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import {
  roundToPickGrid,
  withOpening,
  withPillar,
  withWallCorner,
} from '~/features/venue-plan/geometry';
import {
  type LocateRefusal,
  locateSelectedDrones,
} from '~/features/venue-plan/locate';
import { getPlannedSurveyAnchors } from '~/features/rtls/survey-profile-selectors';
import {
  getVenuePlan,
  getVenuePlanFit,
  getVenuePlanFitSource,
  getVenuePlanLocated,
  getVenuePlanPairs,
  getVenuePlanProfileMismatch,
  getVenuePlanRegistration,
} from '~/features/venue-plan/selectors';
import {
  addVenuePlanReference,
  editVenuePlan,
  loadVenuePlan,
  removeVenuePlanReference,
  setVenuePlanFitSource,
} from '~/features/venue-plan/slice';
import type { PlanPoint, VenuePlan } from '~/features/venue-plan/types';
import type { AppDispatch } from '~/store/reducers';

import LocateSection from './LocateSection';
import PlanDrawing from './PlanDrawing';
import PlanEditor, { type PlanEditTool } from './PlanEditor';
import PlanFileSection from './PlanFileSection';
import RegistrationSection from './RegistrationSection';
import TypedReferenceForm from './TypedReferenceForm';

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <>
    <Divider />
    <Typography variant='overline' sx={{ lineHeight: 1.5 }}>
      {title}
    </Typography>
    {children}
  </>
);

const VenuePlanPanel = () => {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const plan = useSelector(getVenuePlan);
  const fitFrom = useSelector(getVenuePlanFitSource);
  const fitState = useSelector(getVenuePlanFit);
  const pairs = useSelector(getVenuePlanPairs);
  const registration = useSelector(getVenuePlanRegistration);
  const located = useSelector(getVenuePlanLocated);
  const mismatch = useSelector(getVenuePlanProfileMismatch);
  const planned = useSelector(getPlannedSurveyAnchors);
  const cellFrame = useSelector(getCellFrameOnMap);
  const selectedCount = useSelector(getSelectedUAVIds).length;
  const showOrientation = useSelector(getOutdoorShowOrientation);

  const [editing, setEditing] = useState(false);
  const [tool, setTool] = useState<PlanEditTool>();
  const [pending, setPending] = useState<PlanPoint>();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{
    reason: LocateRefusal;
    droneIds?: string[];
  }>();

  const edit = (next: VenuePlan) => dispatch(editVenuePlan(next));

  const pick = (point: PlanPoint) => {
    if (plan === undefined) {
      return;
    }

    const at = roundToPickGrid(point);
    if (tool === 'outline') {
      edit(withWallCorner(plan, at));
    } else if (tool === 'pillar') {
      edit(withPillar(plan, at));
    } else if (pending === undefined) {
      setPending(at);
    } else {
      edit(withOpening(plan, pending, at));
      setPending(undefined);
    }
  };

  const locate = async () => {
    setBusy(true);
    setRefusal(undefined);
    try {
      const outcome = await dispatch(locateSelectedDrones());
      if (outcome.refusal !== undefined) {
        setRefusal({ reason: outcome.refusal, droneIds: outcome.droneIds });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      data-testid='venue-plan-panel'
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        p: 1,
        height: '100%',
        overflow: 'auto',
      }}
    >
      <PlanFileSection
        plan={plan}
        onLoad={(next) => {
          dispatch(loadVenuePlan(next));
          setPending(undefined);
        }}
      />
      {plan === undefined ? (
        <Typography variant='body2' color='text.secondary'>
          {t('venuePlan.start')}
        </Typography>
      ) : (
        <>
          {mismatch !== undefined && (
            <Alert severity='warning' data-testid='venue-plan-venue-mismatch'>
              {t('venuePlan.venueMismatch', mismatch)}
            </Alert>
          )}
          <PlanDrawing
            plan={plan}
            planned={planned}
            pairs={pairs}
            registration={registration}
            located={located?.centre}
            pending={pending}
            onPick={editing && tool !== undefined ? pick : undefined}
          />
          <FormControlLabel
            control={
              <Switch
                size='small'
                checked={editing}
                slotProps={{
                  input: { 'aria-label': t('venuePlan.edit.toggle') },
                }}
                data-testid='venue-plan-edit-toggle'
                onChange={(event) => {
                  setEditing(event.target.checked);
                  setPending(undefined);
                }}
              />
            }
            label={t('venuePlan.edit.toggle')}
          />
          {editing && (
            <PlanEditor
              plan={plan}
              tool={tool}
              onToolChange={(next) => {
                setTool(next);
                setPending(undefined);
              }}
              onChange={edit}
            />
          )}

          <Section title={t('venuePlan.sections.registration')}>
            <RegistrationSection
              fitFrom={fitFrom}
              fitState={fitState}
              pairs={pairs}
              onFitFromChange={(next) => dispatch(setVenuePlanFitSource(next))}
              onRemoveReference={(id) => dispatch(removeVenuePlanReference(id))}
            />
          </Section>

          <Section title={t('venuePlan.sections.locate')}>
            <LocateSection
              plan={plan}
              registration={registration}
              located={located}
              selectedCount={selectedCount}
              busy={busy}
              refusal={refusal}
              showOrientation={showOrientation}
              onLocate={() => void locate()}
              onAddReference={(reference) => {
                if (located !== undefined) {
                  dispatch(
                    addVenuePlanReference({
                      ...reference,
                      cell: located.centre,
                      source: 'drones',
                    })
                  );
                }
              }}
              onSetShowOrigin={
                cellFrame === undefined
                  ? undefined
                  : () => {
                      if (located !== undefined) {
                        const { north, east } = located.centre;
                        dispatch(
                          updateOutdoorShowSettings({
                            origin: cellFrame.toLonLat([north, east]),
                            setupMission: true,
                          })
                        );
                      }
                    }
              }
            />
          </Section>

          <Section title={t('venuePlan.sections.typed')}>
            <TypedReferenceForm
              plan={plan}
              onAdd={(reference) =>
                dispatch(
                  addVenuePlanReference({ ...reference, source: 'typed' })
                )
              }
            />
          </Section>
        </>
      )}
    </Box>
  );
};

export default VenuePlanPanel;
