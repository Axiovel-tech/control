/**
 * @file The plan's numbers as small tables, and the tool that clicks on the
 * drawing add points with.
 */

import Delete from '@mui/icons-material/Delete';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTranslation } from 'react-i18next';

import { removeAt, replaceAt } from '~/features/venue-plan/geometry';
import type { VenuePlan } from '~/features/venue-plan/types';

import NumberField from './NumberField';
import { OpeningsTable, PillarsTable } from './PlanEditTables';

export type PlanEditTool = 'outline' | 'pillar' | 'opening';

type PlanEditorProps = {
  plan: VenuePlan;
  tool?: PlanEditTool;
  onToolChange: (tool?: PlanEditTool) => void;
  onChange: (plan: VenuePlan) => void;
};

const MIN_CORNERS = 3;

const PlanEditor = ({
  plan,
  tool,
  onToolChange,
  onChange,
}: PlanEditorProps) => {
  const { t } = useTranslation();

  return (
    <Box
      data-testid='venue-plan-editor'
      sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}
    >
      <ToggleButtonGroup
        exclusive
        size='small'
        value={tool ?? null}
        data-testid='venue-plan-edit-tool'
        onChange={(_event, value: PlanEditTool | null) =>
          onToolChange(value ?? undefined)
        }
      >
        <ToggleButton value='outline' data-testid='venue-plan-tool-outline'>
          {t('venuePlan.edit.outline')}
        </ToggleButton>
        <ToggleButton value='pillar' data-testid='venue-plan-tool-pillar'>
          {t('venuePlan.edit.pillar')}
        </ToggleButton>
        <ToggleButton value='opening' data-testid='venue-plan-tool-opening'>
          {t('venuePlan.edit.opening')}
        </ToggleButton>
      </ToggleButtonGroup>
      {tool !== undefined && (
        <Typography variant='caption' color='text.secondary'>
          {t(`venuePlan.edit.hint.${tool}`)}
        </Typography>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <TextField
          size='small'
          variant='standard'
          label={t('venuePlan.edit.id')}
          value={plan.id}
          slotProps={{ htmlInput: { 'data-testid': 'venue-plan-edit-id' } }}
          onChange={(event) => onChange({ ...plan, id: event.target.value })}
        />
        <TextField
          size='small'
          variant='standard'
          label={t('venuePlan.edit.name')}
          value={plan.name}
          slotProps={{ htmlInput: { 'data-testid': 'venue-plan-edit-name' } }}
          onChange={(event) => onChange({ ...plan, name: event.target.value })}
        />
        <NumberField
          label={t('venuePlan.edit.northX')}
          value={plan.cellNorth[0]}
          testId='venue-plan-edit-north-x'
          onChange={(x) =>
            onChange({ ...plan, cellNorth: [x, plan.cellNorth[1]] })
          }
        />
        <NumberField
          label={t('venuePlan.edit.northY')}
          value={plan.cellNorth[1]}
          testId='venue-plan-edit-north-y'
          onChange={(y) =>
            onChange({ ...plan, cellNorth: [plan.cellNorth[0], y] })
          }
        />
      </Box>

      <Typography variant='overline'>{t('venuePlan.edit.walls')}</Typography>
      <Table size='small' padding='none' data-testid='venue-plan-walls'>
        <TableBody>
          {plan.walls.map(([x, y], index) => (
            <TableRow key={index}>
              <TableCell>{index + 1}</TableCell>
              <TableCell>
                <NumberField
                  value={x}
                  onChange={(value) =>
                    onChange({
                      ...plan,
                      walls: replaceAt(plan.walls, index, [value, y]),
                    })
                  }
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={y}
                  onChange={(value) =>
                    onChange({
                      ...plan,
                      walls: replaceAt(plan.walls, index, [x, value]),
                    })
                  }
                />
              </TableCell>
              <TableCell align='right'>
                <IconButton
                  size='small'
                  disabled={plan.walls.length <= MIN_CORNERS}
                  aria-label={t('venuePlan.edit.delete')}
                  onClick={() =>
                    onChange({ ...plan, walls: removeAt(plan.walls, index) })
                  }
                >
                  <Delete fontSize='small' />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Typography variant='overline'>{t('venuePlan.edit.pillars')}</Typography>
      <PillarsTable
        pillars={plan.pillars}
        onChange={(pillars) => onChange({ ...plan, pillars })}
      />

      <Typography variant='overline'>{t('venuePlan.edit.openings')}</Typography>
      <OpeningsTable
        openings={plan.openings}
        onChange={(openings) => onChange({ ...plan, openings })}
      />
    </Box>
  );
};

export default PlanEditor;
