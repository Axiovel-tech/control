import { expect, test } from '@jest/globals';

import reducer, {
  chooseStage,
  loadVenue,
  loadVenuePlan,
  removeVenuePlan,
  applyAlignment,
  clearAlignment,
} from '~/features/venue-plan/slice';
import type { PlanPoint, Venue } from '~/features/venue-plan/types';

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

test('a new model of the same drawing keeps the alignment, new places of the anchors do not', () => {
  const venue: Venue = {
    id: 'hall',
    name: 'Hall',
    revision: 'b',
    hall: { model: 'hall.glb.gz', textures: ['half'], exposure: 1 },
    stages: [],
  };
  const { payload: alignment } = applyAlignment({
    survey: 'sample',
    matches: [{ plan: [0, 0], cell: { north: 1, east: 2 }, check: false }],
  });
  const state = { plan: squareHall(), alignment };
  expect(reducer(state, loadVenue({ plan: squareHall(), venue }))).toEqual({
    plan: squareHall(),
    venue,
    alignment,
  });
  const anchors = {
    name: 'Tripods',
    places: [{ slot: 0, plan: [0, 0] as PlanPoint, height: 1 }],
  };
  expect(
    reducer(
      state,
      loadVenue({ plan: squareHall(), venue: { ...venue, anchors } })
    ).alignment
  ).toBeUndefined();
  const other = squareHall('Other');
  expect(reducer(state, loadVenue({ plan: other, venue }))).toEqual({
    plan: other,
    venue,
  });
});

test('every show remembers its own stage', () => {
  const first = reducer(undefined, chooseStage({ show: 'A', stage: 'deck' }));
  expect(
    reducer(first, chooseStage({ show: 'B', stage: 'floor' })).stages
  ).toEqual({ A: 'deck', B: 'floor' });
});

test('a new version of the venue keeps the chosen stages', () => {
  const venue = (id: string, revision: string): Venue => ({
    id,
    name: 'Hall',
    revision,
    hall: { model: 'hall.glb.gz', textures: ['half'], exposure: 1 },
    stages: [],
  });
  const load = (id: string, revision: string) =>
    loadVenue({ plan: squareHall(), venue: venue(id, revision) });
  const chosen = reducer(
    reducer(undefined, load('hall', 'a')),
    chooseStage({ show: 'A', stage: 'deck' })
  );
  expect(reducer(chosen, load('hall', 'b')).stages).toEqual({ A: 'deck' });
  expect(reducer(chosen, load('other', 'b')).stages).toBeUndefined();
});
