import { measureAuxiliaries, measurePlanDescriptor } from './ruleDemands';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { canonicalDocument, parseDocument } from '../../app/persist';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from '../../app/document';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radDiv, radEq } from '../../math/rad';
import { vLenSq, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import { NOTE_BUDGET } from '../types';
import { MEASURE_RULES } from './registry';
import { prepareMeasure } from './prepare';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';

function source() {
  const loaded = loadLibraryTask(findLibraryTask('supplement1-tetrahedron-pq-parallel-cm')!);
  if (!loaded.ok) throw Error(loaded.error);
  return loaded.loaded;
}
afterEach(() => setAppLocale('ru'));

describe('authored tetrahedron median intersections', () => {
  it('returns a six-stage public school proof and independently replays every construction and theorem', () => {
    const loaded = source();
    const input = {
      ...assembleSolveInput({ scene: loaded.scene, taskKind: 'segment-ratio', slots: loaded.slots }),
      method: 'synthetic' as const,
    };
    const task = prepareMeasure('segment-ratio', input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    expect(Object.keys(measureAuxiliaries(task.plans[0]))).toHaveLength(4);
    expect(measurePlanDescriptor(task.plans[0]).auxiliaryAllowance).toBe(4);
    const outcome = solvePreparedMeasure(task);
    expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(parseExact('4/25'));
    expect(outcome.solution.steps).toHaveLength(6);
    expect(outcome.proof.quality?.auxiliaryPoints).toBe(4);
    expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(4);
    const resolved = resolveScene(loaded.scene),
      at = (id: string) => resolved.byId.get(id)!.position!;
    expect(radEq(outcome.value.squared, radDiv(vLenSq(vSub(at('P'), at('Q'))), vLenSq(vSub(at('C'), at('M'))))!)).toBe(true);
    expect(
      replay(
        structuredClone(outcome.snapshot),
        outcome.candidate,
        structuredClone(outcome.store),
        MEASURE_RULES,
        { auxiliaries: 4 },
        FIGURE_AUTHORITY,
        {
          context: task.context,
          goalPolicy: measureGoalPolicy(outcome.snapshot, task.question),
        },
      ).ok,
    ).toBe(true);
    const root = outcome.store[outcome.candidate.root.app];
    const answer = root.outputs[outcome.candidate.root.output];
    if (answer.kind !== 'length-ratio-sq') throw Error('Missing ratio root');
    const forged = application(outcome.snapshot, root.binding, root.premises, [{ ...answer, value: parseExact('1') }]);
    const forgedGraph = candidate([...outcome.proof.applications.filter((app) => app.id !== root.id), forged]);
    expect(
      replay(outcome.snapshot, forgedGraph.candidate, forgedGraph.store, MEASURE_RULES, { auxiliaries: 4 }, FIGURE_AUTHORITY, {
        context: task.context,
      }).ok,
    ).toBe(false);
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, { auxiliaries: 3 }, FIGURE_AUTHORITY, {
        context: task.context,
      }),
    ).toMatchObject({ ok: false, error: 'Auxiliary point budget' });
    for (const app of outcome.proof.applications.filter(
      (app) => app.rule.startsWith('projection.parallel-') || app.rule === 'construction.parallel-plane-intersection',
    )) {
      const rule = MEASURE_RULES.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
      for (let i = 0; i < premises.length; i++)
        expect(
          rule.check(
            outcome.snapshot,
            app.binding,
            premises.filter((_, at) => at !== i),
          ),
        ).toBeNull();
    }
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const publicResult = solve('segment-ratio', input);
      expect(publicResult.ok).toBe(true);
      if (!publicResult.ok) throw Error(publicResult.error);
      expect(publicResult.solution.method).toBe('synthetic');
      expect(publicResult.solution.steps).toHaveLength(6);
      expect(publicResult.solution.answerTex).toContain('2:5');
      for (const step of publicResult.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        if (locale === 'en') expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
        expect(step.cues.length).toBeGreaterThan(0);
        step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow());
      }
    }
  });

  it('preserves the ratio across scale, units, renamed labels, source order and reversed segment order', () => {
    for (const [size, scale, reverse] of [
      ['1/3', SYMBOL_SCALE, false],
      ['sqrt(2)', unitScale('cm'), true],
      ['7', undefined, true],
    ] as const) {
      const loaded = source(),
        scene = loaded.scene;
      // Rebuild the source dimensions, including its exact native coordinates.
      const task = findLibraryTask('supplement1-tetrahedron-pq-parallel-cm')!;
      const rebuilt = loadLibraryTask({ ...task, template: { ...task.template!, params: { ...task.template!.params, a: size } } });
      if (!rebuilt.ok) throw Error(rebuilt.error);
      scene.points = rebuilt.loaded.scene.points;
      scene.template = rebuilt.loaded.scene.template;
      if (reverse) {
        scene.points.reverse();
        scene.points.forEach((point, i) => {
          point.name = `Teacher${i}`;
        });
        const p = scene.points.find((point) => point.id === 'P')!.def;
        if (p.kind === 'cross-plane') {
          p.refs = ['L', 'B', 'M', 'C'];
          p.a = 'K';
          p.b = 'A';
        }
        for (const id of ['K', 'L', 'M']) {
          const d = scene.points.find((point) => point.id === id)!.def;
          if (d.kind === 'midpoint') [d.a, d.b] = [d.b, d.a];
        }
      }
      const slots = reverse ? { s1: ['M', 'C'], s2: ['Q', 'P'] } : { s1: ['P', 'Q'], s2: ['C', 'M'] };
      const input = assembleSolveInput({ scene, taskKind: 'segment-ratio', slots, scale });
      const taskPrepared = prepareMeasure('segment-ratio', input);
      expect(taskPrepared.status).toBe('ready');
      if (taskPrepared.status !== 'ready') throw Error(taskPrepared.reason);
      const result = solvePreparedMeasure(taskPrepared);
      expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.value.squared).toEqual(parseExact(reverse ? '25/4' : '4/25'));
      expect(result.solution.steps).toHaveLength(6);
      expect(result.solution.steps.map((step) => step.title).some((title) => title.includes('Teacher'))).toBe(reverse);
    }
  });

  it('reconstructs the same source and school certificate after an actual document round trip', () => {
    const loaded = source();
    const opened = parseDocument({
      format: DOCUMENT_FORMAT,
      version: DOCUMENT_VERSION,
      scene: {
        template: loaded.scene.template,
        extraPoints: loaded.scene.points.filter((point) => point.role === 'aux').map(({ name, def }) => ({ name, def })),
      },
      taskKind: 'segment-ratio',
      solutionMethod: 'synthetic',
      slots: loaded.slots,
      statement: '',
    });
    if (!opened.ok) throw Error(JSON.stringify(opened.errors));
    const reloaded = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(opened.document))));
    if (!reloaded.ok) throw Error(JSON.stringify(reloaded.errors));
    expect(reloaded.document.solutionMethod).toBe('synthetic');
    const before = prepareMeasure(
      'segment-ratio',
      assembleSolveInput({
        scene: opened.document.scene,
        taskKind: opened.document.taskKind,
        slots: opened.document.slots,
        scale: opened.document.scale,
      }),
    );
    const after = prepareMeasure(
      'segment-ratio',
      assembleSolveInput({
        scene: reloaded.document.scene,
        taskKind: reloaded.document.taskKind,
        slots: reloaded.document.slots,
        scale: reloaded.document.scale,
      }),
    );
    expect(before.status).toBe('ready');
    expect(after.status).toBe('ready');
    if (before.status !== 'ready' || after.status !== 'ready') throw Error('Missing saved source');
    expect(after.plans[0].snapshot.sources).toEqual(before.plans[0].snapshot.sources);
    expect(after.plans[0].snapshot.points.P.definition).toEqual(before.plans[0].snapshot.points.P.definition);
    const result = solvePreparedMeasure(after);
    expect(result.status).toBe('proved');
    if (result.status === 'proved') expect(result.solution.answerTex).toContain('2:5');
  });

  it('retains a precise admission refusal for shifted authored planes', () => {
    const loaded = source();
    const p = loaded.scene.points.find((point) => point.id === 'P')!.def;
    if (p.kind !== 'cross-plane') throw Error('Wrong source');
    p.shift = '0';
    const input = {
      ...assembleSolveInput({ scene: loaded.scene, taskKind: 'segment-ratio', slots: loaded.slots }),
      method: 'synthetic' as const,
    };
    expect(prepareMeasure('segment-ratio', input)).toMatchObject({ status: 'outside-framework', reason: 'intersection-source' });
    expect(solve('segment-ratio', input)).toMatchObject({ ok: false, error: expect.stringContaining('без смещения плоскости') });
  });

  it('keeps an unanswered goal when the median recipe does not apply without borrowing a coordinate ratio', () => {
    const loaded = source();
    const originalInput = {
      ...assembleSolveInput({ scene: loaded.scene, taskKind: 'segment-ratio', slots: loaded.slots }),
      method: 'synthetic' as const,
    };
    const originalTask = prepareMeasure('segment-ratio', originalInput);
    if (originalTask.status !== 'ready') throw Error(originalTask.reason);
    const original = solvePreparedMeasure(originalTask);
    expect(original.status).toBe('proved');
    if (original.status !== 'proved') throw Error(original.status);
    loaded.scene.points.find((point) => point.id === 'K')!.def = { kind: 'ratio', a: 'B', b: 'D', m: '1', n: '2' };
    const input = {
      ...assembleSolveInput({ scene: loaded.scene, taskKind: 'segment-ratio', slots: loaded.slots }),
      method: 'synthetic' as const,
    };
    const task = prepareMeasure('segment-ratio', input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.plans.map((plan) => measurePlanDescriptor(plan).id)).toEqual(['graph.segment-ratio']);
    const snapshot = task.plans[0].snapshot;
    expect(snapshot.points.K).toMatchObject({ origin: 'given', definition: { kind: 'division', a: 'B', b: 'D', t: parseExact('1/3') } });
    const unanswered = solvePreparedMeasure(task);
    expect(unanswered).toMatchObject({ status: 'not-found', reason: 'closure-exhausted', stats: { caps: [] } });
    expect('solution' in unanswered).toBe(false);
    expect(
      replay(snapshot, original.candidate, original.store, MEASURE_RULES, { auxiliaries: 4 }, FIGURE_AUTHORITY, { context: task.context })
        .ok,
    ).toBe(false);
    expect(solve('segment-ratio', input).ok).toBe(false);
    expect(solve('segment-ratio', { ...input, method: 'coordinate' }).ok).toBe(true);
  });
});
