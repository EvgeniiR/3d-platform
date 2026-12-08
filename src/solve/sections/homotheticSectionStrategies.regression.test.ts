import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey, stableKey } from '../claim/identity';
import { sectionCapability } from '../rules/sectionSources';
import { prepareOrdinarySection as prepareSection } from './ordinary';
import { sectionBase } from './prepare.testSupport';
import { checkedSectionBoundary } from './boundary.testSupport';
import { holds } from '../claim/truth';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

function level(n: '4' | '6', share: string, reverse = false, cyclic = 0) {
  let scene = templateScene('pyramid', { n, a: '4', h: '3' });
  const base = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, Number(n));
  for (let i = 0; i < 3; i++)
    scene = addPoint(scene, {
      name: `M${i}`,
      role: 'aux',
      def: {
        kind: 'on-line',
        a: reverse ? base[(i + cyclic) % base.length] : 'S',
        b: reverse ? 'S' : base[(i + cyclic) % base.length],
        t: share,
      },
    }).scene;
  return { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M0', 'M1', 'M2'] } }), chapter: 'polyhedra' as const };
}

describe('finite homothetic section corner declarations', () => {
  it('retains strict common levels under native rotations and authored endpoint reversals', () => {
    for (const n of ['4', '6'] as const)
      for (const [t, reverse, cyclic] of [
        ['1/3', false, 0],
        ['2/3', true, 1],
        ['1/2', false, 2],
      ] as const) {
        const original = level(n, t, reverse, cyclic),
          base = sectionBase(original),
          before = stableKey(base);
        const prepared = prepareSection(original, 'section');
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw new Error(prepared.reason);
        const { recipe } = checkedSectionBoundary(original);
        expect(recipe.goalCorners).toHaveLength(Number(n) - 3);
        // The corners on the boundary are the n-3 constructed ones; the proof may add midpoint helpers within the original allowance of three.
        expect(Object.keys(recipe.auxiliaries).filter((point) => recipe.cycle.includes(point))).toHaveLength(Number(n) - 3);
        expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
        // Every side of the boundary is one join, and each constructed corner is one parallel.
        expect(recipe.traceEvents.filter((event) => event.kind === 'join')).toHaveLength(Number(n));
        expect(recipe.traceEvents).toHaveLength(Number(n) + Number(n) - 3);
        // The plane is fixed by its definition over three noncollinear points; the levels are shown by the theorems on divisions.
        expect(recipe.ruleIds).toContain('section.plane-definition');
        expect(recipe.ruleIds).toContain('section.thales');
        expect(recipe.ruleIds).toContain('incidence.noncollinear');
        expect(recipe.ruleIds.some((r) => r.includes('area'))).toBe(false);
        expect(recipe.demands.length).toBeLessThanOrEqual(240);
        expect(stableKey(base)).toBe(before);
        const boundary = recipe.demands.find((d) => d.binding.kind === 'section.boundary')!;
        expect(boundary.facts.filter((f) => f.kind === 'division')).toHaveLength(Number(n));
        expect(new Set(recipe.cycle).size).toBe(Number(n));
        expect(recipe.traceEvents.filter((event) => event.kind === 'parallel')).toHaveLength(Number(n) - 3);
      }
  });

  it('does not admit the apex level, exterior levels, unequal levels or nonconsecutive anchors', () => {
    // The level of share 1 is the base itself: authoredEndpoint.regression.test.ts proves it through three identifications.
    for (const t of ['0', '-1/3', '4/3']) expect(prepareSection(level('4', t), 'section').status).not.toBe('ready');
    const base = sectionBase(level('6', '1/3'));
    expect(sectionCapability(base)?.family).toBe('homothetic-section');
    expect(prepareSection({ ...level('6', '1/3'), method: 'volume' }, 'section').status).toBe('outside-framework');
    // Unequal levels and nonconsecutive anchors are ordinary planes of the shared source: the homothetic family does not
    // claim them, and a proof of such a plane, if the search finds one, states the exact section.
    const unequal = structuredClone(level('4', '1/3').scene!);
    unequal.points = unequal.points.map((p) => (p.id === 'M2' ? { ...p, def: { kind: 'on-line', a: 'S', b: 'C', t: '1/2' } } : p));
    const original = level('6', '1/3');
    const wrong = structuredClone(original.scene!);
    wrong.points = wrong.points.map((p) => (p.id === 'M2' ? { ...p, def: { kind: 'on-line', a: 'S', b: 'D', t: '1/3' } } : p));
    for (const scene of [unequal, wrong]) {
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M0', 'M1', 'M2'] } }),
        chapter: 'polyhedra' as const,
      };
      expect(sectionCapability(sectionBase(input))?.family).not.toBe('homothetic-section');
      const school = solve('section', { ...input, method: 'synthetic' }),
        exact = solve('section', { ...input, method: 'coordinate' });
      expect(exact.ok).toBe(true);
      if (school.ok && exact.ok) expect(school.solution.answerTex).toBe(exact.solution.answerTex);
    }
  });

  it('keeps the authored reference midpoint outside the boundary inventory', () => {
    let scene = templateScene('pyramid', { n: '3', a: '4', h: '3' });
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'A', t: '1/3' } }).scene;
    scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'C' } }).scene;
    const original = {
      ...assembleSolveInput({
        scene,
        taskKind: 'section',
        slots: { plane: { form: 'parallel-lines' as const, refs: ['M', 'A', 'K', 'B', 'K'] } },
      }),
      chapter: 'polyhedra' as const,
    };
    const prepared = prepareSection(original, 'section');
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw new Error(prepared.reason);
    const { recipe, snapshot } = checkedSectionBoundary(original);
    expect(recipe.cycle).not.toContain('K');
    // The share of the constructed corner is composed from the authored shares by the theorems on divisions and scales.
    expect(recipe.ruleIds).toContain('section.division-scale');
    expect(recipe.ruleIds).toContain('section.scale-compose');
    expect(recipe.ruleIds).toContain('section.thales');
    const sourceFacts = new Set(Object.values(snapshot.sources).map((s) => factKey(s.claim)));
    for (const d of recipe.demands.filter((d) => d.binding.kind === 'section.boundary').flatMap((d) => d.facts))
      if (d.kind === 'division' && recipe.goalCorners.some((p) => p.point === d.point)) expect(sourceFacts.has(factKey(d))).toBe(false);
    for (const goal of recipe.goalCorners) {
      const d = recipe.auxiliaries[goal.point].definition;
      expect(d.kind).toBe('parallel-intersection');
      // The carrier is the line of the goal edge, possibly named through the authored point K of that edge.
      if (d.kind === 'parallel-intersection')
        for (const end of d.carrier) expect(holds(snapshot, { kind: 'on-line', point: end, line: goal.edge })).toBe(true);
    }
  });
});

