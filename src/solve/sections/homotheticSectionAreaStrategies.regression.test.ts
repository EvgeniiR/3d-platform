import { sectionRenderRoot } from './sectionRendering';
import { rebuild } from './prepare.testSupport';
import { sectionProofFixture } from './proof.testSupport';
import { boundaryAreaSq, checkedSectionBoundary } from './boundary.testSupport';

import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { rootValue } from '../../math/format';
import { parseExact as q } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';

import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { solve } from '../solvers';

import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';

import { composeSectionRules, SECTION_RULES } from './registry';
import { positionPlaneDirections } from '../rules/positions';
import { areaRegularFan, areaTrianglePolygon } from '../rules/solidMeasures';
import { SECTION_AREA_RELATION_RULES } from '../rules/sectionAreaRelations';
import type { SlotValue } from '../types';

const RULES = composeSectionRules(
  SECTION_RULES,
  [positionPlaneDirections, areaRegularFan, areaTrianglePolygon],
  SECTION_AREA_RELATION_RULES,
);
type Orbit = 'level4' | 'level6' | 'line' | 'three' | 'directions' | 'plane';
function input(orbit: Orbit, a = '4', h = '3', reverse = false, share = '1/2') {
  let scene = templateScene('pyramid', { n: orbit === 'level4' ? '4' : orbit === 'level6' ? '6' : '3', a, h });
  function division(name: string, first: string, second: string, t: string) {
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: first, b: second, t } }).scene;
  }
  let plane: SlotValue;
  if (orbit === 'level4' || orbit === 'level6') {
    for (const [i, vertex] of ['A', 'B', 'C'].entries())
      division(`M${i}`, reverse ? vertex : 'S', reverse ? 'S' : vertex, reverse ? '2/3' : '1/3');
    plane = reverse ? ['M2', 'M1', 'M0'] : ['M0', 'M1', 'M2'];
  } else if (orbit === 'line' || orbit === 'three') {
    const points = orbit === 'line' ? ['M', 'N'] : ['M', 'N', 'P'];
    for (const [at, point] of points.entries()) {
      const vertex = ['S', 'B', 'A'][at];
      division(point, reverse ? vertex : 'C', reverse ? 'C' : vertex, reverse ? `1-(${share})` : share);
    }
    plane =
      orbit === 'three'
        ? reverse
          ? points.reverse()
          : points
        : { form: 'parallel-line', refs: reverse ? ['N', 'M', 'A', 'S'] : ['M', 'N', 'S', 'A'] };
  } else if (orbit === 'directions') {
    division('M', reverse ? 'A' : 'S', reverse ? 'S' : 'A', reverse ? '2/3' : '1/3');
    scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'C' } }).scene;
    plane = { form: 'parallel-lines', refs: reverse ? ['M', 'K', 'B', 'K', 'A'] : ['M', 'A', 'K', 'B', 'K'] };
  } else {
    division('K', reverse ? 'C' : 'S', reverse ? 'S' : 'C', reverse ? '2/3' : '1/3');
    plane = { form: 'parallel-plane', refs: reverse ? ['K', 'B', 'S', 'A'] : ['K', 'S', 'A', 'B'] };
  }
  return { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane } }), chapter: 'polyhedra' as const };
}

