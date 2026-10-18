import { coordinateDisplay } from './semanticPlanes';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radToTex } from '../../math/format';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import katex from 'katex';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { renderGraphProof } from '../claim/renderGraph';
import { applyMeasureScale } from '../dimensions';
import { checkCoordinatePresentation, coordinateScalarKey } from './presentationScalars';
import { NOTE_BUDGET } from '../types';
import { buildCoordinateRenderPlan, projectCoordinateProof } from './renderPolicy';
import { renderCoordinateSection, solveCoordinateSection } from './sections';
import { coordinateBlockRows, coordinatePhysicalRows, createCoordinateTemplate } from './templates';
import type { CheckedCoordinateProof } from './types';

function input(
  options: {
    cube?: boolean;
    triangle?: boolean;
    renamed?: boolean;
    fractional?: boolean;
    dimensions?: { a: string; b: string; c: string };
    refs?: string[];
    longNames?: boolean;
  } = {},
) {
  const scene = templateScene(
    options.cube ? 'cube' : 'box',
    options.dimensions ?? (options.fractional ? { a: 'sqrt(2)/3', b: '3/2', c: '5/4' } : { a: '3', b: '4', c: '12' }),
  );
  let refs = options.refs ?? (options.triangle ? ['B', 'D', 'A1'] : ['A', 'C', 'A1']);
  if (options.longNames) scene.points = scene.points.map((point, at) => ({ ...point, name: `Vertex${at + 1}` }));
  if (options.renamed) {
    const ids = new Map(scene.points.map((point, at) => [point.id, `legacy-${at}`]));
    scene.points = scene.points
      .map((point, at) => ({ ...point, id: ids.get(point.id)!, name: ['u', 'n', 'w1', 'f', 'd', 'g', 'O', 'P1'][at] }))
      .reverse();
    refs = refs.map((id) => ids.get(id)!);
  }
  return { ...assembleSolveInput({ scene, slots: { plane: refs }, taskKind: 'section' }), method: 'coordinate' as const };
}
// One finite native recipe, never a proof-search or global-corpus fixture.
const accepted = new Map<string, CheckedCoordinateProof>();
function proof(options: Parameters<typeof input>[0] = {}) {
  const key = JSON.stringify(options);
  if (!accepted.has(key)) {
    const result = solveCoordinateSection(input(options));
    if (result.status !== 'proved') throw new Error(`Native presentation fixture: ${JSON.stringify(result)}`);
    accepted.set(key, result.proof);
  }
  return accepted.get(key)!;
}
function independentRows(lines: readonly string[]) {
  let rows = 0;
  for (const tex of lines) {
    const environments = [...tex.matchAll(/\\begin\{(vmatrix|aligned)\}([\s\S]*?)\\end\{\1\}/g)];
    rows += environments.length ? environments.reduce((n, match) => n + 1 + [...match[2].matchAll(/\\\\/g)].length, 0) : 1;
  }
  return rows;
}
/** A plane equation with integer coefficients, `f(x,y,z)=4x+3y+z` or `\alpha: 4x+3y+z=d=12`, is one linear form, not additions of values. */
const INTEGER_LINEAR_FORM = /^(?:f\(x,y,z\)=|\\alpha:)[+-]?\d*[xyz](?:[+-]\d*[xyz]){0,2}(?:=d=-?\d+)?$/;
function assertTwoSummands(tex: string) {
  const flat = tex.replace(/\\(?:begin|end)\{(?:aligned|vmatrix)\}|\\(?:left|right)|\s/g, '');
  if (INTEGER_LINEAR_FORM.test(flat)) return;
  function inspect(expression: string) {
    let outer = '';
    for (let at = 0; at < expression.length; at++) {
      const open = expression[at],
        close = open === '{' ? '}' : open === '(' ? ')' : undefined;
      if (!close) {
        outer += open;
        continue;
      }
      let depth = 1,
        end = at + 1;
      for (; end < expression.length && depth; end++) {
        if (expression[end] === open) depth++;
        if (expression[end] === close) depth--;
      }
      inspect(expression.slice(at + 1, end - 1));
      outer += 'x';
      at = end - 1;
    }
    for (const side of outer.split(/[=;&:]/)) {
      const additions = [...side].filter((char, at) => (char === '+' || char === '-') && at > 0 && !'+-'.includes(side[at - 1]));
      expect(additions.length, tex).toBeLessThanOrEqual(1);
    }
  }
  for (const row of flat.split('\\\\')) {
    inspect(row);
    if (tex.includes('\\begin{vmatrix}')) {
      const hidden = row
        .split('&')
        .reduce(
          (sum, cell) => sum + [...cell].filter((c, i) => (c === '+' || c === '-') && i > 0 && !'+-=(;:{'.includes(cell[i - 1])).length,
          0,
        );
      expect(hidden, tex).toBeLessThanOrEqual(1);
    }
  }
}
function noStackedFractions(tex: string) {
  for (const match of tex.matchAll(/\\d?frac/g)) {
    let at = match.index! + match[0].length;
    for (let arg = 0; arg < 2; arg++) {
      if (tex[at] !== '{') {
        at++;
        continue;
      }
      const start = ++at;
      let depth = 1;
      for (; at < tex.length && depth; at++) {
        if (tex[at] === '{') depth++;
        if (tex[at] === '}') depth--;
      }
      expect(tex.slice(start, at - 1), tex).not.toMatch(/\\d?frac/);
    }
  }
}
afterEach(() => setAppLocale('ru'));

