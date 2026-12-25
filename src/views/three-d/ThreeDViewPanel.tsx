import { Component } from 'react';

import ThreeDTopLevelView from './ThreeDTopLevelView';

/**
 * The 3D view as a panel of the workbench.
 *
 * A class because the workbench unmounts a covered or closed panel only if it
 * holds a ref to it, and function components take none. While mounted the view
 * costs GPU memory, so it has to go when nobody sees it.
 */
export default class ThreeDViewPanel extends Component {
  render() {
    return <ThreeDTopLevelView />;
  }
}
