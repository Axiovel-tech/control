import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import { createSelector } from '@reduxjs/toolkit';

import { ComplexAvatar } from '~/components/avatar';
import { getReverseMissionMapping } from '~/features/mission/selectors';
import { getBatteryFormatter } from '~/features/settings/selectors';
import { JOB_TYPE as SHOW_UPLOAD_JOB_TYPE } from '~/features/show/constants';
import { createSingleUAVStatusSummarySelector } from '~/features/uavs/selectors';
import { getUAVIdsWithFailedUpload } from '~/features/upload/selectors';
import { formatMissionId } from '~/utils/formatting';

/**
 * Connected component that takes a ComplexAvatar and dresses it up to show the
 * status of a single drone, with a warning light in the corner while the last
 * show upload to it failed.
 */
const DroneAvatar = connect(
  // mapStateToProps
  () => {
    const statusSummarySelector = createSingleUAVStatusSummarySelector();

    return createSelector(
      getBatteryFormatter,
      getReverseMissionMapping,
      (state, { id }) => statusSummarySelector(state, id),
      (state, { id }) =>
        getUAVIdsWithFailedUpload(state, SHOW_UPLOAD_JOB_TYPE).includes(id),
      (_state, ownProps) => ownProps,
      (
        batteryFormatter,
        reverseMissionMapping,
        statusSummary,
        hasFailedUpload,
        { hint, id, label, variant = 'full' }
      ) => {
        const props = {
          batteryFormatter,
          ...statusSummary,
          secondaryStatus: hasFailedUpload ? 'warning' : undefined,
        };

        if (!hint && (!label || label === id) && id in reverseMissionMapping) {
          props.hint = formatMissionId(reverseMissionMapping[id]);
        }

        if (variant !== 'full') {
          delete props.batteryStatus;
          delete props.text;
          delete props.details;
        }

        return props;
      }
    );
  }
)(ComplexAvatar);

DroneAvatar.propTypes = {
  id: PropTypes.string,
  variant: PropTypes.oneOf(['full', 'minimal']),
};

export default DroneAvatar;