function rejectDeletedPremises(result: ReturnType<typeof run>, kinds: readonly string[]) {
  for (const app of result.proof.applications.filter((a) => kinds.includes(a.rule))) {
    const rule = RULES.find((r) => r.id === app.rule)!;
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

const SCALES = [
  ['4', '3', '1', false],
  ['2', '3/2', '1/2', true],
  ['4sqrt(2)', '3sqrt(2)', 'sqrt(2)', false],
] as const;

describe('homothetic section recipes with original sources and independent replay', () => {
  it('proves every admitted orbit at rational and radical scales with all actual ray divisions', () => {
    const cases = [
      ['level4', '256/81', 1],
      ['level6', '64/3', 3],
      ['plane', '1984/243', 2],
    ] as const;
    for (const [orbit, areaSq, goals] of cases)
      for (const [a, h, scale, reverse] of SCALES) {
        const result = run(input(orbit, a, h, reverse), reverse ? 'traces' : 'synthetic');
        expect(radEq(result.claim.value, radMul(q(areaSq), radSquare(radSquare(q(scale)))))).toBe(true);
        expect(result.recipe.goalCorners).toHaveLength(goals);
        expect(Object.keys(result.recipe.auxiliaries).length - goals).toBeLessThanOrEqual(3);
        expect(result.proof.applications.some((app) => app.rule === 'section.area-homothety')).toBe(true);
        if (orbit === 'plane') {
          expect(result.recipe.ruleIds).not.toContain('area.heron');
          expect(result.solution.steps.length).toBeLessThanOrEqual(5);
        }
        expect(result.recipe.traceEvents.filter((event) => event.kind === 'parallel')).toHaveLength(goals);
        const sourceFacts = new Set(Object.values(result.snapshot.sources).map((source) => factKey(source.claim)));
        const homothety = result.proof.applications.find((app) => app.rule === 'section.area-homothety')!;
        const premises = homothety.premises.map((p) => result.store[p.app].outputs[p.output]);
        expect(premises.filter((p) => p.kind === 'division')).toHaveLength(result.recipe.cycle.length);
        for (const goal of result.recipe.goalCorners) {
          const share = premises.find((p) => p.kind === 'division' && p.point === goal.point)!;
          expect(sourceFacts.has(factKey(share))).toBe(false);
        }
        rejectDeletedPremises(result, ['section.area-homothety', 'incidence.convex-triangle', 'section.area-goal']);
      }
  });

  it.each(['line', 'three'] as const)('chooses and explains the face similarity for the %s construction', (orbit) => {
    const locale = appLocale();
    try {
      for (const [at, share] of ['1/3', '1/2', '2/3'].entries()) {
        const [a, h, , reverse] = SCALES[at];
        setAppLocale(at === 1 ? 'en' : 'ru');
        const source = input(orbit, a, h, reverse, share);
        const result = run(source, reverse ? 'traces' : 'synthetic');
        // S(face) = a/2 · sqrt(h² + a²/12), and S(section) = t² · S(face).
        const expected = q(`(${a})^2/4*((${h})^2+(${a})^2/12)*(${share})^4`);
        expect(radEq(result.claim.value, expected)).toBe(true);
        const homothety = result.recipe.demands.find((demand) => demand.binding.kind === 'section.area-homothety');
        if (homothety?.binding.kind !== 'section.area-homothety') throw Error('Missing checked face similarity');
        expect(homothety.binding.apex).toBe('C');
        expect(new Set(homothety.binding.second)).toEqual(new Set(['S', 'A', 'B']));
        expect(homothety.facts.filter((claim) => claim.kind === 'division')).toHaveLength(3);
        expect(result.recipe.goalCorners).toHaveLength(orbit === 'line' ? 1 : 0);
        expect(result.recipe.ruleIds).toContain('pyramid.face-apothem');
        expect(result.recipe.ruleIds).not.toContain('area.heron');
        if (orbit === 'line') expect(result.recipe.ruleIds).toContain('section.thales');
        expect(result.solution.steps.length).toBeLessThanOrEqual(orbit === 'line' ? 4 : 3);
        const notes = result.solution.steps.map((step) => step.note).join(' ');
        expect(notes).toContain(at === 1 ? 'dilation centered at C' : 'Гомотетия с центром C');
        expect(notes).toContain(at === 1 ? 'square of this ratio' : 'квадрат этого отношения');
        expect(notes).toContain(share);
        const rows = result.solution.steps.flatMap((step) => step.lines);
        expect(rows.some((row) => row.includes('S_{') && row.includes(')^2') && row.includes(rootValue(expected).tex))).toBe(true);
        expect(result.selection?.finalization?.published?.gaps ?? []).toEqual([]);
        rejectDeletedPremises(result, ['section.area-homothety', 'pyramid.face-apothem']);
      }
    } finally {
      setAppLocale(locale);
    }
  });

  it('keeps the two-direction orbit exact over a checked boundary, with the school method proved exact or refused', () => {
    for (const [a, h, scale, reverse] of SCALES) {
      const source = input('directions', a, h, reverse);
      const value = radMul(q('91/243'), radSquare(radSquare(q(scale))));
      const exact = `S = ${rootValue(value).tex}`;
      const boundary = checkedSectionBoundary({ ...source, method: reverse ? 'traces' : 'synthetic' });
      expect(radEq(boundaryAreaSq(boundary), value)).toBe(true);
      expect(boundary.recipe.goalCorners).toHaveLength(2);
      expect(Object.keys(boundary.recipe.auxiliaries).length - 2).toBeLessThanOrEqual(3);
      expect(boundary.recipe.traceEvents.filter((event) => event.kind === 'parallel')).toHaveLength(2);
      const sourceFacts = new Set(Object.values(boundary.snapshot.sources).map((item) => factKey(item.claim)));
      for (const goal of boundary.recipe.goalCorners) {
        const shares = boundary.proof.applications
          .flatMap((app) => app.outputs)
          .filter((claim) => claim.kind === 'division' && claim.point === goal.point);
        expect(shares.length).toBeGreaterThan(0);
        for (const share of shares) expect(sourceFacts.has(factKey(share))).toBe(false);
      }
      const traces = solve('section', { ...source, method: 'traces' });
      const coordinate = solve('section', { ...source, method: 'coordinate' });
      const school = solve('section', { ...source, method: 'synthetic' });
      if (!traces.ok || !coordinate.ok) throw Error('An exact method refused the two-direction section');
      for (const { solution } of [traces, coordinate]) expect(solution.answerTex.split(' \\approx ')[0]).toBe(exact);
      if (school.ok) expect(school.solution.answerTex.split(' \\approx ')[0]).toBe(exact);
      else expect(school.error).toContain('школьное доказательство');
    }
  });

  it('derives the native SC share from the authored midpoint instead of admitting the reference share', () => {
    const result = checkedSectionBoundary(input('directions'));
    const nativeGoal = result.recipe.goalCorners.find((g) => g.edge.includes('C'))!.point;
    const division = result.proof.applications
      .flatMap((app) => app.outputs)
      .find((claim) => claim.kind === 'division' && claim.point === nativeGoal && [claim.a, claim.b].includes('C'));
    expect(division?.kind).toBe('division');
    if (division?.kind !== 'division') throw new Error('Missing native carrier division');
    expect(factKey(division)).toBe(factKey({ kind: 'division', point: nativeGoal, a: 'S', b: 'C', t: q('1/6') }));
    expect(result.recipe.cycle).not.toContain('K');
  });

  it('names the square section after a non-midpoint dilation of the base', () => {
    const result = run(input('level4', '12', '8', true));
    expect(radEq(result.claim.value, q('256'))).toBe(true);
    const note = result.solution.steps.at(-1)!.note;
    expect(note).toMatch(/квадрат .* в квадрат/);
    expect(note).toContain('1/3');
    expect(note).toContain('совпадает с сечением');
  });

  it('rejects crossed cycles, incorrect ray carriers and replay with a removed boundary premise', () => {
    const result = run(input('level4'));
    const cycle = [...result.recipe.cycle];
    [cycle[1], cycle[2]] = [cycle[2], cycle[1]];
    expect(() => sectionRenderRoot(result.proof, { ...result.recipe, cycle })).toThrow();
    const wrong = { ...result.recipe, goalCorners: [{ ...result.recipe.goalCorners[0], edge: ['A', 'B'] as const }] };
    expect(
      SECTION_AUTHORITY.validate(rebuild(result.snapshot, { section: { ...result.snapshot.section!, goalCorners: wrong.goalCorners } })),
    ).toBe(false);
    const boundary = result.proof.applications.find((app) => app.rule === 'section.boundary')!;
    const broken = { ...result.store, [boundary.id]: { ...boundary, premises: boundary.premises.slice(1) } };
    expect(
      replay(
        result.snapshot,
        result.candidate,
        broken,
        RULES,
        { auxiliaries: 3, goalCorners: result.recipe.goalCorners.length },
        SECTION_AUTHORITY,
        { context: result.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.context) },
      ).ok,
    ).toBe(false);
  });
});

const run = (input: Parameters<typeof sectionProofFixture>[0], method: 'synthetic' | 'traces' = 'synthetic') =>
  sectionProofFixture(input, method, RULES);
