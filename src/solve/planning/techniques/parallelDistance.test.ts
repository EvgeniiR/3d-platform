import { describe, expect, it } from 'vitest';
import { radAdd, radDiv, radEq, radFromInt, radMul, radSquare } from '../../../math/rad';
import { parseExact } from '../../../math/parse';
import { prepareAngle } from '../../angles/prepare';
import { ANGLE_RULES } from '../../angles/registry';
import { solvePreparedAngle } from '../../angles/solve';
import { auxiliaryId, planeId } from '../../claim/identity';
import { replay } from '../../claim/replay';
import { preparePointPlane } from '../../pointPlane/prepare';
import { solvePreparedPointPlane } from '../../pointPlane/solve';
import { POINT_PLANE_RULES } from '../../rules/pointPlaneRegistry';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../../rules/figureSources';
import { prepareSkew } from '../../skew/prepare';
import { SKEW_RULES } from '../../skew/registry';
import { solvePreparedSkew } from '../../skew/solve';
import { world } from '../../worlds.testSupport';
import { distanceScheme } from './distanceSchemes';
import { structuralIndex } from '../structure';
import { parallelDistance } from './parallelDistance';
import { withTechniques } from './registry';

import { withWitnessRules } from '../ordinaryWitness.testSupport';
import { withCompetitionScope } from '../../claim/competitionScope';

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
  it('replays the apothem argument over positive dimensions, cyclic relabellings and renamed native points', () => {
    for (const [a, h, shift, renamed] of [
      ['6', '4', 0, false],
      ['2', '3', 1, true],
      ['5/2', '7/3', 2, false],
      ['sqrt(2)', '2', 3, true],
    ] as const) {
      const { input, point, face } = pyramid(a, h, shift, renamed),
        prepared = withTechniques([parallelDistance], () => preparePointPlane(input));
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.status);
      expect(Object.values(prepared.source.points).every(({ origin }) => origin === 'given')).toBe(true);
      if (shift === 0) {
        const cold = solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES, limits: { proposals: 1 } });
        expect(cold.status).not.toBe('proved');
      }
      const result = withWitnessRules('parallel-distance-transfer', ['distance.parallel-line', 'section.parallelogram-bimedian'], () =>
        solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES }),
      );
      expect(
        result.status,
        JSON.stringify({
          a,
          h,
          shift,
          status: result.status,
          reason: 'reason' in result ? result.reason : undefined,
          stats: 'stats' in result ? result.stats : undefined,
          errors: 'finalizationRejected' in result ? result.finalizationRejected : undefined,
        }),
      ).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      const distanceSquared = radDiv(
        radMul(radSquare(parseExact(a)), radSquare(parseExact(h))),
        radAdd(radSquare(parseExact(h)), radDiv(radSquare(parseExact(a)), radFromInt(4))!),
      )!;
      expect(radEq(result.squared, distanceSquared)).toBe(true);
      expect(result.checkedProof.applications.some((app) => app.rule === 'distance.parallel-line')).toBe(true);
      expect(result.checkedProof.applications.some((app) => app.rule === 'section.parallelogram-bimedian')).toBe(true);
      expect(result.checkedProof.applications.flatMap(({ introduces }) => introduces).length).toBeLessThanOrEqual(4);
      const altitude = result.checkedProof.applications.find(
        (app) => app.rule === 'metric.right-triangle-altitude' || app.rule === 'metric.foot-line-lengths',
      );
      expect(altitude).toBeDefined();
      expect(
        result.checkedProof.applications.some(
          (app) =>
            app.rule === 'distance.from-foot' &&
            app.premises.some((port) => port.app === altitude!.id && altitude!.outputs[port.output]?.kind === 'length-sq'),
        ),
      ).toBe(true);
      const altitudeAncestors = new Set<string>();
      const visit = (id: string) => {
        if (altitudeAncestors.has(id)) return;
        altitudeAncestors.add(id);
        for (const port of result.applications[id].premises) visit(port.app);
      };
      visit(altitude!.id);
      expect(
        result.checkedProof.applications.some(
          (app) => altitudeAncestors.has(app.id) && app.outputs.some((claim) => claim.kind === 'orthogonal-directions'),
        ),
      ).toBe(true);
      expect(result.checkedProof.applications.some((app) => app.rule.startsWith('volume.'))).toBe(false);
      const root = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!;
      expect(root.outputs[result.checkedProof.root.output]).toMatchObject({
        kind: 'distance-sq',
        point,
        plane: planeId(face as [string, string, string]),
      });
      expect(result.solution.steps.length).toBeLessThanOrEqual(13);
      expect(result.solution.steps.every((step) => step.lines.length > 0 && (step.note?.length ?? 0) > 0)).toBe(true);
      expect(
        replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, { auxiliaries: 4 }, FIGURE_AUTHORITY, {
          context: prepared.context,
        }).ok,
      ).toBe(true);
      const equality = result.checkedProof.applications.find((app) => app.rule === 'distance.parallel-line')!,
        incomplete = { ...result.applications };
      delete incomplete[equality.id];
      expect(
        replay(result.snapshot, result.proof, incomplete, POINT_PLANE_RULES, { auxiliaries: 4 }, FIGURE_AUTHORITY, {
          context: prepared.context,
        }).ok,
      ).toBe(false);
      const withoutAltitude = { ...result.applications };
      delete withoutAltitude[altitude!.id];
      expect(
        replay(result.snapshot, result.proof, withoutAltitude, POINT_PLANE_RULES, { auxiliaries: 4 }, FIGURE_AUTHORITY, {
          context: prepared.context,
        }).ok,
      ).toBe(false);
      if (shift === 0) {
        const limited = solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES, limits: { proposals: 1 } });
        expect(limited.status).toBe('proved');
        if (limited.status !== 'proved') throw Error(limited.status);
        expect(limited.stats.proposals).toBeGreaterThan(1);
      }
    }
  });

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

  it('composes the checked distance with the line-plane sine reading', () => {
    const { input, pt } = pyramid('6', '4'),
      prepared = prepareAngle('angle-line-plane', { ...input, slots: { line: ['A', 'D'].map(pt), plane: ['S', 'C', 'D'].map(pt) } });
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const result = withCompetitionScope(
      {
        id: 'parallel-distance-angle',
        accept: (_owner, _snapshot, proof) =>
          proof.applications.some(({ binding }) => binding.kind === 'distance.affine-scale' && binding.b === 'A') &&
          !proof.applications.some(({ rule }) => rule === 'distance.equal-transfer' || rule === 'section.parallelogram-bimedian'),
      },
      () => solvePreparedAngle(prepared, { rules: ANGLE_RULES }),
    );
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.value.cosSquared, parseExact('9/25'))).toBe(true);
    expect(result.proof.applications.at(-1)!.rule).toBe('angle.line-plane-distance');
    expect(result.proof.applications.some((app) => app.rule === 'distance.equal-transfer')).toBe(false);
    expect(Object.values(result.snapshot.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(3);
    expect(
      Object.values(result.snapshot.points)
        .filter((point) => point.origin === 'auxiliary')
        .some((point) => point.definition.kind === 'midpoint' && [point.definition.a, point.definition.b].sort().join(',') === 'A,B'),
    ).toBe(false);
    expect(result.proof.applications.some((app) => app.rule === 'section.parallelogram-bimedian')).toBe(false);
    expect(result.solution.steps.length).toBeLessThan(12);
    const scale = result.proof.applications.find((app) => app.binding.kind === 'distance.affine-scale' && app.binding.b === 'A')!;
    expect(scale).toBeDefined();
    const incomplete = { ...result.store };
    delete incomplete[scale.id];
    expect(
      replay(result.snapshot, result.candidate, incomplete, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: prepared.context }).ok,
    ).toBe(false);
    expect(result.solution.steps.some((step) => step.lines.some((line) => line.includes('\\sin')))).toBe(true);
    const ordinary = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(
      ordinary.status,
      JSON.stringify({
        stats: 'stats' in ordinary ? ordinary.stats : undefined,
        reason: 'reason' in ordinary ? ordinary.reason : undefined,
        attempts:
          'attempts' in ordinary
            ? ordinary.attempts.map(({ id, found }) => [
                id,
                found.status,
                found.agenda?.proposalWork,
                found.agenda?.rules
                  .filter(({ discoveryProposalCharges }) => discoveryProposalCharges)
                  .sort((a, b) => b.discoveryProposalCharges - a.discoveryProposalCharges)
                  .slice(0, 8),
              ])
            : [],
      }),
    ).toBe('proved');
    if (ordinary.status !== 'proved') throw Error(ordinary.status);
    expect(ordinary.solution.steps.length).toBeLessThan(12);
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
      base = createFigureSnapshot(w.input.scene!, [m, k, apex], {}, {})!,
      scheme = distanceScheme(structuralIndex(base), { spend: () => true }),
      foot = scheme.altitude(m, [apex, k]);
    expect(foot).not.toBeNull();
    expect(scheme.objects.auxiliaries[auxiliaryId({ kind: 'midpoint', a: apex, b: k })]).toBeUndefined();
    expect(Object.values(scheme.objects.auxiliaries).filter((point) => point.definition.kind === 'foot-line')).toHaveLength(1);
  });

  it('does not offer the geometric transfer through the independent volume method', () => {
    const { input } = pyramid('6', '4'),
      prepared = withTechniques([parallelDistance], () => preparePointPlane({ ...input, method: 'volume' }));
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const result = solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.checkedProof.applications.some(({ rule }) => rule === 'distance.from-volume')).toBe(true);
    expect(result.checkedProof.applications.some(({ rule }) => rule === 'distance.parallel-line')).toBe(false);
  });
});

