import { constructionFootPlane } from '../rules/pilotMetric';
import { expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { constructionFootLine } from '../rules/pilotMetric';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { auxiliaryId, planeId } from '../claim/identity';
import { structuralIndex } from './structure';
import { holds } from '../claim/truth';
import type { PointRecord } from '../claim/types';
import { admitConstructionWorld, constructionCandidates } from './constructionRequests';

const limits = { auxiliaries: 3, depth: 3, enumeration: 32 };
const source = () => createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
const record = (definition: PointRecord['definition'], preferredName = 'H'): PointRecord => ({
  origin: 'auxiliary',
  definition,
  preferredName,
});

it('uses common providers for canonical foot-line and midpoint worlds without granting proof evidence', () => {
  const base = source();
  for (const request of [
    { kind: 'foot-line', point: 'B', line: ['A', 'C'] },
    { kind: 'midpoint', a: 'A', b: 'C' },
  ] as const) {
    const [candidate] = [...constructionCandidates(base, request)];
    const admitted = admitConstructionWorld(base, { [candidate.point]: record(candidate.definition) }, limits);
    expect(admitted.ok).toBe(true);
    if (!admitted.ok) throw Error(admitted.reason);
    expect(admitted.snapshot.sources).toEqual(base.sources);
    expect(admitted.snapshot.admission).toEqual(base.admission);
    expect(base.points[candidate.point]).toBeUndefined();
    expect(Object.isFrozen(admitted.snapshot.points)).toBe(true);
    const checked =
      request.kind === 'midpoint'
        ? constructionMidpoint.check(
            admitted.snapshot,
            { kind: 'construction.midpoint', point: candidate.point, a: request.a, b: request.b },
            [],
          )
        : constructionFootLine.check(
            admitted.snapshot,
            { kind: 'construction.foot-line', point: request.point, line: request.line, foot: candidate.point },
            [],
          );
    expect(checked?.introduces).toEqual([candidate.point]);
    expect(Object.values(admitted.snapshot.sources).some(({ claim }) => 'foot' in claim && claim.foot === candidate.point)).toBe(false);
  }
});

it('selects a missing plane projection through bounded plane carriers, leaving its normal and incidence unproved', () => {
  const scene = templateScene('cube', { a: '4' });
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'C' } });
  const triple = ['K', 'D', 'D1'] as const,
    plane = planeId(triple);
  const base = createFigureSnapshot(scene, ['C', ...triple], { [plane]: { triple } }, {})!;
  const candidates = [...constructionCandidates(base, { kind: 'plane-projection', point: 'C', plane })];
  expect(candidates).toHaveLength(1);
  expect(candidates[0].definition).toEqual({ kind: 'foot-line', point: 'C', line: ['D', 'K'] });
  const candidate = candidates[0];
  const admitted = admitConstructionWorld(base, { [candidate.point]: record(candidate.definition) }, limits);
  if (!admitted.ok) throw Error(admitted.reason);
  expect(holds(admitted.snapshot, { kind: 'line-perp-plane', line: ['C', candidate.point], plane })).toBe(true);
  const index = structuralIndex(admitted.snapshot);
  expect(index.domain).toContain(candidate.point);
  expect(index.foot('C', plane)).toBe(candidate.point);
  expect(index.pointsIn(plane)).toContain(candidate.point);
  expect(index.onLine(['D', 'K'])).toContain(candidate.point);
  expect(Object.values(admitted.snapshot.sources)).toEqual(Object.values(base.sources));
  expect([...constructionCandidates(base, { kind: 'plane-projection', point: 'C', plane, carriers: [['A', 'B']] })]).toEqual([]);
  expect([...constructionCandidates(base, { kind: 'plane-projection', point: 'C', plane: 'missing' })]).toEqual([]);
  expect([...constructionCandidates(base, { kind: 'plane-projection', point: 'D', plane })]).toEqual([]);
  expect([...constructionCandidates(base, { kind: 'definition', definition: { kind: 'foot-plane', point: 'C', plane: triple } })]).toEqual([
    expect.objectContaining({ definition: { kind: 'foot-plane', point: 'C', plane: triple } }),
  ]);
});

it('deduplicates canonical definitions and preserves the issuing world names and full constructor union', () => {
  const base = source();
  const [foot] = [...constructionCandidates(base, { kind: 'foot-line', point: 'B', line: ['A', 'C'] })];
  const [reversedFoot] = [...constructionCandidates(base, { kind: 'foot-line', point: 'B', line: ['C', 'A'] })];
  expect(reversedFoot).toEqual(foot);
  const [first] = [...constructionCandidates(base, { kind: 'midpoint', a: 'A', b: 'C' })];
  const [reversed] = [...constructionCandidates(base, { kind: 'midpoint', a: 'C', b: 'A' })];
  expect(reversed).toEqual(first);
  const admitted = admitConstructionWorld(base, { [first.point]: record(first.definition, 'TeacherCentre') }, limits);
  if (!admitted.ok) throw Error(admitted.reason);
  const repeated = admitConstructionWorld(admitted.snapshot, { [first.point]: record(first.definition, 'OtherName') }, limits);
  if (!repeated.ok) throw Error(repeated.reason);
  expect(repeated.snapshot.id).toBe(admitted.snapshot.id);
  expect(repeated.snapshot.points[first.point].preferredName).toBe('TeacherCentre');
  const next = { kind: 'midpoint', a: first.point, b: 'B' } as const,
    point = auxiliaryId(next);
  const union = admitConstructionWorld(admitted.snapshot, { [point]: record(next) }, { ...limits, auxiliaries: 1 });
  expect(union).toMatchObject({ ok: false, reason: 'auxiliaries' });
});

