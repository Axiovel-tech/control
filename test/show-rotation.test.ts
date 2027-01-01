import { describe, expect, it } from '@jest/globals';

import type { ShowSpecification } from '@skybrush/show-format';

import showReducer, {
  loadingPromiseFulfilled,
  setOutdoorShowOrientation,
} from '~/features/show/slice';

const spec = {} as ShowSpecification;

const orientationAfterLoading = (
  first: string | undefined,
  second: { url?: string; adapted?: boolean }
) => {
  let state = showReducer(undefined, { type: '@@INIT' });
  state = showReducer(state, loadingPromiseFulfilled({ spec, url: first }));
  state = showReducer(state, setOutdoorShowOrientation('12.0'));
  state = showReducer(state, loadingPromiseFulfilled({ spec, ...second }));
  return state.environment.outdoor.coordinateSystem.orientation;
};

describe('rotation of the show when a show is loaded', () => {
  it('goes back to zero for a different show', () => {
    expect(
      orientationAfterLoading('file:///a.gdm', { url: 'file:///b.gdm' })
    ).toBe('0');
  });

  it('is kept when the same file is reloaded', () => {
    expect(
      orientationAfterLoading('file:///a.gdm', { url: 'file:///a.gdm' })
    ).toBe('12.0');
  });

  it('goes back to zero when it is unknown where the show came from', () => {
    expect(orientationAfterLoading(undefined, {})).toBe('0');
  });

  it('is kept when the show was adapted in the show configurator', () => {
    expect(orientationAfterLoading('file:///a.gdm', { adapted: true })).toBe(
      '12.0'
    );
  });
});
