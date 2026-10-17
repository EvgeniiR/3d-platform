import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey, stableKey } from '../claim/identity';
import { sectionCapability } from '../rules/sectionSources';
import { prepareSection } from './prepare';
import { sectionBase } from './prepare.testSupport';
import { homotheticSectionCorners } from './homotheticSectionStrategies';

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
const context = { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false } as const;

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
        const prepared = prepareSection(original, 'section', homotheticSectionCorners);
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw new Error(prepared.reason);
        const { recipe } = prepared.plans[0];
        expect(recipe.goalCorners).toHaveLength(Number(n) - 3);
        expect(Object.keys(recipe.auxiliaries)).toHaveLength(Number(n) - 3);
        expect(recipe.traceEvents).toHaveLength(Number(n));
        expect(recipe.ruleIds).toContain('position.plane-directions');
        expect(recipe.ruleIds).toContain('section.thales-converse');
        expect(recipe.ruleIds).toContain('incidence.noncollinear-plane');
        expect(recipe.ruleIds.some((r) => r.includes('area'))).toBe(false);
        expect(recipe.demands.length).toBeLessThanOrEqual(240);
        expect(stableKey(base)).toBe(before);
        const boundary = recipe.demands.find((d) => d.binding.kind === 'section.boundary')!;
        expect(boundary.facts.filter((f) => f.kind === 'division')).toHaveLength(Number(n));
        expect(new Set(recipe.cycle).size).toBe(Number(n));
        expect(recipe.traceEvents.filter((event) => event.kind === 'parallel')).toHaveLength(Number(n) - 3);
      }
  });

  it('does not admit endpoints, exterior levels, unequal levels or nonconsecutive anchors', () => {
    for (const t of ['0', '1', '-1/3', '4/3'])
      expect(prepareSection(level('4', t), 'section', homotheticSectionCorners).status).not.toBe('ready');
    const base = sectionBase(level('6', '1/3'));
    expect(sectionCapability(base)?.family).toBe('homothetic-section');
    expect(homotheticSectionCorners({ base, context: { ...context, method: 'volume' }, question: base.section! })).toEqual([]);
    expect(homotheticSectionCorners({ base, context, question: { kind: 'section', plane: 'other' } })).toEqual([]);
    const unequal = structuredClone(level('4', '1/3').scene!);
    unequal.points = unequal.points.map((p) => (p.id === 'M2' ? { ...p, def: { kind: 'on-line', a: 'S', b: 'C', t: '1/2' } } : p));
    expect(
      prepareSection(
        { ...assembleSolveInput({ scene: unequal, taskKind: 'section', slots: { plane: ['M0', 'M1', 'M2'] } }), chapter: 'polyhedra' },
        'section',
        homotheticSectionCorners,
      ).status,
    ).not.toBe('ready');
    const original = level('6', '1/3');
    const wrong = structuredClone(original.scene!);
    wrong.points = wrong.points.map((p) => (p.id === 'M2' ? { ...p, def: { kind: 'on-line', a: 'S', b: 'D', t: '1/3' } } : p));
    expect(
      prepareSection(
        { ...assembleSolveInput({ scene: wrong, taskKind: 'section', slots: { plane: ['M0', 'M1', 'M2'] } }), chapter: 'polyhedra' },
        'section',
        homotheticSectionCorners,
      ).status,
    ).not.toBe('ready');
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
    const prepared = prepareSection(original, 'section', homotheticSectionCorners);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw new Error(prepared.reason);
    const { recipe } = prepared.plans[0];
    expect(recipe.cycle).not.toContain('K');
    expect(recipe.ruleIds).toContain('section.triangle-scale');
    expect(recipe.ruleIds).toContain('section.division-solve');
    expect(recipe.ruleIds).toContain('incidence.convex-triangle');
    const sourceFacts = new Set(Object.values(prepared.plans[0].snapshot.sources).map((s) => factKey(s.claim)));
    for (const d of recipe.demands.filter((d) => d.binding.kind === 'section.boundary').flatMap((d) => d.facts))
      if (d.kind === 'division' && recipe.goalCorners.some((p) => p.point === d.point)) expect(sourceFacts.has(factKey(d))).toBe(false);
    for (const goal of recipe.goalCorners) {
      const d = recipe.auxiliaries[goal.point].definition;
      expect(d.kind).toBe('parallel-intersection');
      if (d.kind === 'parallel-intersection') expect([...d.carrier].sort()).toEqual([...goal.edge].sort());
    }
  });
});
