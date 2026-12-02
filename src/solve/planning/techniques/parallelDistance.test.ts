import { describe, expect, it } from 'vitest';
import { radEq } from '../../../math/rad';
import { parseExact } from '../../../math/parse';
import { auxiliaryId } from '../../claim/identity';
import { preparePointPlane } from '../../pointPlane/prepare';
import { solvePreparedPointPlane } from '../../pointPlane/solve';
import { POINT_PLANE_RULES } from '../../rules/pointPlaneRegistry';
import { FIGURE_AUTHORITY } from '../../rules/figureSources';
import { replay } from '../../claim/replay';
import { preparePointLine } from '../../pointLine/prepare';
import { solvePreparedPointLine } from '../../pointLine/solve';
import { POINT_LINE_RULES } from '../../pointLine/registry';
import { prepareSkew } from '../../skew/prepare';
import { SKEW_RULES } from '../../skew/registry';
import { solvePreparedSkew } from '../../skew/solve';
import { world } from '../../worlds.testSupport';

function pyramid(a: string, h: string, shift = 0, renamed = false) {
  const w = world('pyramid', { n: '4', a, h }, []);
  if (renamed) {
    const labels: Record<string, string> = { A: 'U', B: 'V', C: 'W', D: 'X', S: 'T' };
    for (const point of w.input.scene!.points) point.name = labels[point.id] ?? point.name;
    for (const point of w.points) point.name = labels[point.id] ?? point.name;
  }
  const at = (index: number) => ['A', 'B', 'C', 'D'][(index + shift) % 4],
    pt = (id: string) => w.points.find((point) => point.id === id)!,
    point = at(0),
    face = ['S', at(2), at(3)],
    input = { ...w.input, method: 'synthetic' as const, slots: { point: [pt(point)], plane: face.map(pt) } };
  return { input, point, face, pt, at };
}

describe('equal-distance transfer along a parallel to the plane', () => {
  it('keeps native cube distance and common-perpendicular arguments available in the enlarged pool', () => {
    const w = world('cube', { a: '2' }, []),
      pt = (id: string) => w.points.find((point) => point.id === id)!,
      distance = preparePointPlane({ ...w.input, method: 'synthetic', slots: { point: [pt('C1')], plane: ['A1', 'B', 'D'].map(pt) } });
    expect(distance.status).toBe('ready');
    if (distance.status !== 'ready') throw Error(distance.status);
    const solved = solvePreparedPointPlane(distance, { rules: POINT_PLANE_RULES });
    expect(solved.status).toBe('proved');
    if (solved.status !== 'proved') throw Error(solved.status);
    expect(radEq(solved.squared, parseExact('16/3'))).toBe(true);
    expect(solved.solution.steps.length).toBeLessThanOrEqual(8);
    const skew = prepareSkew({ ...w.input, method: 'synthetic', slots: { l1: ['A', 'B'].map(pt), l2: ['C', 'C1'].map(pt) } });
    expect(skew.status).toBe('ready');
    if (skew.status !== 'ready') throw Error(skew.status);
    const skewSolved = solvePreparedSkew(skew, { rules: SKEW_RULES });
    expect(skewSolved.status).toBe('proved');
    if (skewSolved.status !== 'proved') throw Error(skewSolved.status);
    expect(radEq(skewSolved.squared, parseExact('4'))).toBe(true);
    expect(skewSolved.solution.steps.length).toBeLessThanOrEqual(4);
  });

  it('declares only the selected semantic foot and no speculative isosceles midpoint', () => {
    const w = world('pyramid', { n: '4', a: '6', h: '4' }, [
        { name: 'M', a: 'A', b: 'B' },
        { name: 'K', a: 'C', b: 'D' },
      ]),
      named = (name: string) => w.points.find((point) => point.name === name)!.id,
      m = named('M'),
      k = named('K'),
      apex = named('S'),
      pt = (id: string) => w.points.find((point) => point.id === id)!,
      task = preparePointLine({
        ...w.input,
        method: 'synthetic',
        slots: { point: [pt(m)], line: [pt(apex), pt(k)] },
      });
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.status);
    const result = solvePreparedPointLine(task, { rules: POINT_LINE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squared, parseExact('576/25'))).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
    expect(
      replay(result.snapshot, result.candidate, result.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      }).ok,
    ).toBe(true);
    const introduced = [...new Set(result.proof.applications.flatMap((application) => application.introduces))];
    expect(introduced.length).toBeLessThanOrEqual(3);
    expect(introduced).not.toContain(auxiliaryId({ kind: 'midpoint', a: apex, b: k }));
    for (const point of introduced) {
      const definition = result.snapshot.points[point].definition;
      if (definition.kind === 'midpoint') expect([definition.a, definition.b].sort()).not.toEqual([apex, k].sort());
    }
  });

  it('does not offer the geometric transfer through the independent volume method', () => {
    const { input } = pyramid('6', '4'),
      prepared = preparePointPlane({ ...input, method: 'volume' });
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const result = solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.checkedProof.applications.some(({ rule }) => rule === 'distance.from-volume')).toBe(true);
    expect(result.checkedProof.applications.some(({ rule }) => rule === 'distance.parallel-line')).toBe(false);
  });
});