it.each([
  {
    template: 'pyramid',
    params: { n: '6', a: '6', h: '5' } as Record<string, string>,
    ends: ['A', 'C', 'E'],
    backShare: '3/4',
    scale: '\\dfrac{1}{4}',
    answer: '\\dfrac{27\\sqrt{3}}{8}',
    locale: 'ru',
    heading: 'Сечение как образ основания',
    introduced: 3,
    maxSteps: 3,
  },
  {
    template: 'parallelogram-pyramid',
    params: { a: '9', b: '5', angle: '60', h: '7', foot: 'center' } as Record<string, string>,
    ends: ['A', 'B', 'D'],
    backShare: '1/3',
    scale: '\\dfrac{2}{3}',
    answer: '10\\sqrt{3}',
    locale: 'en',
    heading: 'The section as an image of the base',
    introduced: 1,
    maxSteps: 4,
  },
] as const)(
  'publishes a checked level section of a $template through differently ordered authored divisions',
  ({ template, params, ends, backShare, scale, answer, locale, heading, introduced, maxSteps }) => {
    setAppLocale(locale);
    let scene = templateScene(template, params);
    for (const [i, name] of ['U', 'V', 'W'].entries())
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: ends[i], b: 'S', t: backShare } }).scene;
    scene.points.reverse();
    const input = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['W', 'U', 'V'] } });
    const result = solve('section', { ...input, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw new Error('Expected a checked school proof');
    expect(result.solution.answerTex.split(' \\approx')[0]).toBe(`S = ${answer}`);
    expect(result.diagnostics.proof.applications.map((app) => app.rule)).toContain('section.area-homothety');
    expect(result.diagnostics.derivation?.gaps).toEqual([]);
    expect(result.solution.steps.length).toBeLessThanOrEqual(maxSteps);
    const [contour] = result.solution.steps;
    expect(contour.title).toBe(heading);
    expect(contour.definedPoints ?? [contour.defines]).toHaveLength(introduced);
    expect(contour.lines.slice(0, introduced).every((line) => line.includes('\\in [') && line.includes(scale))).toBe(true);
    expect(contour.lines.at(-1)).toContain('\\cap');
  },
  30_000,
);
