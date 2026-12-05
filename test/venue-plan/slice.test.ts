import { describe, expect, it } from '@jest/globals';
import { createEmptyVenuePlan } from '~/features/venue-plan/plan-file';
import reducer, {
  addVenuePlanReference,
  editVenuePlan,
  loadVenuePlan,
  removeVenuePlanReference,
  setVenuePlanFitSource,
  setVenuePlanLocated,
} from '~/features/venue-plan/slice';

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

  it('keeps reference points while the plan is edited, and drops them with a new plan', () => {
    const plan = createEmptyVenuePlan('Hall');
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

    state = reducer(state, editVenuePlan({ ...plan, name: 'Renamed' }));
    expect(state.plan?.name).toBe('Renamed');
    expect(state.references).toHaveLength(1);
    expect(state.located).toEqual(located);

    expect(
      reducer(state, removeVenuePlanReference(reference.id)).references
    ).toEqual([]);

    state = reducer(state, loadVenuePlan(createEmptyVenuePlan('Other')));
    expect(state.references).toEqual([]);
    expect(state.located).toBeUndefined();
  });
});
