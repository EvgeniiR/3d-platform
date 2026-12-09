import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareSectionSource } from './prepare';
import { solveSection } from './solve';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import { sectionTraceProofCertificate } from './traceCertificate';

afterEach(() => setAppLocale('ru'));

it.each([
  ['supplement1-cube-klm', 'K', null, '8869/16'],
  ['supplement1-cube-klm', 'K', '2/5', '323253/400'],
  ['supplement1-cube-parallel-bc1', 'M', null, '384'],
  ['supplement1-cube-parallel-bc1', 'M', '2/5', '8448/25'],
])('checks the trace area of %s with %s at a share of %s', (id, moved, share, squaredArea) => {
  if (moved === 'K' && share) setAppLocale('en');
  const task = findLibraryTask(id);
  if (!task) throw Error('Library task missing');
  const result = loadLibraryTask(task);
  if (!result.ok) throw Error(result.error);
  const { scene, slots } = result.loaded;
  if (share) {
    const point = scene.points.find(({ name }) => name === moved)!;
    const [a, b] = moved === 'K' ? ['A1', 'D1'] : ['D1', 'C1'];
    point.def = { kind: 'on-line', a, b, t: share };
  }

  const input = { ...assembleSolveInput({ scene, taskKind: 'section', slots }), method: 'traces' as const };
  const prepared = prepareSectionSource(input, 'section');
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const planned = sourceTraceSectionBoundaries(
    { base: prepared.base, context: prepared.context, question: prepared.question },
    { parallelBaseAltitude: true },
  );
  const altitude = planned.plans.find(({ demands }) => demands.some(({ binding }) => binding.kind === 'section.area-parallel-bases'));
  if (moved === 'M' && share) {
    expect(altitude).toBeUndefined();
  } else {
    expect(altitude?.demands.some(({ binding }) => binding.kind === 'metric.right-triangle-offset-altitude')).toBe(true);
    expect(altitude?.demands.some(({ binding }) => binding.kind === 'perpendicular.three')).toBe(true);
  }

  const solved = solveSection(input, 'section');
  if (solved.status !== 'proved') throw Error(solved.status);
  expect(radEq(solved.squaredArea, parseExact(squaredArea))).toBe(true);
  expect(sectionTraceProofCertificate(solved.snapshot, solved.proof)).not.toBeNull();
  if (moved === 'K') {
    expect(solved.proof.applications.some(({ rule }) => rule === 'section.area-parallel-bases')).toBe(true);
    expect(solved.derivation.gaps).toEqual([]);
    expect(solved.visibleSteps).toBeLessThanOrEqual(7);
    const text = solved.solution.steps.map(({ note }) => note).join(' ');
    const formulas = solved.solution.steps.flatMap(({ lines }) => lines);
    expect(text).toMatch(share ? /positive factor 3\/4/ : /положительным коэффициентом 3\/4/);
    expect(formulas.some((line) => /^MP_\{1\}=\\dfrac\{3\}\{4\}\\cdot (?:LK|KL)/.test(line))).toBe(true);
    const height = solved.solution.steps.find(({ lines }) => lines.some((line) => line.startsWith('TP_{1}=DT-DP_{1}=')));
    expect(height?.cues.filter((cue) => cue.kind === 'angle')).toHaveLength(1);
    expect(height?.cues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'segment', color: 'b', dashed: true }),
        expect.objectContaining({ kind: 'segment', color: 'result', dashed: false }),
        expect.objectContaining({ kind: 'point', label: 'H', keepMarkerClear: true }),
      ]),
    );
  }
});

it.each([
  [null, '8869/16'],
  [{ a: '6', b: '9', c: '5' }, '15533/32'],
])('uses the checked trapezoid height in the synthetic solution of the cut with box dimensions %j', (dimensions, areaSquared) => {
  const task = findLibraryTask('supplement1-cube-klm')!;
  const loaded = loadLibraryTask(dimensions ? { ...task, template: { id: 'box', params: dimensions } } : task);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  const input = { ...assembleSolveInput({ scene, taskKind: 'section', slots }), method: 'synthetic' as const };
  const solved = solveSection(input, 'section');
  if (solved.status !== 'proved' || !solved.proof.quality) throw Error(solved.status);
  expect(radEq(solved.squaredArea, parseExact(areaSquared))).toBe(true);
  expect(solved.proof.applications.map(({ rule }) => rule)).toContain('section.area-parallel-bases');
  expect(solved.proof.quality.cost).toBeLessThanOrEqual(78);
  expect(solved.derivation.gaps).toEqual([]);
});
