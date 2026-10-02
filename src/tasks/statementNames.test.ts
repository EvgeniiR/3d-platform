/**
 * One object, one name.
 *
 * A click on a line hands the reducer the two ends in whatever order the hit test met
 * them, and the statement used to spell that order out: the strip under the drawing said
 * “Edge AB is selected” while the statement next to it read “between lines BA and C₁B₁” — one
 * object, named two ways by one click. A teacher dictates the statement from the screen,
 * so the name may not depend on which side of the figure the ray came from.
 *
 * The sweep is over the parameter the defect lived in: every edge of the figure, and both
 * directions of every edge, rather than the one click that happened to look right.
 */

import { describe, expect, it } from 'vitest';
import { selectionDescription } from '../app/objectActions';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { displayName } from '../math/format';
import { computeFigure, faceBoundaryEdges } from '../model/figure';
import { canonicalEdgeKey, resolveScene } from '../model/scene';
import { resolveStatementReference, statementText } from './statement';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

const cube = (): AppState => createInitialState();

function facesOf(state: AppState) {
  return computeFigure(state.scene, resolveScene(state.scene)).faces;
}

/** Every edge of the figure, and both ways round each of them. */
function edgeClicks(state: AppState): { pair: [string, string]; reversed: [string, string] }[] {
  return faceBoundaryEdges(facesOf(state)).map(([a, b]) => ({ pair: [a, b], reversed: [b, a] }));
}

/** What the strip under the drawing calls this edge — “edge AB”. */
function stripName(state: AppState, pair: [string, string]): string {
  const description = selectionDescription(state.scene, facesOf(state), {
    kind: 'edge',
    key: canonicalEdgeKey(pair[0], pair[1]),
    pointIds: pair,
  });
  if (!description) throw new Error('the edge must have a description');
  return description.label.replace('ребро ', '');
}

describe('the name of a line in the statement', () => {
  it('is the same whichever way the click met the edge', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'angle-lines' }, { type: 'set-active-slot', key: 'l1' });
    for (const { pair, reversed } of edgeClicks(start)) {
      const one = run(start, { type: 'pick-segment', ids: pair });
      const other = run(start, { type: 'pick-segment', ids: reversed });
      const where = pair.join('|');
      expect(other.slots.l1, where).toEqual(one.slots.l1);
      expect(nameInStatement(other, 'l1'), where).toBe(nameInStatement(one, 'l1'));
    }
  });

  it('is the name the strip under the drawing says at the same moment', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'angle-lines' }, { type: 'set-active-slot', key: 'l1' });
    for (const { pair, reversed } of edgeClicks(start)) {
      for (const ids of [pair, reversed]) {
        const picked = run(start, { type: 'pick-segment', ids });
        expect(nameInStatement(picked, 'l1'), ids.join('|')).toBe(stripName(start, ids));
      }
    }
  });

  it('reads the same in the sentence the teacher dictates', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'angle-lines' }, { type: 'set-active-slot', key: 'l1' });
    for (const { pair, reversed } of edgeClicks(start)) {
      const forwards = statementText(run(start, { type: 'pick-segment', ids: pair }));
      const backwards = statementText(run(start, { type: 'pick-segment', ids: reversed }));
      expect(backwards, pair.join('|')).toBe(forwards);
      expect(forwards).toContain(stripName(start, pair));
    }
  });

  it('names a line written into the text the same way as a line chosen for a field', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'angle-lines' }, { type: 'set-active-slot', key: 'l1' });
    for (const { pair, reversed } of edgeClicks(start)) {
      for (const [a, b] of [pair, reversed]) {
        const asReference = resolveStatementReference(start, { kind: 'line', a, b });
        expect(asReference.text, `${a}|${b}`).toBe(stripName(start, [a, b]));
      }
    }
  });

  /**
   * A line brings both of its ends at once even into a field that wants more points, and
   * they enter it named by the figure, so the triangle does not change its name with the
   * side the edge was clicked from.
   */
  it('gives a field of several points the same two ends from either side', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'triangle-area' }, { type: 'set-active-slot', key: 'tri' });
    for (const { pair, reversed } of edgeClicks(start)) {
      const forwards = run(start, { type: 'pick-segment', ids: pair });
      const backwards = run(start, { type: 'pick-segment', ids: reversed });
      expect(backwards.slots.tri, pair.join('|')).toEqual(forwards.slots.tri);
    }
  });

  /**
   * A field shows what it holds, in the order it holds it. The order of a line is settled
   * where the line enters the field, and not again at display time: the chips of «Данные
   * задачи», the label the solver draws on the direction vector and the question over the
   * solution all read the same field, and a name invented for the text alone would
   * disagree with all three.
   */
  it('shows a field of two points as the field holds them', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'angle-lines' }, { type: 'set-active-slot', key: 'l1' });
    const vertices = start.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const [a, b] = [vertices[2], vertices[0]];
    const chosen = run(start, { type: 'pick-point', id: a }, { type: 'pick-point', id: b });
    expect(chosen.slots.l1).toEqual([a, b]);
    expect(nameInStatement(chosen, 'l1')).toBe(
      [a, b].map((id) => displayName(chosen.scene.points.find((point) => point.id === id)!.name)).join(''),
    );
  });

  /**
   * Points chosen one at a time are a list, not a name: «Данные задачи» shows them as the
   * chips the teacher added, in that order, and a field of vertices keeps it.
   */
  it('keeps points chosen one at a time in the order they were chosen', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'triangle-area' }, { type: 'set-active-slot', key: 'tri' });
    const [a, b, c] = start.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const chosen = run(
      start,
      { type: 'pick-point', id: c },
      { type: 'pick-point', id: a },
      { type: 'pick-point', id: b },
    );
    expect(chosen.slots.tri).toEqual([c, a, b]);
  });
});

/** The word the statement shows for that field right now. */
function nameInStatement(state: AppState, key: string): string {
  return resolveStatementReference(state, { kind: 'taskField', key }).text;
}
