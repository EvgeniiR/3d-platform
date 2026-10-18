import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSign } from '../../math/rad';
import { vDot, vEq, vSub } from '../../math/vec3';
import { uniqueCues } from '../../scene/cueStrokes';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareSkew } from '../skew/prepare';
import { SKEW_RULES } from '../skew/registry';
import { solvePreparedSkew } from '../skew/solve';
import type { SolutionMethod } from '../types';
import { prepareAngle } from './prepare';
import { ANGLE_RULES } from './registry';
import { solveAngle, solvePreparedAngle } from './solve';

afterEach(() => setAppLocale('ru'));
function bookInput(id: string, method: SolutionMethod) {
  const task = findLibraryTask(id)!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  return {
    task,
    input: {
      ...assembleSolveInput({
        scene: loaded.loaded.scene,
        slots: loaded.loaded.slots,
        taskKind: task.kind,
        statement: {
          mode: 'scene',
          nodes: loaded.loaded.statement,
          edited: false,
          generator: { kind: 'library', taskId: task.id },
        },
      }),
      method,
    },
  };
}

describe('current-step school witnesses', () => {
  it.each(['ru', 'en'] as const)('retains actual carriers, transferred rays and their signed arc after deduplication in %s', (locale) => {
    setAppLocale(locale);
    for (const id of ['cube-distance-skew', 'prism6-diagonals']) {
      const { input } = bookInput(id, id === 'cube-distance-skew' ? 'volume' : 'synthetic');
      const prepared = id === 'cube-distance-skew' ? prepareSkew(input) : prepareAngle('angle-lines', input);
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const result =
        'originalSkewQuestion' in prepared
          ? solvePreparedSkew(prepared, { rules: SKEW_RULES })
          : solvePreparedAngle(prepared, { rules: ANGLE_RULES });
      expect(result.status, 'error' in result ? result.error : id).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      const transfer = result.proof.applications.find((app) => app.binding.kind === 'angle.lines')!;
      if (transfer.binding.kind !== 'angle.lines') throw Error('Missing carrier transfer');
      const claim = transfer.premises.map((ref) => result.store[ref.app].outputs[ref.output]).find((claim) => claim.kind === 'angle');
      if (claim?.kind !== 'angle' || claim.target.kind !== 'rays') throw Error('Missing checked ray premise');
      const step = result.solution.steps.find((step) => result.rendered.diagnostics[step.id]?.includes(transfer.id));
      expect(step, id).toBeDefined();
      const cues = uniqueCues(step!.cues);
      const at = resolvePoint(result.snapshot, claim.target.at)!,
        first = resolvePoint(result.snapshot, claim.target.first)!,
        second = resolvePoint(result.snapshot, claim.target.second)!;
      for (const [a, b] of [
        ...[transfer.binding.first, transfer.binding.second].map(
          (line) => line.map((id) => resolvePoint(result.snapshot, id)!) as [typeof at, typeof at],
        ),
        [at, first],
        [at, second],
      ])
        expect(
          cues.some((cue) => cue.kind === 'segment' && ((vEq(cue.from, a) && vEq(cue.to, b)) || (vEq(cue.from, b) && vEq(cue.to, a)))),
          id,
        ).toBe(true);
      const arcs = cues.filter((cue) => cue.kind === 'angle' && vEq(cue.at, at) && vEq(cue.toward1, first) && vEq(cue.toward2, second));
      expect(arcs, id).toHaveLength(1);
      expect(radSign(vDot(vSub(first, at), vSub(second, at)))).toBe(claim.value.cosSign);
      expect(cues).toEqual(uniqueCues(cues));
    }
  });

  it('retains an obtuse intermediate ray angle while answering with the non-obtuse line angle', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '3' });
    const result = solveAngle(
      'angle-lines',
      { ...assembleSolveInput({ scene, slots: { l1: ['A', 'D'], l2: ['C', 'F'] } }), method: 'synthetic' },
      { rules: ANGLE_RULES },
    );
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.solution.answerTex).toBe('\\varphi = 60^\\circ');
    const transfers = result.proof.applications.filter((app) => app.binding.kind === 'angle.lines');
    expect(transfers.length).toBeGreaterThan(0);
    for (const app of transfers) {
      const ray = app.premises.map((ref) => result.store[ref.app].outputs[ref.output]).find((claim) => claim.kind === 'angle');
      if (ray?.kind !== 'angle' || ray.target.kind !== 'rays') throw Error('Missing rays');
      const step = result.solution.steps.find((step) => result.rendered.diagnostics[step.id]?.includes(app.id))!;
      const at = resolvePoint(result.snapshot, ray.target.at)!,
        first = resolvePoint(result.snapshot, ray.target.first)!,
        second = resolvePoint(result.snapshot, ray.target.second)!;
      expect(
        uniqueCues(step.cues).some((cue) => cue.kind === 'angle' && vEq(cue.at, at) && vEq(cue.toward1, first) && vEq(cue.toward2, second)),
      ).toBe(true);
      expect(radSign(vDot(vSub(first, at), vSub(second, at)))).toBe(ray.value.cosSign);
    }
    expect(
      transfers.some((app) =>
        app.premises.some((ref) => {
          const claim = result.store[ref.app].outputs[ref.output];
          return claim.kind === 'angle' && claim.value.cosSign < 0;
        }),
      ),
    ).toBe(true);
  });
});

describe('advertised school distance and dihedral arguments', () => {
  it.each(['ru', 'en'] as const)('renders and independently replays the cube skew-distance argument in %s', (locale) => {
    setAppLocale(locale);
    const { task, input } = bookInput('cube-distance-skew', 'synthetic');
    const prepared = prepareSkew(input);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const result = solvePreparedSkew(prepared, { rules: SKEW_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.solution.answerTex.replaceAll('.', ',')).toBe(task.expected);
    expect(
      replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context: prepared.context }).ok,
    ).toBe(true);
    for (const step of result.solution.steps) {
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
      if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
    }
  });

  it('keeps the square-pyramid base dihedral proof across heights, scales and half-plane order', () => {
    for (const [a, h] of [
      ['2', '√3'],
      ['4', '2'],
    ])
      for (const reversed of [false, true]) {
        const scene = templateScene('pyramid', { n: '4', a, h, origin: 'center' });
        const input = {
          ...assembleSolveInput({
            scene,
            slots: { edge: reversed ? ['B', 'A'] : ['A', 'B'], p1: reversed ? ['S'] : ['D'], p2: reversed ? ['D'] : ['S'] },
          }),
          method: 'synthetic' as const,
        };
        const prepared = prepareAngle('dihedral-edge', input);
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        const result = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
        expect(result.status, `${a}/${h}/${reversed}`).toBe('proved');
        if (result.status !== 'proved') throw Error(result.status);
        const root = result.store[result.proof.root.app].outputs[result.proof.root.output];
        if (root.kind !== 'angle') throw Error('Missing signed angle');
        const radius = radDiv(parseExact(a), parseExact('2'))!,
          r2 = radMul(radius, radius);
        expect(root.value.cosSign).toBe(1);
        expect(radEq(root.value.cosSquared, radDiv(r2, radAdd(r2, radMul(parseExact(h), parseExact(h))))!)).toBe(true);
        expect(result.solution.steps.length).toBeLessThanOrEqual(6);
        expect(
          replay(result.snapshot, result.candidate, result.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: prepared.context })
            .ok,
        ).toBe(true);
        expect(result.solution.steps.at(-1)!.cues.some((cue) => cue.kind === 'angle' && cue.color === 'result')).toBe(true);
      }
  });
});