describe('checked coordinate C0 presentation', () => {
  it('projects actual typed references and separates algebraic symbols from semantic points', () => {
    const p = proof({ renamed: true }),
      { graph, scene, presentation } = projectCoordinateProof(p);
    expect(graph.cost).toBe(p.cost);
    expect(graph.applications.size).toBe(p.applications.length);
    const visited = new Set<string>();
    for (const id of graph.order) {
      const app = graph.applications.get(id)!;
      expect(new Set(presentation.metadata.get(id)!.dependencies)).toEqual(graph.dependencies.get(id));
      for (const parent of graph.dependencies.get(id)!) {
        expect(visited.has(parent)).toBe(true);
        expect(graph.ancestry.get(id)!.has(parent)).toBe(true);
      }
      for (const symbol of [...presentation.metadata.get(app.id)!.symbolDefinitions, ...presentation.metadata.get(app.id)!.symbolUses])
        expect(scene.points[symbol]).toBeUndefined();
      visited.add(id);
    }
    expect(graph.introductions.size).toBe(0);
    expect(Object.keys(scene.points).sort()).toEqual([...p.source.vertices].sort());
    const plane = p.applications.find((app) => app.output.kind === 'plane')!.output;
    if (plane.kind !== 'plane') throw new Error('Expected checked plane');
    expect(scene.planes[plane.symbol].through).toEqual(coordinateDisplay(p.source.target).refs);
    expect(scene.reservedNames).toEqual(p.source.reservedNames);
  });
  it('retains all twelve classifications and fan terms in the exact C0 partition', () => {
    const p = proof(),
      result = renderCoordinateSection(p);
    expect(result.proofBlocks).toBe(8);
    expect(result.solution.answerTex).toBe('S = 60');
    expect(result.rank.slice(0, 2)).toEqual([p.cost, result.plan.blocks.length]);
    expect(result.plan.cost).toBe(57);
    const ids = result.plan.blocks.flatMap((block) => block.applications.map((app) => app.id));
    expect(ids).toHaveLength(41);
    expect(new Set(ids)).toEqual(new Set(p.applications.map((app) => app.id)));
    expect(
      result.plan.blocks
        .flatMap((block) => block.applications)
        .filter((node) => p.applications.find((app) => app.id === node.owner)!.output.kind === 'edge'),
    ).toHaveLength(12);
    expect(
      result.plan.blocks
        .flatMap((block) => block.applications)
        .filter((node) => p.applications.find((app) => app.id === node.owner)!.binding.kind === 'area.fan-cross'),
    ).toHaveLength(2);
    expect(Object.values(result.rendered.diagnostics).flat().sort()).toEqual([...ids].sort());
    expect(result.rendered.steps.map((step) => independentRows(step.lines))).toEqual([9, 4, 9, 3, 7, 5, 5, 8]);
    expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(result.proofBlocks);
  });
  it('prints the cross product, the normal cut from it and the equation in that normal', () => {
    const p = proof(),
      result = renderCoordinateSection(p),
      lines = result.solution.steps.flatMap((step) => step.lines);
    const normal = p.applications.find((app) => app.output.kind === 'vector' && app.output.role === 'normal')!.output;
    if (normal.kind !== 'vector') throw new Error('Expected normal');
    // The proof keeps the product the normal was cut from; the cut keeps its orientation.
    expect([normal.cross!.x, normal.cross!.y, normal.cross!.z].map(radToTex)).toEqual(['-48', '36', '0']);
    expect([normal.value.x, normal.value.y, normal.value.z].map(radToTex)).toEqual(['-4', '3', '0']);
    expect(lines).toContain(
      '\\mathbf m=\\begin{vmatrix}\\vec{i} & \\vec{j} & \\vec{k}\\\\0 & 0 & 12\\\\3 & 4 & 0\\end{vmatrix}=\\left(-48;\\ 36;\\ 0\\right)',
    );
    expect(lines).toContain('\\mathbf n=\\dfrac{1}{12}\\cdot \\mathbf m=\\left(-4;\\ 3;\\ 0\\right)');
    expect(lines).toContain('f(x,y,z)=-4x+3y');
    expect(lines).toContain('\\alpha: -4x+3y=d=0');
    const normalStep = result.solution.steps.find((step) => step.lines.some((line) => line.includes('\\mathbf m=\\mathbf u\\times')))!;
    expect(normalStep.cues.filter((cue) => cue.kind === 'vector').map((cue) => cue.label)).toEqual(expect.arrayContaining(['u', 'v', 'n']));
    const equation = result.solution.steps.find((step) => step.lines.some((line) => line.includes('f(x,y,z)=')))!;
    expect(equation.cues.some((cue) => cue.kind === 'vector' && cue.label === 'n')).toBe(true);
    expect(lines.join(' ')).not.toContain('-48x');
    expect(lines.join(' ')).not.toContain('coord:');
    expect(lines.some((line) => line.includes('\\mathbf w_{1}'))).toBe(true);
    expect(lines.some((line) => line.includes('\\mathbf w_{2}'))).toBe(true);
    expect(lines.some((line) => line.includes('\\mathbf w_{1}+\\mathbf w_{2}'))).toBe(true);
  });
  it('bounds physical matrix rows, additive summands and notes in both locales over native roles and fractional sides', () => {
    for (const options of [
      {},
      { cube: true },
      { triangle: true },
      { cube: true, triangle: true },
      { fractional: true },
      { fractional: true, triangle: true },
    ]) {
      const p = proof(options),
        before = JSON.stringify(p, (_, value) => (typeof value === 'bigint' ? String(value) : value));
      const ru = renderCoordinateSection(p);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const result = renderCoordinateSection(p);
        expect(result.plan).toEqual(ru.plan);
        expect(result.solution.steps).toHaveLength(result.plan.blocks.length);
        for (let i = 0; i < result.solution.steps.length; i++) {
          const step = result.solution.steps[i],
            rows = independentRows(step.lines);
          expect(rows).toBe(coordinatePhysicalRows(step.lines));
          expect(rows).toBeLessThanOrEqual(coordinateBlockRows(p, result.plan.blocks[i].applications, result.presentation));
          expect(rows).toBeLessThanOrEqual(9);
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.note).not.toBe('');
          if (locale === 'en') {
            expect(step.note).not.toMatch(/[А-Яа-яЁё]/);
            expect(step.title).not.toMatch(/[А-Яа-яЁё]/);
          }
          expect(step.cues.length).toBeGreaterThan(0);
          for (const line of step.lines) {
            expect(line).not.toMatch(/\\dfrac\{0\}\{(?:0|\\left\(0-0\\right\))\}/);
            assertTwoSummands(line);
            noStackedFractions(line);
          }
        }
      }
      expect(JSON.stringify(p, (_, value) => (typeof value === 'bigint' ? String(value) : value))).toBe(before);
    }
  });
  it('cites the actual given cube edge and gives a single triangle an honest area reading', () => {
    setAppLocale('ru');
    const cube = renderCoordinateSection(proof({ cube: true }));
    const lengths = cube.solution.steps.slice(0, 2).flatMap((step) => step.lines);
    expect(lengths).toContain('AD=AB=3');
    expect(lengths).toContain('AA_{1}=AB=3');
    expect(cube.solution.steps[0].note).toContain('Все рёбра куба равны заданному ребру');
    expect(lengths.join(' ')).not.toContain('\\sqrt');
    const triangle = renderCoordinateSection(proof({ triangle: true }));
    expect(triangle.proofBlocks).toBe(7);
    expect(triangle.solution.steps.at(-1)!.note).toContain('Площадь треугольника');
    expect(triangle.solution.steps.at(-1)!.note).not.toContain('Складываем');
    expect(
      triangle.plan.blocks
        .flatMap((block) => block.applications)
        .some((node) => triangle.proof.applications.find((app) => app.id === node.owner)!.binding.kind === 'vector.sum'),
    ).toBe(false);
  });
  it('keeps authored names and selected plane order, with no phantom symbol points', () => {
    const p = proof({ renamed: true }),
      result = renderCoordinateSection(p);
    expect(result.solution.question).toBe(
      `Сечение плоскостью ${coordinateDisplay(p.source.target)
        .refs.map((id) => p.source.points[id].name.replace('1', '₁'))
        .join('')}`,
    );
    expect(new Set(Object.keys(result.rendered.names))).toEqual(new Set(p.source.vertices));
    expect(result.proofBlocks).toBe(8);
    expect(result.rendered.steps.some((step) => step.cues.some((cue) => cue.kind === 'point' && cue.label === 'u'))).toBe(true);
  });
  it('rejects missing or foreign graph applications instead of presenting partial evidence', () => {
    const p = proof(),
      { graph, scene, plan } = buildCoordinateRenderPlan(p);
    expect(() =>
      projectCoordinateProof({ ...p, applications: p.applications.filter((app) => app.binding.kind !== 'source.length') }),
    ).toThrow('missing or forward typed premise');
    const template = createCoordinateTemplate(p, buildCoordinateRenderPlan(p).presentation),
      block = plan.blocks[0];
    const foreign = { ...block, applications: block.applications.map((app, at) => (at ? app : { ...app })) };
    expect(() => renderGraphProof(graph, scene, { ...plan, blocks: [foreign, ...plan.blocks.slice(1)] }, template)).toThrow(
      'foreign or repeated application',
    );
    const point = p.source.vertices[0];
    expect(() => graph.checkIntroductions([point], true)).toThrow('Unknown coordinate render group');
  });
  it('prints the reported three-term box completely with the same charged mathematical proof', () => {
    const p = proof({ dimensions: { a: '1+sqrt(2)+sqrt(3)', b: '2', c: '3' } }),
      result = renderCoordinateSection(p);
    expect(result.presentation.counts.scalarNodes).toBeGreaterThan(0);
    expect(result.cost).toBe(57);
    expect(result.plan.cost).toBe(p.cost);
    expect(result.diagnostics).toMatchObject({ kind: 'coordinate-proof', proof: p, presentation: result.presentation });
    expect(result.manifest).toBe('coordinate-native-v1');
    expect(result.proofBlocks).toBeGreaterThan(8);
    expect(new Set(Object.keys(result.rendered.names))).toEqual(new Set(p.source.vertices));
    expect(new Set(Object.values(result.rendered.diagnostics).flat())).toEqual(new Set(result.presentation.nodes.map((node) => node.id)));
    expect(result.presentation.counts.scalarNodes).toBeLessThanOrEqual(result.presentation.counts.scalarTerms);
    expect(result.presentation.completion.size).toBe(p.applications.length);
    for (const node of result.presentation.nodes) {
      for (const symbol of result.presentation.metadata.get(node.id)!.symbolDefinitions)
        expect(result.rendered.names[symbol]).toBeUndefined();
    }
  });
  it('prints every scalar sink with bounded exact rows for signed, fractional, cancelling and many-term inputs', () => {
    const cases = [
      { dimensions: { a: '4-sqrt(2)+sqrt(3)/2', b: '2/3', c: '5/7' } },
      { dimensions: { a: '1/3+sqrt(2)/5+sqrt(3)/7', b: '1+sqrt(5)', c: '2+sqrt(7)' } },
      { dimensions: { a: '1+sqrt(2)+sqrt(3)-sqrt(2)', b: '2', c: '3' } },
      { dimensions: { a: '1+sqrt(2)', b: '2', c: '3' }, refs: ['A', 'B', 'C'] },
      { dimensions: { a: '1+sqrt(2)', b: '2', c: '3' }, refs: ['B1', 'C', 'D'], longNames: true },
      {
        dimensions: {
          a: '1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)+sqrt(13)+sqrt(17)+sqrt(19)+sqrt(23)+sqrt(29)+sqrt(31)',
          b: '2',
          c: '3',
        },
      },
    ];
    for (const options of cases) {
      const p = proof(options),
        before = JSON.stringify(p, (_, v) => (typeof v === 'bigint' ? String(v) : v));
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const r = renderCoordinateSection(p);
        expect(new Set(r.solution.steps.map((step) => step.title)).size).toBe(r.proofBlocks);
        for (const step of r.solution.steps) {
          expect(independentRows(step.lines)).toBeLessThanOrEqual(9);
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.cues.length).toBeGreaterThan(0);
          if (locale === 'en') expect(step.note! + step.title).not.toMatch(/[А-Яа-яЁё]/);
          for (const line of step.lines) {
            expect(line).not.toMatch(/\\dfrac\{0\}\{(?:0|\\left\(0-0\\right\))\}/);
            assertTwoSummands(line);
            noStackedFractions(line);
            katex.renderToString(line, { throwOnError: true, strict: 'error' });
          }
        }
        katex.renderToString(r.solution.answerTex, { throwOnError: true, strict: 'error' });
        assertTwoSummands(r.solution.answerTex);
      }
      expect(JSON.stringify(p, (_, v) => (typeof v === 'bigint' ? String(v) : v))).toBe(before);
    }
    const many = renderCoordinateSection(proof(cases.at(-1)!));
    const source = many.proof.applications.find(
      (app) => app.binding.kind === 'source.length' && app.output.kind === 'length' && app.output.value.terms.length > 9,
    )!;
    expect(many.plan.blocks.filter((block) => block.applications.some((node) => node.owner === source.id)).length).toBeGreaterThan(1);
  });
  it('keeps long exact answers in reachable notation and applies symbolic and unit scales once', () => {
    const p = proof({ dimensions: { a: '1+sqrt(2)', b: '2', c: '3' } });
    expect(p.value.exact).toBeNull();
    const result = renderCoordinateSection(p, SYMBOL_SCALE);
    const q = result.presentation.aliases.get(coordinateScalarKey({ owner: p.candidate.root.app, kind: 'area.squared' }));
    expect(q).toBeDefined();
    expect(result.solution.answerTex).toContain('\\sqrt{Q_');
    expect(result.solution.answerTex).toContain('\\approx');
    expect(result.solution.steps.flatMap((step) => step.lines).some((line) => line.includes('f(X,Y,Z)'))).toBe(true);
    expect(result.solution.steps.flatMap((step) => step.lines).some((line) => line.includes('f(x,y,z)'))).toBe(false);
    const scaled = applyMeasureScale(result.solution, 'section', SYMBOL_SCALE);
    expect(scaled.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
    expect(scaled.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
    expect(scaled.answerTex).toContain('a^{2}');
    for (const step of scaled.steps) {
      expect(independentRows(step.lines)).toBeLessThanOrEqual(9);
      step.lines.forEach(assertTwoSummands);
    }
    const exact = renderCoordinateSection(proof({ dimensions: { a: '1+sqrt(2)', b: '2', c: '3' }, refs: ['A', 'B', 'C'] }));
    expect(exact.proof.value.exact?.terms.length).toBe(2);
    expect(exact.solution.answerTex).toContain('\\sigma_');
    expect(exact.presentation.aliases.has(coordinateScalarKey({ owner: exact.proof.candidate.root.app, kind: 'root.exact' }))).toBe(true);
    const unit = applyMeasureScale(renderCoordinateSection(p, unitScale('cm')).solution, 'section', unitScale('cm'));
    expect(unit.steps.some((step) => step.id === 'scale-restore')).toBe(false);
    expect(unit.answerTex).toContain('\\text{см}^{2}');
    expect(result.rank.slice(0, 2)).toEqual([p.cost, result.plan.blocks.length]);
  });
  it('rejects missing, forward and partial aliases before any C0 rendering', () => {
    const p = proof({ dimensions: { a: '1+sqrt(2)+sqrt(3)', b: '2', c: '3' } }),
      r = renderCoordinateSection(p);
    const nodes = r.presentation.nodes;
    expect(() => checkCoordinatePresentation(p, { nodes: nodes.filter((node) => node.payload.kind !== 'scalar-alias') })).toThrow();
    const at = nodes.findIndex((node) => node.payload.kind === 'scalar-prefix');
    const first = nodes[at],
      next = nodes[at + 1];
    const forward = [...nodes];
    forward[at] = next;
    forward[at + 1] = first;
    expect(() => checkCoordinatePresentation(p, { nodes: forward })).toThrow();
    if (first.payload.kind !== 'scalar-prefix') throw new Error('Expected checked prefix');
    const partial = [...nodes];
    partial[at] = { ...first, payload: { ...first.payload, prefixEnd: first.payload.prefixEnd + 1 } };
    expect(() => checkCoordinatePresentation(p, { nodes: partial })).toThrow();
    expect(() => checkCoordinatePresentation(p, { nodes: [...nodes, nodes.at(-1)!] })).toThrow();
  });
  it('retains the native adapter boundary and hard ceilings without a legacy retry', () => {
    const data = input();
    expect(solveCoordinateSection({ ...data, method: 'synthetic' }).status).toBe('outside-slice');
    expect(solveCoordinateSection(data, { applications: 0 })).toMatchObject({ status: 'bounded', candidates: [], cap: 'applications' });
    const scene = structuredClone(data.scene!);
    scene.template!.params.a = '9';
    expect(solveCoordinateSection({ ...data, scene }).status).toBe('refused');
  });
});
