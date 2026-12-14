import { expect, test } from '@jest/globals';

import reducer, {
  loadVenuePlan,
  removeVenuePlan,
  applyAlignment,
  clearAlignment,
} from '~/features/venue-plan/slice';
import { squareHall } from './venue-test-store';

test('alignment belongs to this drawing and clears separately', () => {
  const plan = squareHall();
  const state = reducer(undefined, loadVenuePlan(plan));
  const action = applyAlignment({
    survey: 'sample',
    matches: [{ plan: [0, 0], cell: { north: 1, east: 2 }, check: false }],
  });
  expect(reducer(undefined, action)).toEqual({});
  const applied = reducer(state, action);
  expect(applied.alignment).toEqual(action.payload);
  expect(reducer(applied, clearAlignment())).toEqual({ plan });
  expect(reducer(applied, loadVenuePlan(squareHall('Other')))).toEqual({
    plan: squareHall('Other'),
  });
  expect(reducer(applied, removeVenuePlan())).toEqual({});
});
