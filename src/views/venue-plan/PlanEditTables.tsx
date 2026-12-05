import Delete from '@mui/icons-material/Delete';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import { useTranslation } from 'react-i18next';

import { removeAt, replaceAt } from '~/features/venue-plan/geometry';
import { isPillarShape } from '~/features/venue-plan/plan-file';
import type {
  VenuePlanOpening,
  VenuePlanPillar,
} from '~/features/venue-plan/types';

import NumberField from './NumberField';

const SHAPES = ['box', 'diamond', 'round'] as const;

/** Kinds offered for a new opening; a file may carry others. */
const OPENING_KINDS = ['entrance', 'door', 'window'];

const TextCell = ({
  value,
  width = 80,
  error = false,
  onChange,
}: {
  value: string;
  width?: number;
  /** The value cannot be saved as it is, such as a pillar id used twice. */
  error?: boolean;
  onChange: (value: string) => void;
}) => (
  <TextField
    size='small'
    variant='standard'
    value={value}
    error={error}
    sx={{ width }}
    onChange={(event) => onChange(event.target.value)}
  />
);

const DeleteCell = ({ onDelete }: { onDelete: () => void }) => {
  const { t } = useTranslation();
  return (
    <TableCell align='right'>
      <IconButton
        size='small'
        aria-label={t('venuePlan.edit.delete')}
        onClick={onDelete}
      >
        <Delete fontSize='small' />
      </IconButton>
    </TableCell>
  );
};

export const PillarsTable = ({
  pillars,
  onChange,
}: {
  pillars: VenuePlanPillar[];
  onChange: (pillars: VenuePlanPillar[]) => void;
}) => {
  const { t } = useTranslation();
  const update = (index: number, pillar: VenuePlanPillar) =>
    onChange(replaceAt(pillars, index, pillar));

  return (
    <Table size='small' padding='none' data-testid='venue-plan-pillars'>
      <TableHead>
        <TableRow>
          <TableCell>{t('venuePlan.edit.id')}</TableCell>
          <TableCell>x</TableCell>
          <TableCell>y</TableCell>
          <TableCell>{t('venuePlan.edit.width')}</TableCell>
          <TableCell>{t('venuePlan.edit.depth')}</TableCell>
          <TableCell>{t('venuePlan.edit.shape')}</TableCell>
          <TableCell />
        </TableRow>
      </TableHead>
      <TableBody>
        {pillars.map((pillar, index) => {
          const { id, center, size } = pillar;
          return (
            <TableRow key={index}>
              <TableCell>
                <TextCell
                  value={id}
                  width={48}
                  error={
                    id === '' ||
                    pillars.some(
                      (other, position) => position !== index && other.id === id
                    )
                  }
                  onChange={(value) => update(index, { ...pillar, id: value })}
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={center[0]}
                  width={56}
                  onChange={(x) =>
                    update(index, { ...pillar, center: [x, center[1]] })
                  }
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={center[1]}
                  width={56}
                  onChange={(y) =>
                    update(index, { ...pillar, center: [center[0], y] })
                  }
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={size[0]}
                  width={48}
                  onChange={(width) => {
                    if (width > 0) {
                      update(index, { ...pillar, size: [width, size[1]] });
                    }
                  }}
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={size[1]}
                  width={48}
                  onChange={(depth) => {
                    if (depth > 0) {
                      update(index, { ...pillar, size: [size[0], depth] });
                    }
                  }}
                />
              </TableCell>
              <TableCell>
                <TextField
                  select
                  size='small'
                  variant='standard'
                  value={pillar.shape ?? 'box'}
                  onChange={(event) => {
                    if (isPillarShape(event.target.value)) {
                      update(index, { ...pillar, shape: event.target.value });
                    }
                  }}
                >
                  {SHAPES.map((shape) => (
                    <MenuItem key={shape} value={shape}>
                      {t(`venuePlan.shape.${shape}`)}
                    </MenuItem>
                  ))}
                </TextField>
              </TableCell>
              <DeleteCell onDelete={() => onChange(removeAt(pillars, index))} />
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
};

export const OpeningsTable = ({
  openings,
  onChange,
}: {
  openings: VenuePlanOpening[];
  onChange: (openings: VenuePlanOpening[]) => void;
}) => {
  const { t } = useTranslation();
  const update = (index: number, opening: VenuePlanOpening) =>
    onChange(replaceAt(openings, index, opening));

  return (
    <Table size='small' padding='none' data-testid='venue-plan-openings'>
      <TableHead>
        <TableRow>
          <TableCell>{t('venuePlan.edit.kind')}</TableCell>
          <TableCell colSpan={2}>{t('venuePlan.edit.from')}</TableCell>
          <TableCell colSpan={2}>{t('venuePlan.edit.to')}</TableCell>
          <TableCell>{t('venuePlan.edit.label')}</TableCell>
          <TableCell />
        </TableRow>
      </TableHead>
      <TableBody>
        {openings.map((opening, index) => {
          const { kind, from, to } = opening;
          return (
            <TableRow key={index}>
              <TableCell>
                <TextField
                  select
                  size='small'
                  variant='standard'
                  value={kind}
                  onChange={(event) =>
                    update(index, { ...opening, kind: event.target.value })
                  }
                >
                  {[...new Set([...OPENING_KINDS, kind])].map((option) => (
                    <MenuItem key={option} value={option}>
                      {option}
                    </MenuItem>
                  ))}
                </TextField>
              </TableCell>
              <TableCell>
                <NumberField
                  value={from[0]}
                  width={52}
                  onChange={(x) =>
                    update(index, { ...opening, from: [x, from[1]] })
                  }
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={from[1]}
                  width={52}
                  onChange={(y) =>
                    update(index, { ...opening, from: [from[0], y] })
                  }
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={to[0]}
                  width={52}
                  onChange={(x) =>
                    update(index, { ...opening, to: [x, to[1]] })
                  }
                />
              </TableCell>
              <TableCell>
                <NumberField
                  value={to[1]}
                  width={52}
                  onChange={(y) =>
                    update(index, { ...opening, to: [to[0], y] })
                  }
                />
              </TableCell>
              <TableCell>
                <TextCell
                  value={opening.label ?? ''}
                  width={96}
                  onChange={(label) =>
                    update(index, {
                      kind,
                      from,
                      to,
                      ...(label === '' ? {} : { label }),
                    })
                  }
                />
              </TableCell>
              <DeleteCell
                onDelete={() => onChange(removeAt(openings, index))}
              />
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
};
