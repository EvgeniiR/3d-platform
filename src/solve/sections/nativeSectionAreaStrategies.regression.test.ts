import { sectionRenderRoot } from './sectionRendering';
import { sectionProofFixture } from './proof.testSupport';

import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact as q } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';

import { replay } from '../claim/replay';

import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';

import { SECTION_RULES } from './registry';

function input(shape: string, params: Record<string, string>, anchors: readonly string[], edgeShare?: string) {
  let scene = templateScene(shape, params);
  if (edgeShare) scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: edgeShare } }).scene;
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: [...anchors] } }),
    chapter: 'polyhedra' as const,
  };
}

function rejectDeletedPremises(result: ReturnType<typeof run>, kinds: readonly string[]) {
  for (const app of result.proof.applications.filter((a) => kinds.includes(a.rule))) {
    const rule = SECTION_RULES.find((r) => r.id === app.rule)!;
    const premises = app.premises.map((p) => result.store[p.app].outputs[p.output]);
    expect(premises.length).toBeGreaterThan(0);
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          result.snapshot,
          app.binding,
          premises.filter((_, j) => i !== j),
        ),
        app.rule,
      ).toBeNull();
  }
}

describe('native section area recipes through original sources and independent replay', () => {
  it('derives native box triangle areas at rational and radical scales, never sourcing face diagonals', () => {
    for (const [scale, anchors] of [
      ['1/2', ['B', 'D', 'A1']],
      ['sqrt(2)', ['A', 'C', 'B1']],
      ['3', ['B1', 'D1', 'A']],
    ] as const) {
      const result = run(input('cube', { a: scale }, anchors));
      expect(radEq(result.claim.value, radMul(q('3/4'), radSquare(radSquare(q(scale)))))).toBe(true);
      expect(result.recipe.auxiliaries).toEqual({});
      const area = result.proof.applications.find((app) => app.rule === 'area.square-face-diagonals' || app.rule === 'area.equilateral');
      if (!area) throw Error('Expected the area of the equilateral triangle formed by square face diagonals');
      if (area.rule === 'area.square-face-diagonals') {
        expect(area.premises.map((ref) => result.store[ref.app].outputs[ref.output].kind)).toEqual([
          'square',
          'square',
          'square',
          'length-sq',
        ]);
      } else expect(result.proof.applications.filter((a) => a.rule === 'metric.pythagoras')).toHaveLength(3);
      rejectDeletedPremises(result, [area.rule, 'incidence.noncollinear-plane', 'section.boundary', 'section.area-goal']);
    }
  });

  it.each([
    [{ a: '3', b: '4', c: '5' }, ['A1', 'D', 'B'], '769/4'],
    [{ a: '3', b: '4', c: '12' }, ['B', 'D', 'A1'], '936'],
    [{ a: '1/2', b: '3', c: '4' }, ['A1', 'C1', 'B'], '601/16'],
  ] as const)('derives unequal box corner areas by projecting the altitude onto a right triangle', (params, anchors, expected) => {
    const result = run(input('box', params, anchors));
    expect(radEq(result.claim.value, q(expected))).toBe(true);
    expect(result.recipe.ruleIds).toEqual(expect.arrayContaining(['perpendicular.three', 'area.projected-right-triangle']));
    expect(result.recipe.ruleIds).not.toContain('area.heron');
    expect(Object.values(result.recipe.auxiliaries).map((point) => point.definition.kind)).toEqual(['foot-line']);
    rejectDeletedPremises(result, ['perpendicular.three', 'area.projected-right-triangle']);
  });

  it('keeps the same altitude argument when a ratio point names the plane instead of a corner', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '12' });
    const { scene: edited, id: point } = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'D', t: '1/3' } });
    const result = run(assembleSolveInput({ scene: edited, taskKind: 'section', slots: { plane: ['B', point, 'A1'] } }));
    expect(radEq(result.claim.value, q('936'))).toBe(true);
    expect(result.recipe.ruleIds).toContain('area.projected-right-triangle');
    const lines = result.solution.steps.flatMap((step) => step.lines);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^AH=.+\\dfrac\{12\}\{5\}$/),
        expect.stringMatching(/^A_\{1\}H=.+\\dfrac\{12\\sqrt\{26\}\}\{5\}$/),
        expect.stringMatching(/^S_.+=.+6\\sqrt\{26\}$/),
      ]),
    );
    expect(lines.join(' ')).not.toMatch(/\\left\(S_.*\\right\)\^2/);
    expect(result.derivation.gaps).toEqual([]);
  });

  it('offers the median of the base of the isosceles triangle beside its three derived lengths', () => {
    // At the midpoint of the edge Heron rates better (210 against 224); a third of the edge is where the median wins.
    const result = run(input('cube', { a: '2' }, ['B', 'D', 'M'], '1/3'));
    expect(radEq(result.claim.value, q('44/9'))).toBe(true);
    // The only auxiliary point is the midpoint of the base BD, whose median is the altitude.
    expect(Object.values(result.recipe.auxiliaries).map((record) => record.definition)).toEqual([{ kind: 'midpoint', a: 'B', b: 'D' }]);
    const kinds = result.recipe.demands.map((demand) => demand.binding.kind);
    expect(kinds).toEqual(expect.arrayContaining(['metric.isosceles-altitude', 'area.base-altitude']));
    expect(kinds).not.toContain('area.heron');
    rejectDeletedPremises(result, ['metric.isosceles-altitude', 'area.base-altitude']);
  });

  it('proves the fourth rectangle vertex and derives each adjacent metric with no auxiliary but the centre of a diameter', () => {
    const fixtures = [
      { original: input('box', { a: '3', b: '4', c: '5' }, ['A', 'C', 'A1']), square: '625' },
      { original: input('cube', { a: '3' }, ['A', 'B', 'C1']), square: '162' },
      { original: input('box', { a: '3', b: '4', c: '5' }, ['A', 'D', 'C1']), square: '544' },
      // The long diagonal AD of the hexagon is a diameter: its midpoint is the centre, the one auxiliary of the shortest argument
      // (objective 106 against 126 for the argument with no auxiliary point, which reads AD from the inscribed right angle).
      { original: input('prism', { n: '6', a: '3', h: '4' }, ['A', 'D', 'A1']), square: '576', centre: ['A', 'D'] },
      { original: input('prism', { n: '6', a: '3', h: '4' }, ['A', 'C', 'A1']), square: '432' },
    ];
    for (const { original, square, centre } of fixtures) {
      const result = run(original);
      expect(radEq(result.claim.value, q(square))).toBe(true);
      expect(Object.values(result.recipe.auxiliaries).map((record) => record.definition)).toEqual(
        centre ? [{ kind: 'midpoint', a: centre[0], b: centre[1] }] : [],
      );
      expect(result.proof.applications.some((a) => a.rule === 'section.parallel-membership')).toBe(true);
      rejectDeletedPremises(result, ['section.parallel-membership', 'section.area-rectangle', 'section.boundary']);
    }
  });

  it('keeps order-independent answers and refuses a changed cycle or deleted evidence on replay', () => {
    const first = run(input('box', { a: '3', b: '4', c: '5' }, ['A', 'C', 'A1']));
    const second = run(input('box', { a: '3', b: '4', c: '5' }, ['A1', 'C', 'A']), 'traces');
    expect(second.proof.context.method).toBe('traces');
    expect(radEq(first.claim.value, second.claim.value)).toBe(true);
    const boundary = first.proof.applications.find((app) => app.binding.kind === 'section.boundary')!;
    const broken = { ...first.store, [boundary.id]: { ...boundary, premises: boundary.premises.slice(1) } };
    expect(
      replay(first.snapshot, first.candidate, broken, SECTION_RULES, { auxiliaries: 3, goalCorners: 0 }, SECTION_AUTHORITY, {
        context: first.context,
        goalPolicy: sectionGoalPolicy(first.snapshot, first.context),
      }).ok,
    ).toBe(false);
    const bad = { ...first.recipe, cycle: ['A', 'C1', 'C', 'A1'] };
    expect(() => sectionRenderRoot(first.proof, bad)).toThrow();
    for (const app of first.proof.applications)
      for (const claim of app.outputs)
        if (claim.kind === 'length-sq' && app.rule === 'source.admit') {
          expect(['A', 'A1', 'B', 'B1', 'C', 'C1', 'D', 'D1'].includes(claim.segment[0])).toBe(true);
          const source = app.binding.kind === 'source.admit' && first.snapshot.sources[app.binding.source];
          expect(source && source.origin.kind).toBe('template');
        }
  });
});

const run = (input: Parameters<typeof sectionProofFixture>[0], method: 'synthetic' | 'traces' = 'synthetic') =>
  sectionProofFixture(input, method);
