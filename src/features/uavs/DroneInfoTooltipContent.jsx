import clsx from 'clsx';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';

import { makeStyles } from '@skybrush/app-theme-mui';
import { StatusPill } from '@skybrush/mui-components';

import { BatteryFormatter } from '~/components/battery';
import BatteryIndicator from '~/components/BatteryIndicator';
import { getBatteryFormatter } from '~/features/settings/selectors';
import { getFloorAmslOfShow } from '~/features/show-height/selectors';
import { UAVAge } from '~/model/uav';
import { formatCoordinateArray, formatNumberSafely } from '~/utils/formatting';
import FlightModeStatusPill from '~/views/uavs/FlightModeStatusPill';

import {
  createSingleUAVStatusSummarySelector,
  getDisplayedHeightByUavId,
  getUAVById,
} from './selectors';

const localCoordinateFormatter = formatCoordinateArray;

const useStyles = makeStyles((theme) => ({
  row: {
    display: 'flex',
    flexDirction: 'row',
    flexWrap: 'no-wrap',
    alignItems: 'baseline',
    margin: theme.spacing(0, -0.5, 0.5, 0),

    '& .muted': {
      color: theme.palette.text.disabled,
    },
  },
  uavIdCell: {
    display: 'inline-block',
    fontWeight: 'bold',
    overflow: 'hidden',
  },
  pill: {
    margin: theme.spacing(0, 0.5, 0, 0),
    verticalAlign: 'text-top',
  },
  statusPill: {
    minWidth: 88 + Number.parseInt(theme.spacing(0.5), 10),
    flex: 1,
  },
  modePill: {
    minWidth: 48,
    flex: 1,
  },
  batteryIndicator: {
    display: 'inline-block',
    flex: 1,
    fontFamily: theme.typography.fontFamily,
    minWidth: 48,
    textAlign: 'left',
    padding: theme.spacing(0, 0.75),
    whiteSpace: 'noWrap',
  },
  altitudeLabel: {
    flex: 1,
    textAlign: 'center',
    whiteSpace: 'noWrap',
    margin: theme.spacing(0, 1, 0, 0),
  },
}));

const naText = <span className='muted'>—</span>;

/**
 * Content for a tooltip that can be shown on the map or 3D views next to a
 * drone, displaying the most important details about the status of the drone.
 */
const DroneInfoTooltipContent = ({
  age,
  batteryFormatter,
  batteryStatus,
  details,
  heading,
  height,
  isHeightAboveFloor,
  label,
  localPosition,
  mode,
  text,
  textSemantics,
}) => {
  const classes = useStyles();
  const hasLocalPosition = localPosition && Array.isArray(localPosition);
  return (
    <>
      <div className={classes.row}>
        <div className={classes.uavIdCell}>{label}</div>
        <div className={classes.batteryIndicator}>
          <BatteryIndicator formatter={batteryFormatter} {...batteryStatus} />
        </div>
        <div>{formatNumberSafely(heading, 1, '°', naText)}</div>
      </div>
      <div className={classes.row}>
        <StatusPill
          inline
          hollow={age === UAVAge.GONE}
          className={clsx(classes.pill, classes.statusPill)}
          status={textSemantics}
        >
          {details || text}
        </StatusPill>
      </div>
      <div className={classes.row}>
        <FlightModeStatusPill
          mode={mode}
          className={clsx(classes.pill, classes.modePill)}
        />
      </div>
      <div className={classes.row}>
        {hasLocalPosition ? (
          localCoordinateFormatter(localPosition)
        ) : (
          <div className={classes.altitudeLabel}>
            {formatNumberSafely(height, 1, ' m', naText)}
            <span className='muted'>
              {'\u00A0'}
              {isHeightAboveFloor ? 'above floor' : 'AHL'}
            </span>
          </div>
        )}
      </div>
    </>
  );
};

DroneInfoTooltipContent.propTypes = {
  age: PropTypes.oneOf(Object.values(UAVAge)),
  batteryFormatter: PropTypes.instanceOf(BatteryFormatter),
  batteryStatus: PropTypes.shape({
    cellCount: PropTypes.number,
    charging: PropTypes.bool,
    voltage: PropTypes.number,
    percentage: PropTypes.number,
  }),
  details: PropTypes.string,
  heading: PropTypes.number,
  height: PropTypes.number,
  isHeightAboveFloor: PropTypes.bool,
  label: PropTypes.string,
  localPosition: PropTypes.arrayOf(PropTypes.number),
  mode: PropTypes.string,
  text: PropTypes.string,
  textSemantics: PropTypes.string,
};

export default connect(
  // mapStateToProps
  () => {
    const statusSummarySelector = createSingleUAVStatusSummarySelector();
    return (state, ownProps) => {
      const uavId = ownProps.id;
      const uav = getUAVById(state, uavId);
      return {
        batteryFormatter: getBatteryFormatter(state),
        heading: uav?.heading,
        height: getDisplayedHeightByUavId(state, uavId),
        isHeightAboveFloor: getFloorAmslOfShow(state) !== undefined,
        label: uavId,
        localPosition: uav?.localPosition,
        missing: !uav,
        mode: uav?.mode,
        ...statusSummarySelector(state, ownProps.id),
      };
    };
  }
)(DroneInfoTooltipContent);
