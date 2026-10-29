/** Actual ordinary winners retain every checked application when projection stages are grouped. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { solve } from '../solvers';
import type { Application } from '../claim/types';
import { metricLine } from '../planning/metricDemands';
import { stableKey } from '../claim/identity';
import { SECTION_RULES } from './registry';
import { projectedPolygonAreaTeachingModel } from './projectedPolygonAreaTeaching';
import { renderSectionSolution } from './templates';
import { createSectionRenderPolicy } from './renderPolicy';

afterEach(() => setAppLocale('ru'));
it.each([false, true])(
  'groups the ordinary checked projection with fractional altitudes and wide labels=%s',
  (rational) => {
    const edge = '6';
    let scene = templateScene('cube', { a: edge });
    for (const [name, a, b] of rational
      ? [
          ['M', 'A', 'B'],
          ['N', 'B', 'C'],
        ]
      : [
          ['K', 'A', 'B'],
          ['L', 'A', 'D'],
          ['P', 'C', 'C1'],
        ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: rational ? ['M', 'N', 'D1'] : ['K', 'L', 'P'] } }),
      method: 'synthetic' as const,
    };
    const result = solve('section', input);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof' || !result.diagnostics.snapshot)
      throw Error('No public checked projection');
    const { proof, snapshot } = result.diagnostics;
    expect(result.solution.steps.length).toBeLessThanOrEqual(11);
    const target = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    if (target.kind !== 'section-area-sq') throw Error('Missing checked area goal');
    // Projected area is 7a²/8; the two inclinations have cos²=9/11 and9/17.
    const expected = radMul(parseExact(rational ? '833/576' : '539/576'), radSquare(radSquare(parseExact(edge))));
    expect(radEq(target.value, expected)).toBe(true);
    const model = projectedPolygonAreaTeachingModel(snapshot, proof);
    expect(model).not.toBeNull();
    const inclination = proof.applications.find((app) => app.binding.kind === 'angle.linear-dihedral')!;
    if (inclination.binding.kind !== 'angle.linear-dihedral') throw Error('Missing checked inclination');
    const commonEdge = metricLine(...inclination.binding.edge),
      foot = inclination.binding.firstFoot,
      projected = inclination.binding.second;
    const heights = proof.applications.flatMap(({ binding }) => {
      if (
        binding.kind === 'construction.foot-line' &&
        binding.point === projected &&
        stableKey(metricLine(...binding.line)) === stableKey(commonEdge)
      )
        return [binding.foot];
      if (
        binding.kind === 'metric.isosceles-altitude' &&
        binding.vertex === projected &&
        stableKey(metricLine(binding.a, binding.b)) === stableKey(commonEdge)
      )
        return [binding.midpoint];
      if (
        binding.kind === 'area.base-altitude' &&
        binding.vertex === projected &&
        stableKey(metricLine(...(binding.triangle.filter((id) => id !== projected) as [string, string]))) === stableKey(commonEdge)
      )
        return [binding.foot];
      return [];
    });
    expect([...new Set(heights)]).toEqual([foot]);
    if (rational)
      expect(
        proof.applications.some((app) =>
          app.outputs.some(
            (claim) =>
              claim.kind === 'length-sq' &&
              stableKey(metricLine(...claim.segment)) === stableKey(metricLine(projected, foot)) &&
              claim.value.terms.some((term) => term.c.d > 1n),
          ),
        ),
      ).toBe(true);
    expect(
      proof.applications.some(
        ({ binding }) =>
          binding.kind === 'metric.foot-line-lengths' &&
          binding.point === projected &&
          stableKey(metricLine(binding.a, binding.b)) === stableKey(commonEdge),
      ),
    ).toBe(false);
    expect(new Set(model!.stages.flatMap((stage) => stage.applications))).toEqual(new Set(proof.applications.map((app) => app.id)));
    expect(
      projectedPolygonAreaTeachingModel(snapshot, { ...proof, applications: [...proof.applications].reverse() })?.stages.map(
        (stage) => stage.id,
      ),
    ).toEqual(model!.stages.map((stage) => stage.id));
    expect(result.solution.steps.length).toBeLessThanOrEqual(16);
    const recipe = { question: { kind: 'section' as const, plane: target.plane }, cycle: target.cycle };
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fixedNames = rational
        ? Object.fromEntries(proof.applications.flatMap((app) => app.introduces).map((point, index) => [point, `HelperPoint${index + 1}`]))
        : {};
      const published = renderSectionSolution(
        snapshot,
        proof,
        SECTION_RULES,
        recipe,
        createSectionRenderPolicy([snapshot]),
        undefined,
        fixedNames,
      );
      expect(published.gaps).toEqual([]);
      for (const step of published.solution.steps) {
        expect(step.title).not.toMatch(/(?:point|точки)\s*(?:\(\d+\))?$/i);
        expect(step.title + step.note).not.toMatch(/\{\{\d+\}\}/);
      }
      expect(published.solution.steps.length).toBeLessThanOrEqual(16);
      expect(
        published.solution.steps.every(
          (step) =>
            step.cues.length > 0 &&
            (step.note?.length ?? 0) <= 340 &&
            step.lines.reduce((count, line) => count + 1 + (line.match(/\\\\/g)?.length ?? 0), 0) <= 9,
        ),
      ).toBe(true);
      expect(new Set(Object.values(published.rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
      if (locale === 'en') expect(published.solution.steps.map((step) => step.title + step.note).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    }
    const linear = proof.applications.find((app) => app.binding.kind === 'angle.linear-dihedral')!;
    if (linear.binding.kind !== 'angle.linear-dihedral') throw Error('Missing linear angle');
    const binding = linear.binding;
    const changed: Application = { ...linear, binding: { ...binding, first: binding.second } };
    const unrelated = { ...proof, applications: proof.applications.map((app) => (app === linear ? changed : app)) };
    expect(projectedPolygonAreaTeachingModel(snapshot, unrelated)).toBeNull();
  },
  120_000,
);
