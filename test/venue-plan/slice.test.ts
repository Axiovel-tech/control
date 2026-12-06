import { describe, expect, it } from '@jest/globals';
import reducer, {
  addVenuePlanReference,
  loadVenuePlan,
  removeVenuePlan,
  removeVenuePlanReference,
  setVenuePlanFitSource,
  setVenuePlanLocated,
} from '~/features/venue-plan/slice';

import { squareHall } from './venue-test-store';

const located = {
  centre: { north: 1, east: 2 },
  spread: 0.4,
  droneIds: ['1', '2'],
};

describe('venue plan slice', () => {
  it('fits from the surveyed anchors until told otherwise', () => {
    const state = reducer(undefined, { type: 'init' });

    expect(state).toEqual({ fitFrom: 'anchors', references: [] });
    expect(reducer(state, setVenuePlanFitSource('points')).fitFrom).toBe(
      'points'
    );
  });

  it('keeps reference points with the plan, and drops them with another plan', () => {
    const plan = squareHall();
    let state = reducer(undefined, loadVenuePlan(plan));
    state = reducer(
      state,
      addVenuePlanReference({
        plan: [1, 1],
        cell: { north: 0, east: 0 },
        source: 'typed',
      })
    );
    state = reducer(state, setVenuePlanLocated(located));
    const [reference] = state.references;

    expect(reference.id).toEqual(expect.any(String));
    expect(reference.source).toBe('typed');

    expect(state.plan).toEqual(plan);
    expect(state.located).toEqual(located);

    expect(
      reducer(state, removeVenuePlanReference(reference.id)).references
    ).toEqual([]);

    state = reducer(state, loadVenuePlan(squareHall('Other')));
    expect(state.references).toEqual([]);
    expect(state.located).toBeUndefined();
  });

  it('removes the plan with its reference points and the located spot', () => {
    let state = reducer(undefined, loadVenuePlan(squareHall()));
    state = reducer(state, setVenuePlanFitSource('points'));
    state = reducer(
      state,
      addVenuePlanReference({
        plan: [1, 1],
        cell: { north: 0, east: 0 },
        source: 'typed',
      })
    );
    state = reducer(state, setVenuePlanLocated(located));
    state = reducer(state, removeVenuePlan());

    expect(state).toEqual({ fitFrom: 'points', references: [] });
  });
});
