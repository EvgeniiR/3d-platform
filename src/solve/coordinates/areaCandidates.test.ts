import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { serializeCoordinateProofDiagnostics } from '../bench/coordinateProofDiagnostics';
import { coordinatePhysicalRows } from './templates';
import { radEq } from '../../math/rad';
import { CoordinateBudget } from './budget';
import { coordinateCandidateKey } from './areaAlgebra';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { planeOfSlot } from '../givenPlane';
import { prepareCoordinate } from './sources';
import { planCoordinate } from './plan';
import { evaluateCoordinate, replayCoordinate, replayCoordinateCandidates } from './replay';
import { prepareCoordinatePresentation } from './presentationScalars';
import { compareCoordinateSections, renderCoordinateSection } from './sections';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';

function candidates(id: string, limits = {}) {
  const input = coordinateFixtureInput(coordinateFixture(id));
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw new Error(given);
  const budget = new CoordinateBudget(limits);
  const prepared = prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a', budget });
  if (prepared.status !== 'ready') throw new Error(prepared.status);
  const planned = planCoordinate(prepared.source, limits, { slice: 'c2a', budget });
  return { input, source: prepared.source, planned, budget };
}

describe('general coordinate section area candidates', () => {
  it('replays the parallel bases and height of an axis-aligned trapezoid before printing its area', () => {
    const loaded = loadLibraryTask(findLibraryTask('school-pyramid4-trapezoid-section')!);
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots } = loaded.loaded;
    const input = assembleSolveInput({ scene, slots, taskKind: 'section' });
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw Error(given);
    const prepared = prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a' });
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const planned = planCoordinate(prepared.source, {}, { slice: 'c2a' });
    if (planned.status !== 'complete') throw Error(planned.status);
    const candidate = planned.candidates.find(({ recipe }) => recipe === 'axis-trapezoid')!;
    const checked = replayCoordinate(prepared.source, candidate);
    if (checked.status !== 'ok') throw Error(checked.reason);
    const rendered = renderCoordinateSection(checked.proof, undefined, prepareCoordinatePresentation(checked.proof, { layout: 'c2a' }));
    expect(rendered.solution.steps).toHaveLength(4);
    expect(rendered.solution.steps[1].lines.some((line) => line.includes('n_{x}=0'))).toBe(true);
    expect(rendered.solution.steps.at(-1)?.title).toContain('трапеции');
    expect(rendered.solution.steps.at(-1)?.lines.at(-1)).toContain('9\\sqrt{97}');
    const root = candidate.applications.at(-1)!;
    if (root.output.kind !== 'area' || !root.output.trapezoid) throw Error('Missing checked trapezoid');
    expect(
      replayCoordinate(prepared.source, {
        ...candidate,
        applications: [
          ...candidate.applications.slice(0, -1),
          {
            ...root,
            output: { ...root.output, trapezoid: { ...root.output.trapezoid, start: 1 - root.output.trapezoid.start } },
          },
        ],
      }),
    ).toMatchObject({ status: 'invalid', reason: 'operation' });
  });
  it.each(['cube-section-hexagon', 'school-box-diagonal-section'])(
    'enumerates distinct fans and boundary vector area for %s with independent replay and presentation',
    (id) => {
      const { source, planned, budget } = candidates(id);
      expect(planned.status).toBe('complete');
      if (planned.status !== 'complete') throw new Error(planned.status);
      const checked = replayCoordinateCandidates(source, planned.candidates, {}, { budget });
      expect(checked.status).toBe('ok');
      if (checked.status !== 'ok') throw new Error(checked.reason);
      const polygon = checked.proofs[0].applications.find((app) => app.output.kind === 'boundary')!.output;
      if (polygon.kind !== 'boundary') throw new Error('Missing polygon');
      const n = polygon.cycle.length;
      expect(planned.candidates.filter((candidate) => candidate.recipe.endsWith('fan'))).toHaveLength(n === 4 ? 2 : n);
      expect(new Set(planned.candidates.map(coordinateCandidateKey)).size).toBe(planned.candidates.length);
      expect(planned.candidates.at(-1)!.recipe).toBe('polygon-vector-area');
      const prefix = planned.candidates[0].applications.filter((app) => app.output.kind === 'edge');
      for (const proof of checked.proofs) {
        expect(radEq(proof.value.squared, checked.proofs[0].value.squared)).toBe(true);
        for (const app of prefix) expect(proof.applications.find((other) => other.id === app.id)).toBe(app);
        const rendered = renderCoordinateSection(proof, undefined, prepareCoordinatePresentation(proof, { layout: 'c2a' }));
        expect(rendered.solution.steps.length).toBeGreaterThan(0);
        expect(rendered.cost).toBe(proof.cost);
        expect(rendered.solution.steps.every((step) => step.cues.length > 0)).toBe(true);
        expect(new Set(rendered.solution.steps.map((step) => step.title)).size).toBe(rendered.solution.steps.length);
        expect(
          serializeCoordinateProofDiagnostics(rendered.diagnostics, rendered.solution.steps, 'coordinate', rendered.solution)
            .structuralIssues,
        ).toEqual([]);
        for (const step of rendered.solution.steps) {
          expect(coordinatePhysicalRows(step.lines)).toBeLessThanOrEqual(9);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
        }
      }
      const vector = checked.proofs.at(-1)!;
      expect(vector.applications.filter((app) => app.binding.kind === 'area.edge-cross')).toHaveLength(n);
      expect(vector.applications.some((app) => app.binding.kind === 'area.fan-cross')).toBe(false);
      expect(vector.cost - checked.proofs[0].cost).toBe(12 - 2 * n);
      setAppLocale('en');
      const english = renderCoordinateSection(vector, undefined, prepareCoordinatePresentation(vector, { layout: 'c2a' }));
      expect(english.solution.steps.map((step) => step.title + step.note).join('')).not.toMatch(/[А-Яа-яЁё]/);
      setAppLocale('ru');
    },
  );

  it('keeps the winning exact algebra proof independent of presentation grouping', () => {
    const { source, planned } = candidates('cube-section-hexagon');
    if (planned.status !== 'complete') throw new Error(planned.status);
    const checked = replayCoordinateCandidates(source, planned.candidates);
    if (checked.status !== 'ok') throw new Error(checked.reason);
    const rendered = checked.proofs
      .slice(0, 2)
      .map((proof) => renderCoordinateSection(proof, undefined, prepareCoordinatePresentation(proof, { layout: 'c2a' })));
    expect(rendered[0].proof.cost).toBe(rendered[1].proof.cost);
    const winner = [...rendered].sort(compareCoordinateSections)[0].proof;
    const repackaged = rendered.map((result) => ({
      ...result,
      proofBlocks: result.proof === winner ? 100 : 1,
      rank: [result.cost, result.proof === winner ? 100 : 1, result.rank[2]] as const,
    }));
    expect([...repackaged].reverse().sort(compareCoordinateSections)[0].proof).toBe(winner);
    expect(compareCoordinateSections(repackaged[0], repackaged[1])).toBe(compareCoordinateSections(rendered[0], rendered[1]));
  });

  it('rejects a changed fan anchor, missing directed boundary product, and duplicate semantic fan', () => {
    const { source, planned } = candidates('cube-section-hexagon');
    if (planned.status !== 'complete') throw new Error(planned.status);
    const fan = structuredClone(planned.candidates[1]);
    const cross = fan.applications.find((app) => app.binding.kind === 'area.fan-cross')!;
    if (cross.binding.kind !== 'area.fan-cross') throw new Error('Missing fan');
    const altered = {
      ...fan,
      applications: fan.applications.map((app) => (app === cross ? { ...app, binding: { ...cross.binding, origin: 0 } } : app)),
    };
    expect(replayCoordinate(source, altered).status).toBe('invalid');
    const vector = planned.candidates.at(-1)!;
    expect(
      replayCoordinate(source, {
        ...vector,
        applications: vector.applications.filter((app) => app.binding.kind !== 'area.edge-cross' || app.binding.index !== 0),
      }).status,
    ).toBe('invalid');
    const boundary = vector.applications.find((app) => app.output.kind === 'boundary')!.output;
    const partial = vector.applications.filter((app) => app.output.kind === 'vector' && app.output.role === 'sum').at(-2)!.output;
    if (partial.kind !== 'vector') throw new Error('Missing partial vector sum');
    expect(() =>
      evaluateCoordinate(source, { kind: 'area.from-cross', plane: 'coord:plane', sum: partial.symbol }, [boundary, partial], () => {}),
    ).toThrow();
    expect(
      replayCoordinateCandidates(source, [
        { ...vector, applications: vector.applications.filter((app) => app.output.kind !== 'boundary') },
      ]),
    ).toMatchObject({ status: 'invalid', reason: 'candidates' });
    expect(replayCoordinateCandidates(source, [planned.candidates[0], structuredClone(planned.candidates[0])])).toMatchObject({
      status: 'invalid',
      reason: 'candidates',
    });
  });

  it('caps candidate enumeration explicitly and keeps the already retained certificates', () => {
    const { source, planned, budget } = candidates('cube-section-hexagon', { candidates: 2 });
    expect(planned).toMatchObject({ status: 'bounded', cap: 'candidates' });
    if (planned.status !== 'bounded') throw new Error(planned.status);
    expect(planned.candidates).toHaveLength(2);
    expect(budget.capHits).toEqual(['candidates']);
    expect(replayCoordinateCandidates(source, planned.candidates, {}, { budget }).status).toBe('ok');
  });
});