it('reuses a source definition by its meaning without merging an unrelated coincident definition', () => {
  const scene = templateScene('cube', { a: '4' });
  scene.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } },
  );
  const base = createFigureSnapshot(scene, ['M', 'N'], {}, {})!;
  // Authored midpoint declarations retain the directed division definition at source admission.
  const definition = base.points.M.definition;
  const [candidate] = [...constructionCandidates(base, { kind: 'definition', definition })];
  expect(candidate.point).toBe('M');
  expect(candidate.point).not.toBe('N');
});

it('refuses invalid dependencies and source changes and reports independent constructor limits', () => {
  const base = source();
  expect(admitConstructionWorld(base, { x: record({ kind: 'midpoint', a: 'missing', b: 'A' }) }, limits)).toMatchObject({
    ok: false,
    reason: 'missing-parent',
  });
  expect(
    admitConstructionWorld(
      base,
      {
        x: record({ kind: 'midpoint', a: 'y', b: 'A' }),
        y: record({ kind: 'midpoint', a: 'x', b: 'B' }),
      },
      limits,
    ),
  ).toMatchObject({ ok: false, reason: 'cycle' });
  expect(admitConstructionWorld(base, { A: record({ kind: 'midpoint', a: 'B', b: 'C' }) }, limits)).toMatchObject({
    ok: false,
    reason: 'source-mismatch',
  });
  expect(admitConstructionWorld(base, { x: { ...base.points.A, origin: 'given' } }, limits)).toMatchObject({
    ok: false,
    reason: 'unsupported-definition',
  });
  const [candidate] = [...constructionCandidates(base, { kind: 'midpoint', a: 'A', b: 'C' })];
  for (const [key, reason] of [
    ['auxiliaries', 'auxiliaries'],
    ['depth', 'depth'],
    ['enumeration', 'enumeration'],
  ] as const)
    expect(admitConstructionWorld(base, { [candidate.point]: record(candidate.definition) }, { ...limits, [key]: 0 })).toMatchObject({
      ok: false,
      reason,
    });
  let spent = 0;
  expect([...constructionCandidates(base, { kind: 'midpoint', a: 'A', b: 'C' }, { spend: () => (++spent, false) })]).toEqual([]);
  expect(spent).toBe(1);
});

it('does not propose a construction that is degenerate in the exact model', () => {
  const base = source();
  const pruned = vi.fn();
  // The foot of a point onto a line through it is the point itself; a definition on an undefined point does not resolve.
  expect([...constructionCandidates(base, { kind: 'foot-line', point: 'A', line: ['A', 'B'] }, { spend: () => true, pruned })]).toEqual([]);
  expect([...constructionCandidates(base, { kind: 'foot-line', point: 'Z', line: ['A', 'B'] }, { spend: () => true, pruned })]).toEqual([]);
  expect(pruned).toHaveBeenCalledTimes(2);
  expect([
    ...constructionCandidates(base, { kind: 'foot-line', point: 'C', line: ['A', 'B'] }, { spend: () => true, pruned }),
  ]).toHaveLength(1);
  expect(pruned).toHaveBeenCalledTimes(2);
});

it('proposes a genuine plane foot outside every named carrier and proves it only by its construction rule', () => {
  const scene = templateScene('cube', { a: '4' });
  const triple = ['A', 'B', 'C1'] as const,
    plane = planeId(triple);
  const base = createFigureSnapshot(scene, ['D'], { [plane]: { triple } }, {})!;
  const candidates = [...constructionCandidates(base, { kind: 'plane-projection', point: 'D', plane })];
  expect(candidates).toHaveLength(1);
  expect(candidates[0].definition).toEqual({ kind: 'foot-plane', point: 'D', plane: triple });
  const candidate = candidates[0],
    admitted = admitConstructionWorld(base, { [candidate.point]: record(candidate.definition) }, limits);
  if (!admitted.ok) throw Error(admitted.reason);
  expect(Object.values(admitted.snapshot.sources)).toEqual(Object.values(base.sources));
  const checked = constructionFootPlane.check(
    admitted.snapshot,
    { kind: 'construction.foot-plane', point: 'D', plane, foot: candidate.point },
    [],
  );
  expect(checked?.introduces).toEqual([candidate.point]);
  expect(checked?.outputs).toContainEqual({ kind: 'in-plane', point: candidate.point, plane });
  expect(checked?.outputs.every((claim) => holds(admitted.snapshot, claim))).toBe(true);
});
