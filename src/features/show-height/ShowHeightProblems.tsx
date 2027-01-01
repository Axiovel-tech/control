import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { getShowHeightProblems } from './selectors';

/**
 * The drones that will refuse to take off from where they stand, those whose box
 * may be wrong and those whose height was not read, one line for each problem.
 */
const ShowHeightProblems = () => {
  const { t } = useTranslation();
  const problems = useSelector(getShowHeightProblems);
  return problems.map(({ kind, uavIds }) => (
    <span
      key={kind}
      data-testid='show-height-problem'
      data-kind={kind}
      style={{ display: 'block' }}
    >
      {t(`showHeight.problem.${kind}`, { drones: uavIds.join(', ') })}
    </span>
  ));
};

export default ShowHeightProblems;
