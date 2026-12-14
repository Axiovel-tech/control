import { useTheme } from '@mui/material/styles';
import { useSelector } from 'react-redux';

import { schemes } from '~/design/tokens';
import { getCellFrameOnMap } from '~/features/venue-plan/cell-frame';
import {
  getVenuePlan,
  getVenuePlanReferenceCells,
  getVenuePlanRegistration,
} from '~/features/venue-plan/selectors';

import { VenuePlanLayer as VenuePlanLayerPresentation } from './presentation';

type VenuePlanLayerProps = {
  zIndex?: number;
};

/**
 * The venue plan on the map, drawn once the plan is laid over the cell and
 * the cell is on the map.
 */
export const VenuePlanLayer = ({ zIndex }: VenuePlanLayerProps) => {
  const plan = useSelector(getVenuePlan);
  const registration = useSelector(getVenuePlanRegistration);
  const cellFrame = useSelector(getCellFrameOnMap);
  const references = useSelector(getVenuePlanReferenceCells);
  const theme = useTheme();
  const tokens = schemes[theme.palette.mode];

  if (!plan || !registration || !cellFrame) {
    return null;
  }

  return (
    <VenuePlanLayerPresentation
      plan={plan}
      registration={registration}
      references={references}
      cellFrame={cellFrame}
      ink={tokens.ink}
      accent={tokens.primary}
      labelFont={theme.typography.fontFamily}
      zIndex={zIndex}
    />
  );
};
