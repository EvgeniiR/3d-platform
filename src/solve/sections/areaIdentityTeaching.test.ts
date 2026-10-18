import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { application, ref, world } from '../claim/core.testSupport';
import { resolvePoint } from '../claim/truth';
import type { Application, ReplayedProof } from '../claim/types';
import { checkedTraceTeaching } from './retainedTraceTeachingCore';

function fixture(changed = false) {
  const snapshot = world(),
    triangle = ['A', 'B', 'C'] as const;
  const area = application(
    snapshot,
    { kind: 'area.equilateral', triangle },
    [],
    [{ kind: 'triangle-area-sq', triangle, value: parseExact('3') }],
  );
  const polygon = application(
    snapshot,
    { kind: 'section.area-fan', cycle: triangle, triangles: [triangle] },
    [ref(area)],
    [{ kind: 'polygon-area-sq', cycle: triangle, value: parseExact('3') }],
  );
  const goal = application(
    snapshot,
    { kind: 'section.area-goal', plane: 'base', cycle: triangle },
    [ref(polygon)],
    [{ kind: 'section-area-sq', plane: 'base', cycle: triangle, value: parseExact(changed ? '4' : '3') }],
  );
  const applications = [area, polygon, goal];
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(goal),
    applications,
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
    points: Object.fromEntries(Object.keys(snapshot.points).map((point) => [point, resolvePoint(snapshot, point)!])),
    cost: 3,
  };
  return { snapshot, proof, area, polygon, goal };
}
describe('area identity coverage inside a checked teaching event', () => {
  it('retains triangle, polygon and section applications behind one complete area derivation', () => {
    const f = fixture(),
      b = checkedTraceTeaching(f.snapshot, f.proof, ['area.equilateral']);
    b.stage(
      'area',
      'Area',
      'The complete contour is this triangle.',
      50,
      [f.goal],
      [b.row(f.area, () => String.raw`S=\frac{\sqrt3}{4}s^2=\sqrt3`)],
    );
    const model = b.finish(1);
    expect([...model.stages[0].applications].sort()).toEqual(f.proof.applications.map((a) => a.id).sort());
    expect([...model.stageOf.values()]).toEqual([0, 0, 0]);
  });
  it('rejects identity-only transfers stranded in another teaching stage', () => {
    const f = fixture(),
      b = checkedTraceTeaching(f.snapshot, f.proof, ['area.equilateral']);
    b.stage('area', 'Area', 'Equilateral area.', 30, [f.area], [b.row(f.area, () => String.raw`S=\sqrt3`)]);
    b.stage('identity', 'Section', 'Complete contour.', 30, [f.goal], [b.row(f.goal, () => String.raw`S=\sqrt3`)]);
    expect(() => b.finish(2)).toThrow('section.area-fan:polygon-area-sq');
  });
  it('rejects a changed area and cannot credit arbitrary equal-valued theorems', () => {
    const f = fixture(true),
      b = checkedTraceTeaching(f.snapshot, f.proof, ['area.equilateral']);
    b.stage('area', 'Area', 'Equilateral area.', 30, [f.goal], [b.row(f.area, () => String.raw`S=\sqrt3`)]);
    expect(() => b.finish(1)).toThrow('section.area-goal:section-area-sq');
    const good = fixture(),
      foreign: Application = {
        ...good.polygon,
        rule: 'section.area-rectangle',
        binding: { kind: 'section.area-rectangle', cycle: ['A', 'B', 'C', 'D'] },
      };
    const proof = { ...good.proof, applications: [good.area, foreign, good.goal] };
    const c = checkedTraceTeaching(good.snapshot, proof, ['area.equilateral', 'section.area-rectangle']);
    c.stage('area', 'Area', 'Computed area.', 30, [good.goal], [c.row(good.area, () => String.raw`S=\sqrt3`)]);
    expect(() => c.finish(1)).toThrow('section.area-rectangle:polygon-area-sq');
  });
});
