import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { parseExact } from '../../math/parse';
import { createFigureSnapshot } from '../rules/figureSources';
import { appendStructuralPolygonAngles } from './polygonAngleDemands';
import { MetricSpine } from './metricDemands';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareSection } from '../sections/prepare';
import { midpointSectionCorners, extendMidpointSectionKindRecipes } from '../sections/midpointSectionStrategies';
import type { SectionPlanner } from '../sections/types';
import { sectionSearchApproach, sectionSearchPriority } from '../sections/searchPriority';
import { focusRules } from './focus';
import { resolvePoint } from '../claim/truth';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import type { FactEntry } from '../claim/types';
import { SECTION_RULES } from '../sections/registry';

describe('targeted structural length demands', () => {
  it('uses the common-share theorem before a median, across scales, names and reversed carriers', () => {
    for (const size of ['1/7', '3', 'sqrt(2)'])
      for (const names of [
        ['M', 'N'],
        ['First', 'Second'],
      ]) {
        let scene = templateScene('tetrahedron', { a: size });
        scene = addPoint(scene, { name: names[0], role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
        scene = addPoint(scene, { name: names[1], role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'A' } }).scene;
        const base = createFigureSnapshot(scene, names, {}, {})!;
        const spine = new MetricSpine(base);
        expect(spine.ensureLength(...(names as [string, string]))).toBe(true);
        expect(spine.demands.some((d) => d.binding.kind === 'section.thales-converse')).toBe(true);
        expect(spine.demands.some((d) => d.binding.kind === 'section.scale-length')).toBe(true);
        expect(spine.demands.some((d) => d.binding.kind === 'metric.affine-length')).toBe(false);
        expect(spine.ensureLength(names[1], names[0])).toBe(true);
        expect(spine.demands.filter((d) => d.binding.kind === 'section.scale-length')).toHaveLength(1);
      }
  });
  it('does not treat a coincident fixed point as a stated midpoint', () => {
    let scene = templateScene('tetrahedron', { a: '3' });
    for (const [name, a, b] of [
      ['M', 'A', 'B'],
      ['N', 'A', 'C'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
    const base = createFigureSnapshot(scene, ['M', 'N'], {}, {})!;
    const { id: _id, ...data } = base;
    const altered = freezeSnapshot({
      ...data,
      points: { ...base.points, N: { origin: 'given', definition: { kind: 'fixed', position: resolvePoint(base, 'N')! } } },
    });
    const spine = new MetricSpine(altered);
    expect(spine.ensureLength('M', 'N')).toBe(false);
    expect(spine.demands.some((d) => d.binding.kind === 'section.thales-converse')).toBe(false);
  });
  it('does not cycle in ungrounded scale chains, and retries after its source context grows', () => {
    const base = createFigureSnapshot(templateScene('cube', { a: '2' }), [], {}, {})!;
    const spine = new MetricSpine(base);
    const one = parseExact('1');
    spine.add({ kind: 'section.scale-length', first: ['A', 'C'], second: ['B', 'D'] }, [
      { kind: 'directed-scale', first: ['A', 'C'], second: ['B', 'D'], scale: one },
    ]);
    spine.add({ kind: 'section.scale-length', first: ['B', 'D'], second: ['A', 'C'] }, [
      { kind: 'directed-scale', first: ['B', 'D'], second: ['A', 'C'], scale: one },
    ]);
    expect(spine.ensureLength('A', 'C')).toBe(true);
    expect(spine.demands.filter((d) => d.binding.kind === 'metric.pythagoras')).toHaveLength(2);
    expect(spine.ensureLength('B', 'D')).toBe(true);
    expect(spine.demands.filter((d) => d.binding.kind === 'metric.pythagoras')).toHaveLength(2);
  });
  it('produces six directed interior angles and shared diagonal work for the midpoint hexagon', () => {
    const planner: SectionPlanner = (args) =>
      midpointSectionCorners(args).flatMap((c) => extendMidpointSectionKindRecipes(args.base, args.context, c));
    for (const size of ['1/3', '4']) {
      let scene = templateScene('cube', { a: size });
      for (const [name, a, b] of [
        ['M', 'A', 'B'],
        ['N', 'B', 'C'],
        ['K', 'C', 'C1'],
      ])
        scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: ['M', 'N', 'K'] } }),
        method: 'synthetic' as const,
      };
      const prepared = prepareSection(input, 'section-kind', planner);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') continue;
      const structural = prepared.plans.find((p) => p.recipe.id.endsWith('.structural-kind'))!;
      expect(structural.recipe.demands.filter((d) => d.binding.kind === 'angle.scaled-rays')).toHaveLength(6);
      const rules = focusRules(structural.snapshot, structural.recipe.demands, SECTION_RULES, structural.recipe.ruleIds, {
        finiteOnly: true,
      });
      const facts = new Map<string, FactEntry>(),
        applied = new Set<string>();
      for (let round = 0; round < structural.recipe.demands.length; round++) {
        let progress = false;
        for (const rule of rules)
          for (const proposal of rule.propose({ snapshot: structural.snapshot, facts: [...facts.values()], spend: () => true })) {
            const key = stableKey(proposal.binding);
            if (applied.has(key)) continue;
            const checked = rule.check(
              structural.snapshot,
              proposal.binding,
              proposal.premises.map((k) => facts.get(k)!.claim),
            );
            expect(checked).not.toBeNull();
            applied.add(key);
            for (const claim of checked!.outputs)
              if (!facts.has(factKey(claim))) {
                facts.set(factKey(claim), { key: factKey(claim), claim });
                progress = true;
              }
          }
        if (!progress) break;
      }
      expect(
        [...facts.values()].some((f) => f.claim.kind === 'section-kind'),
        structural.recipe.demands
          .filter((d) => !applied.has(stableKey(d.binding)))
          .map((d) => JSON.stringify(d.binding))
          .join('\n'),
      ).toBe(true);

      expect(structural.recipe.demands.filter((d) => d.binding.kind === 'metric.pythagoras')).toHaveLength(2);
      expect(structural.recipe.demands.some((d) => d.binding.kind === 'metric.congruent-right-triangles')).toBe(true);
      expect(sectionSearchPriority(structural.recipe, SECTION_RULES)).toBeLessThan(135);
      expect(sectionSearchApproach({ ...structural.recipe, id: 'irrelevant-identity' }, structural.snapshot)).toBe(
        sectionSearchApproach(structural.recipe, structural.snapshot),
      );
      const names = new Map(Object.keys(structural.snapshot.points).map((id, i) => [id, `Renamed${i}`]));
      function rename(value: unknown): unknown {
        if (typeof value === 'string') return names.get(value) ?? value;
        if (Array.isArray(value)) return value.map(rename);
        if (value && typeof value === 'object')
          return Object.fromEntries(Object.entries(value).map(([k, v]) => [names.get(k) ?? k, rename(v)]));
        return value;
      }
      expect(
        sectionSearchApproach(
          rename(structural.recipe) as typeof structural.recipe,
          rename(structural.snapshot) as typeof structural.snapshot,
        ),
      ).toBe(sectionSearchApproach(structural.recipe, structural.snapshot));
      expect(sectionSearchPriority({ ...structural.recipe, demands: [...structural.recipe.demands].reverse() }, SECTION_RULES)).toBe(
        sectionSearchPriority(structural.recipe, SECTION_RULES),
      );
    }
  });
  it('does not infer regularity for an equilateral hexagon with unequal interior angles', () => {
    const base = createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
    const cycle = ['U', 'V', 'W', 'X', 'Y', 'Z'];
    const positions = [
      ['0', '0'],
      ['1', '0'],
      ['8/5', '4/5'],
      ['8/5', '9/5'],
      ['3/5', '9/5'],
      ['0', '1'],
    ];
    const { id: _id, ...data } = base;
    const snapshot = freezeSnapshot({
      ...data,
      points: {
        ...base.points,
        ...Object.fromEntries(
          cycle.map((id, i) => [
            id,
            {
              origin: 'given',
              definition: {
                kind: 'fixed',
                position: { x: parseExact(positions[i][0]), y: parseExact(positions[i][1]), z: parseExact('0') },
              },
            },
          ]),
        ),
      },
    });
    const spine = new MetricSpine(snapshot);
    expect(appendStructuralPolygonAngles(spine, cycle)).toBeNull();
    expect(spine.demands.some((d) => d.binding.kind === 'angle.scaled-rays')).toBe(false);
  });
});
