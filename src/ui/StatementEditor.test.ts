import { describe, expect, it } from 'vitest';
import { createInitialState } from '../app/store';
import { referenceOptions } from './StatementEditor';

describe('statement reference options', () => {
  it('does not expose a private exact endpoint as a point, line or face dependency', () => {
    const base = createInitialState();
    const blocked = base.scene.points[0].id;
    const state = { ...base, pendingSegmentPointIds: [blocked], pendingSegmentStart: blocked };
    const faces = [{ ids: base.scene.points.slice(0, 4).map((point) => point.id) }];
    const options = referenceOptions(state, faces);

    expect(options.some((option) => option.reference.kind === 'point'
      && option.reference.pointId === blocked)).toBe(false);
    expect(options.some((option) => option.reference.kind === 'line'
      && (option.reference.a === blocked || option.reference.b === blocked))).toBe(false);
    expect(options.some((option) => option.reference.kind === 'face'
      && option.reference.refs.includes(blocked))).toBe(false);
    expect(options.some((option) => option.reference.kind === 'point')).toBe(true);
  });
});