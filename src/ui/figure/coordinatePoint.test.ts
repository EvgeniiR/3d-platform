import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../../app/store';
import { planCoordinatePoint, suggestedPointName } from './coordinatePoint';

const bare = () => reducer(createInitialState(), { type: 'set-template', id: 'coordinate-system' }).scene;

describe('the point typed in on the first screen', () => {
  it('names the next free letter when the teacher types none, and keeps the coordinates as typed', () => {
    const plan = planCoordinatePoint(bare(), { name: null, x: '3', y: ' -2 ', z: 'sqrt(2)' });
    expect(plan).toEqual({
      ok: true,
      action: { type: 'add-derived-point', def: { kind: 'coords', x: '3', y: '-2', z: 'sqrt(2)' }, name: 'M', reveal: true },
    });
  });

  it('takes the name the teacher typed, trimmed', () => {
    const plan = planCoordinatePoint(bare(), { name: ' K ', x: '1', y: '2', z: '3' });
    expect(plan.ok && plan.action.name).toBe('K');
  });

  it('suggests a letter that is free after the first point is marked', () => {
    const marked = reducer(reducer(createInitialState(), { type: 'set-template', id: 'coordinate-system' }), {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '1', y: '1', z: '1' },
      name: 'M',
    });
    expect(suggestedPointName(marked.scene)).toBe('N');
  });

  it('refuses a taken name, an empty coordinate and an unreadable one, naming each field', () => {
    const marked = reducer(reducer(createInitialState(), { type: 'set-template', id: 'coordinate-system' }), {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '1', y: '1', z: '1' },
      name: 'M',
    });
    const plan = planCoordinatePoint(marked.scene, { name: 'M', x: '', y: '2', z: '2+' });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(Object.keys(plan.errors).sort()).toEqual(['name', 'x', 'z']);
    expect(plan.errors.name).toContain('M');
  });
});
