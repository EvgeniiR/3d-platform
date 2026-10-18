import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../i18n/locale';
import { crossSection } from '../geometry/section';
import { vEq } from '../math/vec3';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { traceContext } from './traceContext';
import { solve } from './solvers';
import { runRoute } from './traceRoute';
import { solveTraces, traceConstruction } from './traces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { auxiliaryCarrierMembership, traceAuxiliaryCarriers } from './traceAuxiliaryCarriers';

function fixture(first = '1', second = '2', side = '4') {
  const scene = templateScene('cube', { a: side });
  scene.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'ratio', a: 'D', b: 'A1', m: first, n: second } },
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B1', m: '1', n: '2' } },
  );
  const input = assembleSolveInput({ scene, slots: { plane: ['M', 'N', 'K'] }, taskKind: 'section' });
  const prepared = traceContext(input, [], null);
  if ('stop' in prepared) throw new Error('Unexpected trace stop');
  return { scene, input, ctx: prepared.ctx };
}

describe('constructive auxiliary trace carriers', () => {
  it('reaches a section through an uncatalogued plane with displayed native incidence reasons', () => {
    const { input, ctx } = fixture();
    const carrier = ctx.sections.find(
      (section) => section.section?.auxiliary && ['A1', 'B', 'D'].every((id) => section.refs.some((point) => point.id === id)),
    );
    expect(carrier).toBeDefined();
    const faceOnly = runRoute(ctx, [], null);
    expect(faceOnly.ok).toBe(false);
    const result = runRoute(ctx, [carrier!], null);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.run.shape).toContain('aux-plane');
    expect(result.run.shape).not.toContain('diagonal-section');
    const construction = result.run.steps.find((step) => step.title.startsWith('Вспомогательная плоскость'))!;
    expect(construction).toBeDefined();
    expect(construction.lines.filter((line) => line.includes('\\cap'))).toHaveLength(3);
    expect(construction.note).toContain('неколлинеарные');
    expect(result.run.steps.at(-1)!.id).toBe('traces-close');
    for (const step of result.run.steps) {
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
    const all = traceConstruction(input);
    expect(all.ok).toBe(true);
    if (!all.ok) throw new Error(all.error);
    expect(all.routes.some((route) => route.shape.includes('aux-plane'))).toBe(true);
    const route = all.routes.find((route) => route.shape.includes('aux-plane'))!;
    const publicConstruction = solveTraces(
      'construct-section',
      { ...input, method: 'traces', route: route.code },
      measureTraceSection,
      proveTraceVertices,
    );
    expect(publicConstruction.ok).toBe(true);
    if (!publicConstruction.ok) throw new Error(publicConstruction.error);
    expect(
      publicConstruction.search && 'generation' in publicConstruction.search ? publicConstruction.search.generation : undefined,
    ).toEqual([
      { id: 'trace-carriers', examined: 56, generated: ctx.carrierGeneration!.produced, capHit: false, limits: { carriers: 16 } },
    ]);
    const publicOutcome = solve('construct-section', { ...input, method: 'traces', route: route.code });
    expect(publicOutcome.ok).toBe(true);
    expect(publicOutcome.search).toEqual(publicConstruction.search);
    expect(publicConstruction.solution.route).toEqual(route.code);
    expect(publicConstruction.solution.steps.some((step) => step.title.startsWith('Вспомогательная плоскость'))).toBe(true);
  });

  it('certifies every generated triangle against the independent cut over a grid of scales and directed shares', () => {
    for (const side of ['2', 'sqrt(2)', '7/3'])
      for (const ratio of [
        ['1', '2'],
        ['2', '3'],
        ['3', '1'],
      ]) {
        const { input, ctx } = fixture(...(ratio as [string, string]), side);
        const carriers = ctx.sections.filter((section) => section.section?.auxiliary);
        expect(carriers.length).toBeGreaterThan(0);
        expect(carriers.length).toBeLessThanOrEqual(16);
        for (const carrier of carriers) {
          const oracle = crossSection(input.faces!, carrier.plane);
          expect(oracle.ok && oracle.section.kind === 'polygon' && oracle.section.polygon.length).toBe(3);
          if (!oracle.ok || oracle.section.kind !== 'polygon') throw new Error('Missing polygon');
          expect(oracle.section.polygon.every((point) => carrier.vertices.some((other) => vEq(point, other)))).toBe(true);
          expect(carrier.section!.incidence).toHaveLength(3);
        }
      }
  });

  it('requires authored line incidence instead of coincident coordinates and records finite carrier allocation', () => {
    const { input, ctx } = fixture();
    const carrier = ctx.sections.find((section) => section.section?.auxiliary)!;
    const original = ctx.givenIntro.find((intro) => intro.given!.point.id === 'M')!;
    expect(auxiliaryCarrierMembership(input, carrier, original)).not.toBeNull();
    const scene = structuredClone(input.scene!);
    scene.points.find((point) => point.id === 'M')!.def = { kind: 'coords', x: '2', y: '2', z: '0' };
    expect(auxiliaryCarrierMembership({ ...input, scene }, carrier, original)).toBeNull();
    const nativeContext = { ...ctx, sections: ctx.sections.filter((face) => !face.section?.auxiliary) };
    const zero = traceAuxiliaryCarriers(input, nativeContext, 0);
    expect(zero).toEqual({ carriers: [], generation: { candidatesExamined: 0, produced: 0, limit: 0, capHit: true } });
    expect(traceAuxiliaryCarriers(input, { ...ctx, read: { ok: true, faces: [] } }, 0).generation.capHit).toBe(false);
    const limited = traceAuxiliaryCarriers(input, nativeContext, 1);
    expect(limited.carriers).toHaveLength(1);
    expect(limited.generation).toMatchObject({ produced: 1, limit: 1, capHit: true });
    const complete = traceAuxiliaryCarriers(input, nativeContext, 10000);
    expect(complete.generation).toEqual({ candidatesExamined: 56, produced: complete.carriers.length, limit: 10000, capHit: false });
    expect(complete.generation.candidatesExamined).toBeGreaterThan(limited.generation.candidatesExamined);
    expect(limited.carriers[0].refs).toEqual(complete.carriers[0].refs);
    expect(traceAuxiliaryCarriers(input, nativeContext, 17).generation.capHit).toBe(false);
    for (const invalid of [-1, 1.5, Infinity, NaN]) expect(() => traceAuxiliaryCarriers(input, ctx, invalid)).toThrow('limit');
    const unproved = traceAuxiliaryCarriers({ ...input, scene }, nativeContext, 10000);
    expect(unproved.carriers.some((face) => ['A1', 'B', 'D'].every((id) => face.refs.some((point) => point.id === id)))).toBe(false);
  });

  it('distinguishes a stopped generation from an exhausted carrier tactic in construction evidence', () => {
    const { input } = fixture();
    const stopped = traceConstruction(input, [], 0);
    expect(stopped.ok).toBe(false);
    expect(stopped.carrierGeneration).toEqual({ candidatesExamined: 0, produced: 0, limit: 0, capHit: true });
    expect(stopped.search).toMatchObject({ reason: 'generation-budget', generation: [{ capHit: true, examined: 0, generated: 0 }] });
    if (stopped.ok) throw new Error('Expected bounded refusal');
    expect(stopped.error).toContain('поиск построения этого сечения не завершён');
    expect(stopped.error).not.toContain('не поддерживает');
    const complete = traceConstruction(input, [], 10000);
    expect(complete.ok).toBe(true);
    expect(complete.carrierGeneration).toMatchObject({ candidatesExamined: 56, capHit: false, limit: 10000 });
    expect(complete.search && 'generation' in complete.search ? complete.search.generation?.[0] : undefined).toMatchObject({
      examined: 56,
      capHit: false,
    });
  });

  it('localizes auxiliary construction and route terminology without claiming a diagonal-section definition', () => {
    setAppLocale('en');
    const { input } = fixture();
    const result = traceConstruction(input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const route = result.routes.find((route) => route.shape.includes('aux-plane'))!;
    expect(route.label).toContain('auxiliary planes');
    const plane = route.steps.find((step) => step.title.startsWith('Auxiliary plane'))!;
    expect(plane.note).not.toMatch(/[А-Яа-яЁё]/);
    expect(plane.note).not.toContain('diagonal');
    setAppLocale('ru');
  });
});
