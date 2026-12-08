import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import * as ordinary from '../claim/ordinaryFamily';
import { stableKey } from '../claim/identity';
import { ANGLE_ACTIVATION_ENABLED, ANGLE_RULES } from './registry';
import { prepareAngle } from './prepare';
import { solveAngle, solvePreparedAngle } from './solve';
import { renderAngleSolution } from './templates';
import type { AngleKind } from './types';

function book(id: string) {
  const task = findLibraryTask(id)!;
  const result = loadLibraryTask(task);
  if (!result.ok) throw Error(result.error);
  return {
    task,
    input: {
      ...assembleSolveInput({
        ...result.loaded,
        taskKind: task.kind,
        statement: { mode: 'scene', nodes: result.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
      }),
      method: 'synthetic' as const,
    },
  };
}
afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('standalone angle assembly', () => {
  it.each(['cube-midpoint-angle', 'school-box-diagonal-base', 'cube-planes-angle', 'school-octahedron-obtuse-dihedral'])(
    'renders an actual checked %s proof through its registered family',
    (id) => {
      const { task, input } = book(id);
      const outcome = solveAngle(task.kind as AngleKind, input, { rules: ANGLE_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.finish).toBe('semantic-proof');
      expect(outcome.solution.answerTex).toBe(task.expected);
      expect(outcome.proof.context).toEqual({ chapter: input.chapter, method: 'synthetic', allowBeyondSyllabus: false });
      expect(outcome.solution.steps.some((step) => step.view)).toBe(false);
      if (id === 'cube-midpoint-angle') expect(outcome.proofBlocks).toBeLessThanOrEqual(5);
      const prepared = prepareAngle(task.kind as AngleKind, input);
      if (prepared.status !== 'ready') throw Error('Preparation changed');
      const before = stableKey([outcome.snapshot, outcome.proof]);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = renderAngleSolution(outcome.snapshot, outcome.proof, ANGLE_RULES, prepared.question, outcome.renderPlan);
        const steps = rendered.solution.steps;
        expect(new Set(steps.map((step) => step.title)).size).toBe(steps.length);
        for (const step of steps) {
          expect(step.cues.length).toBeGreaterThan(0);
          expect((step.note ?? '').length).toBeLessThanOrEqual(340);
          expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
          if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
        }
        expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      }
      expect(stableKey([outcome.snapshot, outcome.proof])).toBe(before);
    },
    30000,
  );
  it.each(['cube-midpoint-angle', 'cube-line-plane'])(
    'identifies the measuring triangle before evaluating the angle ratio for %s',
    (id) => {
      const { task, input } = book(id);
      const outcome = solveAngle(task.kind as AngleKind, input, { rules: ANGLE_RULES });
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.solution.answerTex).toBe(task.expected);
      expect(outcome.derivation.gaps).toEqual([]);
      const rows = outcome.solution.steps.flatMap(({ lines }) => lines);
      const angle = rows.findIndex((line) => line.startsWith('\\varphi=') && /=\\angle [A-Z]/.test(line));
      const ratio = rows.findIndex((line) => line.includes('\\operatorname{tg}\\varphi=') || line.startsWith('\\cos\\angle '));
      expect(angle, rows.join('\n')).toBeGreaterThanOrEqual(0);
      expect(ratio, rows.join('\n')).toBeGreaterThan(angle);
    },
  );
  it('names the pyramid base centre separately from the median midpoint and identifies the projected angle before measuring it', () => {
    const { task, input } = book('pyramid-lateral-edge-angle');
    const outcome = solveAngle('angle-line-plane', input, { rules: ANGLE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.solution.answerTex).toBe(task.expected);
    expect(outcome.derivation.gaps).toEqual([]);
    const centre = outcome.proof.applications.find(({ binding }) => binding.kind === 'regular.centre')?.binding;
    if (centre?.kind !== 'regular.centre' || !centre.medianMidpoint) throw Error('Expected the centre on the median');
    expect(outcome.rendered.names[centre.centre]).toBe('O');
    expect(outcome.rendered.names[centre.medianMidpoint]).toBe('M');
    const rows = outcome.solution.steps.flatMap(({ lines }) => lines);
    const angle = rows.findIndex((row) => row.includes('=\\angle SAO'));
    const radius = rows.findIndex((row) => row.includes('AO=\\tfrac23 AM'));
    const tangent = rows.findIndex((row) => row.includes('\\operatorname{tg}\\varphi='));
    expect(angle).toBeGreaterThanOrEqual(0);
    expect(radius).toBeGreaterThan(angle);
    expect(tangent).toBeGreaterThan(radius);
    expect(rows.filter((row) => row.includes('=\\angle SAO'))).toHaveLength(1);
    expect(Object.values(outcome.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map(({ id }) => id).sort());
  });
  it('uses the actual base vertex and avoids an occupied centre label on a changed triangular pyramid', () => {
    const scene = templateScene('pyramid', { n: '3', a: '6', h: '2' });
    scene.points = scene.points.map((point) =>
      point.id === 'B' ? { ...point, name: 'Q' } : point.id === 'S' ? { ...point, name: 'T' } : point,
    );
    scene.points.push({ id: 'occupied-centre-label', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'S' } });
    const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['S', 'B'], plane: ['C', 'A', 'B'] } });
    const outcome = solveAngle('angle-line-plane', { ...input, method: 'synthetic' }, { rules: ANGLE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(radEq(outcome.value.cosSquared, parseExact('3/4'))).toBe(true);
    expect(outcome.derivation.gaps).toEqual([]);
    const root = outcome.proof.applications.find(({ id }) => id === outcome.proof.root.app)?.binding;
    if (root?.kind !== 'angle.line-plane-projection') throw Error('Expected the geometric projection of the edge');
    expect(outcome.rendered.names[root.foot]).toBe('O1');
    const rows = outcome.solution.steps.flatMap(({ lines }) => lines);
    const angle = rows.findIndex((row) => row.includes('=\\angle TQO_{1}'));
    const radius = rows.findIndex((row) => row.includes('QO_{1}=') && row.includes('\\sqrt{3}'));
    expect(angle).toBeGreaterThanOrEqual(0);
    expect(radius).toBeGreaterThan(angle);
    const projection = outcome.solution.steps.find(({ lines }) => lines.some((row) => row.includes('=\\angle TQO_{1}')));
    expect(projection?.cues).toContainEqual(expect.objectContaining({ kind: 'angle', at: outcome.proof.points[root.foot] }));
  });
  it('establishes the common edge and the acute linear angle before measuring the cube dihedral', () => {
    const { task, input } = book('cube-planes-angle');
    const outcome = solveAngle('angle-planes', input, { rules: ANGLE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.solution.answerTex).toBe(task.expected);
    expect(outcome.derivation.gaps).toEqual([]);
    expect(outcome.proof.applications.some(({ binding }) => binding.kind === 'perpendicular.three')).toBe(true);
    const rows = outcome.solution.steps.flatMap(({ lines }) => lines);
    const edge = rows.findIndex((row) => row.startsWith('BD=') && row.includes('\\cap'));
    const angle = rows.findIndex((row) => row.includes('=\\angle CHC_{1}'));
    const diagonal = rows.findIndex((row) => row.includes('AC=4\\sqrt{2}'));
    const tangent = rows.findIndex((row) => row.includes('\\operatorname{tg}\\varphi='));
    expect(edge).toBeGreaterThanOrEqual(0);
    expect(angle).toBeGreaterThan(edge);
    expect(diagonal).toBeGreaterThan(angle);
    expect(tangent).toBeGreaterThan(diagonal);
    expect(rows.filter((row) => row.includes('=\\angle CHC_{1}'))).toHaveLength(1);
    expect(Object.values(outcome.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map(({ id }) => id).sort());
  });
  it('uses the same acute projection geometry for a renamed box with a changed height and reversed plane order', () => {
    const scene = templateScene('box', { a: '5', b: '5', c: '2' });
    const names: Record<string, string> = { B: 'J', C: 'Q', C1: 'Y', D: 'V' };
    scene.points = scene.points.map((point) => ({ ...point, name: names[point.id] ?? point.name }));
    const input = assembleSolveInput({ scene, taskKind: 'angle-planes', slots: { plane1: ['D', 'C1', 'B'], plane2: ['C', 'A', 'B'] } });
    const outcome = solveAngle('angle-planes', { ...input, method: 'synthetic' }, { rules: ANGLE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(radEq(outcome.value.cosSquared, parseExact('25/33'))).toBe(true);
    expect(outcome.derivation.gaps).toEqual([]);
    const opening = outcome.solution.steps.find(({ lines }) => lines.some((row) => /^(JV|VJ)=/.test(row) && row.includes('\\cap')));
    expect(opening?.lines.some((row) => /\\angle (Q[A-Z][^\s]*Y|Y[A-Z][^\s]*Q)/.test(row))).toBe(true);
    expect(opening?.cues).toContainEqual(
      expect.objectContaining({
        kind: 'angle',
        at: outcome.proof.points.C,
        toward2: outcome.proof.points.C1,
      }),
    );
  });
  it('names a perpendicular supporting plane by the two lines that certify it', () => {
    const { task, input } = book('cube-diagonals-perpendicular');
    const outcome = solveAngle('angle-lines', input, { rules: ANGLE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.solution.answerTex).toBe(task.expected);
    expect(outcome.derivation.gaps).toEqual([]);
    const criterion = outcome.proof.applications.find(({ binding }) => binding.kind === 'perpendicular.two-directions')?.binding;
    if (criterion?.kind !== 'perpendicular.two-directions') throw Error('Expected the checked two-line normal criterion');
    expect(outcome.snapshot.planes[criterion.plane]).toHaveProperty('triple');
    const step = outcome.solution.steps.find(({ lines }) => lines.includes('BD\\perp (ACC_{1})'));
    expect(step?.note).toContain('(ACC₁)');
    expect(step?.cues).toContainEqual(
      expect.objectContaining({
        kind: 'plane',
        label: 'ACC₁',
        outline: ['A', 'C', 'C1'].map((point) => outcome.proof.points[point]),
      }),
    );
    const rows = outcome.solution.steps.flatMap(({ lines }) => lines);
    expect(rows.some((row) => /[A-Z].*\\(?:in|subset) \(?ACC_\{1\}/.test(row))).toBe(false);
    expect(rows.some((row) => row.includes('AC_{1}A_{1}'))).toBe(false);
    expect(Object.values(outcome.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map(({ id }) => id).sort());
  });
  it('retains the named supporting lines with changed box height and reversed query endpoints', () => {
    const scene = templateScene('box', { a: '5', b: '5', c: '2' });
    const names: Record<string, string> = { C: 'P', C1: 'Q' };
    scene.points = scene.points.map((point) => ({ ...point, name: names[point.id] ?? point.name }));
    const input = assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: ['D', 'B'], l2: ['C1', 'A'] } });
    const outcome = solveAngle('angle-lines', { ...input, method: 'synthetic' }, { rules: ANGLE_RULES });
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.cosSign).toBe(0);
    expect(outcome.derivation.gaps).toEqual([]);
    const step = outcome.solution.steps.find(({ lines }) => lines.some((row) => /\\perp \((APQ|QPA)\)/.test(row)));
    expect(step?.cues.some((cue) => cue.kind === 'plane' && (cue.label === 'APQ' || cue.label === 'QPA'))).toBe(true);
  });
  it('stops at the supplied work budget without retries and keeps the public context unchanged', () => {
    const { task, input } = book('cube-midpoint-angle');
    const prepared = prepareAngle(task.kind as AngleKind, { ...input, chapter: 'volumes' });
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const search = vi.spyOn(ordinary, 'solveOrdinaryFamily');
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES, limits: { proposals: 2, combinations: 2, expansions: 2 } });
    expect(outcome.status).toBe('not-found');
    if (outcome.status !== 'not-found') throw Error(outcome.status);
    expect(outcome.reason).toBe('budget');
    expect(search).toHaveBeenCalledTimes(outcome.attempts.length);
    expect(outcome.attempts.length).toBeGreaterThan(0);
    expect(outcome.attempts).toHaveLength(1);
    expect(new Set(outcome.attempts.map((attempt) => attempt.id)).size).toBe(outcome.attempts.length);
    for (const [request] of search.mock.calls) expect(request.task.context).toEqual(prepared.context);
    expect(outcome.stats.proposals).toBeLessThanOrEqual(2);
    expect('solution' in outcome).toBe(false);
    expect(ANGLE_ACTIVATION_ENABLED).toBe(true);
  });
});
