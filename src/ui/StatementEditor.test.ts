import { describe, expect, it } from 'vitest';
import { createInitialState } from '../app/store';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/scene';
import { resolveStatementReference } from '../tasks/statement';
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

  /**
   * The list is a promise of what the token will say. A face traversal that runs B→A used
   * to offer «Прямая BA» and insert a token reading AB, so the teacher chose one name from
   * the list and read another out of the statement.
   */
  it('offers a line under the name its own token will show', () => {
    const state = createInitialState();
    const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
    const lines = referenceOptions(state, faces).filter((option) => option.reference.kind === 'line');
    expect(lines.length).toBeGreaterThan(0);
    for (const option of lines) {
      expect(option.label).toBe(`Прямая ${resolveStatementReference(state, option.reference).text}`);
    }
  });
});