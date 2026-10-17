import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey, stableKey } from '../claim/identity';
import { sectionCapability } from '../rules/sectionSources';
import { nativeSectionCorners } from './nativeSectionStrategies';
import { sectionBase } from './prepare.testSupport';
import { prepareSection } from './prepare';
import type { ProofContext } from '../claim/types';

const context: ProofContext = { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false };
const key = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
function input(shape: string, dimensions: Record<string, string>, anchors: readonly string[], midpoint = false) {
  let scene = templateScene(shape, dimensions);
  if (midpoint) scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } }).scene;
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: [...anchors] } }),
    chapter: 'polyhedra' as const,
  };
}

describe('bounded native section corner declarations', () => {
  it('keeps all anchor orders, rational/radical scales and native triangles on the same zero-corner cycle', () => {
    for (const a of ['2/3', 'sqrt(2)', '5'])
      for (const anchors of [
        ['B', 'D', 'A1'],
        ['A1', 'D', 'B'],
        ['D', 'B', 'A1'],
      ]) {
        const original = input('cube', { a }, anchors),
          base = sectionBase(original),
          before = stableKey(base);
        const cap = sectionCapability(base);
        expect(cap?.family).toBe('native-section');
        const plans = nativeSectionCorners({ base, context, question: base.section! });
        expect(plans).toHaveLength(1);
        const plan = plans[0];
        expect(key(plan.cycle)).toBe(key(anchors));
        expect(plan.goalCorners).toEqual([]);
        expect(plan.auxiliaries).toEqual({});
        expect(plan.question).toEqual(base.section);
        expect(plan.traceEvents).toHaveLength(3);
        expect(plan.demands.length).toBeLessThan(20);
        expect(plan.ruleIds).toContain('position.native-outside');
        expect(plan.ruleIds).toContain('incidence.noncollinear-plane');
        expect(plan.ruleIds.some((id) => id.startsWith('area.') || id.startsWith('metric.'))).toBe(false);
        expect(stableKey(base)).toBe(before);
        expect(prepareSection(original, 'section', nativeSectionCorners).status).toBe('ready');
      }
  });

  it('retains authored midpoint evidence and derives its plane exclusion without an area premise', () => {
    const base = sectionBase(input('cube', { a: '4' }, ['B', 'D', 'M'], true));
    const [recipe] = nativeSectionCorners({ base, context, question: base.section! });
    expect(recipe).toBeDefined();
    expect(recipe.goalCorners).toEqual([]);
    expect(recipe.auxiliaries).toEqual({});
    expect(recipe.ruleIds).toContain('position.division-outside');
    const boundary = recipe.demands.find((d) => d.binding.kind === 'section.boundary')!;
    expect(boundary.facts.some((f) => f.kind === 'division' && f.point === 'M')).toBe(true);
    expect(boundary.facts.some((f) => f.kind === 'noncollinear')).toBe(true);
    expect(recipe.ruleIds.some((id) => id.includes('area'))).toBe(false);
  });

  it('declares one join per native rectangle/equator/axial side, preserving the semantic plane', () => {
    const cases = [
      input('box', { a: '3', b: '4', c: '5' }, ['A', 'C', 'A1']),
      input('cube', { a: '3' }, ['A', 'B', 'C1']),
      input('box', { a: '3', b: '4', c: '5' }, ['A', 'D', 'C1']),
      input('prism', { n: '6', a: '3', h: '4' }, ['A', 'D', 'A1']),
      input('prism', { n: '6', a: '3', h: '4' }, ['A', 'C', 'A1']),
      input('octahedron', { a: '3' }, ['A', 'B', 'C']),
      input('pyramid', { n: '12', a: '3', h: '4' }, ['S', 'A', 'G']),
    ];
    for (const original of cases) {
      const prepared = prepareSection(original, 'section', nativeSectionCorners);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw new Error(prepared.reason);
      const { recipe } = prepared.plans[0];
      expect(recipe.traceEvents).toHaveLength(recipe.cycle.length);
      expect(recipe.traceEvents.every((event) => event.kind === 'join')).toBe(true);
      expect(recipe.goalCorners).toEqual([]);
      expect(recipe.auxiliaries).toEqual({});
      expect(recipe.question).toEqual(prepared.question);
      const boundary = recipe.demands.find((d) => d.binding.kind === 'section.boundary')!;
      expect(
        boundary.facts
          .filter((f) => f.kind === 'in-plane')
          .map((f) => f.point)
          .sort(),
      ).toEqual([...recipe.cycle].sort());
    }
  });

  it('rejects unsupported requests, stale authored definitions and unproved coordinate aliases', () => {
    const base = sectionBase(input('cube', { a: '3' }, ['B', 'D', 'A1']));
    expect(nativeSectionCorners({ base, context: { ...context, method: 'volume' }, question: base.section! })).toEqual([]);
    expect(nativeSectionCorners({ base, context, question: { kind: 'section', plane: 'unrelated' } })).toEqual([]);
    const outside = sectionBase(input('cube', { a: '3' }, ['A', 'B', 'C']));
    expect(nativeSectionCorners({ base: outside, context, question: outside.section! })).toEqual([]);
    const aliasScene = addPoint(templateScene('cube', { a: '4' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'coords', x: '0', y: '0', z: '2' },
    }).scene;
    expect(
      prepareSection(
        { ...assembleSolveInput({ scene: aliasScene, taskKind: 'section', slots: { plane: ['B', 'D', 'M'] } }), chapter: 'polyhedra' },
        'section',
        nativeSectionCorners,
      ).status,
    ).not.toBe('ready');
    const forged = { ...base, sources: {} };
    expect(nativeSectionCorners({ base: forged, context, question: base.section! })).toEqual([]);
  });
});
