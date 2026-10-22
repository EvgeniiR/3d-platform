/** Public complete proofs retain the construction facts formerly printed as separate trace lemmas. */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { radEq, radFromInt, radFromRat } from '../math/rad';
import { rat } from '../math/rational';
import { stepDefinedLabels } from './solutionLabels';
import { solve } from './solvers';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { presentPublicSolution } from './publicPresentation';
import { solveTraces } from './traces';

function trace(id: string) {
  const result = solve('section', { ...libraryInput(LIBRARY.find((task) => task.id === id)!).input, method: 'traces' });
  if (!result.ok) throw Error(result.error);
  return result;
}

/** The face-by-face construction engine with its coordinate continuation: the saved-route alternative to the school proof. */
function legacyTrace(id: string) {
  const input = { ...libraryInput(LIBRARY.find((task) => task.id === id)!).input, method: 'traces' as const };
  const outcome = solveTraces('section', input, measureTraceSection, proveTraceVertices);
  if (!outcome.ok) throw Error(outcome.error);
  return { solution: presentPublicSolution('section', input, outcome.solution, false) };
}

describe('construction facts in complete trace continuations', () => {
  it('introduces the exterior meeting point before its equal-triangle length and midpoint incidence are used', () => {
    const result = trace('supplement1-cube-parallel-bc1');
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected the complete checked trace argument');
    const { proof } = result.diagnostics,
      steps = result.solution.steps,
      rows = steps.flatMap((s) => s.lines),
      introduced = rows.indexOf('X\\in (DD_{1}),\\quad A_{1}X\\parallel BC_{1}'),
      equalLength = rows.indexOf('D_{1}X=CC_{1}'),
      located = rows.indexOf('\\dfrac{\\overline{DX}}{\\overline{DD_{1}}}=1+1=2'),
      midpoint = rows.indexOf('D_{1}M=MC_{1},\\quad XM=MC'),
      incidence = rows.indexOf('C\\in (XM),\\quad C\\in\\alpha');
    expect(introduced).toBeGreaterThanOrEqual(0);
    expect(equalLength).toBeGreaterThan(introduced);
    expect(located).toBeGreaterThan(equalLength);
    expect(midpoint).toBeGreaterThan(located);
    expect(incidence).toBeGreaterThan(midpoint);
    const introduction = steps.find((s) => s.lines.includes(rows[introduced]))!;
    expect(stepDefinedLabels(introduction)).toContain('X');
    expect(introduction.note).toMatch(/стороны двух треугольников параллельны и равны/);
    expect(introduction.note).toMatch(/диагонали делятся пополам/);
    expect(rows).toContain('\\Sigma=A_{1}P_{1}CM');
    const constructors = proof.applications.filter(
      (a) => a.binding.kind === 'construction.parallel-intersection' && a.binding.through === 'A1',
    );
    expect(constructors).toHaveLength(1);
    const constructor = constructors[0];
    expect(constructor.binding).toMatchObject({ carrier: ['D', 'D1'], direction: ['B', 'C1'] });
    const x = constructor.introduces[0];
    expect(
      proof.applications.some(
        (a) =>
          a.rule === 'section.triangle-scale' &&
          a.outputs.some((c) => c.kind === 'directed-scale' && c.first.includes(x) && radEq(c.scale, radFromInt(1))),
      ),
    ).toBe(true);
    expect(
      proof.applications.some(
        (a) =>
          a.rule === 'section.diagonal-midpoints' &&
          a.outputs.some((c) => c.kind === 'division' && c.point === 'M' && [c.a, c.b].includes(x) && radEq(c.t, radFromRat(rat(1n, 2n)))),
      ),
    ).toBe(true);
    expect(steps.length).toBeLessThanOrEqual(4);
  });

  it('places a boundary vertex by the construction ratio and reuses that proof in its metric continuation', () => {
    const legacy = legacyTrace('supplement1-box-a1d1k');
    expect(legacy.solution.steps.some((step) => step.id.startsWith('trace-similarity-'))).toBe(true);
    expect(legacy.solution.steps.some((step) => step.title === 'Вершина сечения из построения')).toBe(true);

    const result = trace('supplement1-parallelepiped-a1d1-midpoint');
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected the complete checked trace argument');
    const { proof, blocks } = result.diagnostics,
      constructors = proof.applications.filter((a) => a.binding.kind === 'construction.parallel-intersection');
    expect(constructors).toHaveLength(1);
    const constructor = constructors[0];
    expect(constructor.binding).toMatchObject({ through: 'K', carrier: ['B', 'B1'], direction: ['B1', 'C1'] });
    const point = constructor.introduces[0],
      intercepts = proof.applications.filter((a) => a.binding.kind === 'section.parallel-intercept' && a.binding.m === point);
    expect(intercepts).toHaveLength(1);
    const intercept = intercepts[0],
      division = intercept.outputs.find((c) => c.kind === 'division' && c.point === point);
    expect(division).toMatchObject({ a: 'B', b: 'B1' });
    if (division?.kind !== 'division') throw Error('Missing construction-derived division');
    expect(radEq(division.t, radFromRat(rat(1n, 2n)))).toBe(true);
    expect(intercept.premises.some((r) => r.app === constructor.id)).toBe(true);
    expect(proof.applications.filter((a) => a.outputs.some((c) => c.kind === 'division' && c.point === point))).toHaveLength(1);
    const boundary = proof.applications.find((a) => a.binding.kind === 'section.boundary')!;
    expect(boundary.premises.some((r) => r.app === intercept.id)).toBe(true);
    const scale = proof.applications.find((a) => a.binding.kind === 'section.scale-compose' && a.binding.first.includes(point))!;
    expect(scale.premises.some((r) => r.app === intercept.id)).toBe(true);
    expect(proof.applications.some((a) => a.rule === 'section.scale-length' && a.premises.some((r) => r.app === scale.id))).toBe(true);
    const introduction = result.solution.steps.find((s) => blocks[s.id].includes(constructor.id))!;
    expect(stepDefinedLabels(introduction)).toContain('P₁');
    expect(introduction.lines).toContain('P_{1}\\in (BB_{1}),\\quad KP_{1}\\parallel B_{1}C_{1}');
    expect(introduction.lines).toContain(
      '\\dfrac{\\overline{BP_{1}}}{\\overline{BB_{1}}}=\\dfrac{1}{2},\\quad \\dfrac{\\overline{CK}}{\\overline{CC_{1}}}=\\dfrac{1}{2}',
    );
    expect(introduction.note).toMatch(/проектирование.*сохраняет долю/);
    expect(result.solution.steps.length).toBeLessThanOrEqual(4);
    for (const outcome of [legacy, result]) {
      const titles = outcome.solution.steps.map((s) => s.title);
      expect(
        titles.filter((title) => /^(Секущая плоскость|Нормаль плоскости|Пересечение с ребром .+|Вершины сечения на рёбрах)$/.test(title)),
      ).toEqual([]);
    }
    expect(result.solution.steps.map((s) => s.title)).not.toContain('Система координат');
    expect(proof.applications.some((a) => a.rule.startsWith('coordinate.'))).toBe(false);
  });
});