it('transfers a hexagonal-prism distance and composes a skew distance through a parallel plane', () => {
  const prism = world('prism', { n: '6', a: '2', h: '3' }, []),
    pp = (id: string) => prism.points.find((point) => point.id === id)!,
    distance = withTechniques([parallelDistance], () =>
      preparePointPlane({ ...prism.input, method: 'synthetic', slots: { point: [pp('A')], plane: ['B', 'B1', 'E1'].map(pp) } }),
    );
  expect(distance.status).toBe('ready');
  if (distance.status !== 'ready') throw Error(distance.status);
  const measured = withWitnessRules('prism-parallel-distance', ['distance.parallel-line'], () =>
    solvePreparedPointPlane(distance, { rules: POINT_PLANE_RULES }),
  );
  expect(measured.status).toBe('proved');
  if (measured.status !== 'proved') throw Error(measured.status);
  expect(radEq(measured.squared, parseExact('3'))).toBe(true);
  expect(measured.solution.steps.length).toBeLessThanOrEqual(5);
  const cube = world('cube', { a: '2' }, []),
    cp = (id: string) => cube.points.find((point) => point.id === id)!,
    skew = withTechniques([parallelDistance], () =>
      prepareSkew({ ...cube.input, method: 'synthetic', slots: { l1: ['A', 'B'].map(cp), l2: ['C', 'C1'].map(cp) } }),
    );
  expect(skew.status).toBe('ready');
  if (skew.status !== 'ready') throw Error(skew.status);
  const separation = withWitnessRules('skew-parallel-plane', ['distance.lines-plane'], () =>
    solvePreparedSkew(skew, { rules: SKEW_RULES }),
  );
  expect(separation.status).toBe('proved');
  if (separation.status !== 'proved') throw Error(separation.status);
  expect(radEq(separation.squared, parseExact('4'))).toBe(true);
  expect(separation.solution.steps.length).toBeLessThanOrEqual(2);
  expect(
    separation.proof.applications.some(
      (app) => app.binding.kind === 'distance.perpendicular' && app.binding.point === 'C' && app.binding.foot === 'B',
    ),
  ).toBe(true);
  expect(separation.proof.applications.some((app) => app.rule === 'distance.equal-transfer')).toBe(false);
  expect(separation.proof.applications.at(-1)!.rule).toBe('distance.lines-plane');
});
