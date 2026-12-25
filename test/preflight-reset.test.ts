import { describe, expect, test } from '@jest/globals';

import reducer, {
  resetPreflightCheckStatuses,
  setPreflightCheckListItems,
  setPreflightCheckStatus,
} from '~/features/preflight/slice';

describe('reset of the manual preflight checklist', () => {
  test('clears the ticks and keeps the items', () => {
    const items = {
      byId: { props: { id: 'props', label: 'Propellers', groupId: 'g' } },
      order: ['props'],
    };
    const groups = { byId: { g: { id: 'g', label: 'Drones' } }, order: ['g'] };

    let state = reducer(
      undefined,
      setPreflightCheckListItems({ groups, items })
    );
    state = reducer(
      state,
      setPreflightCheckStatus({ id: 'props', checked: true })
    );
    expect(state.checked).toEqual(['props']);

    state = reducer(state, resetPreflightCheckStatuses());
    expect(state).toEqual({ groups, items, checked: [] });
  });
});
