/** Original native-corner references through actual searches, replay, adapters and complete presentation. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { displayName, escapeName, plainName } from '../../math/format';
import { radAdd, radEq, radFromInt, radMul, radSquare, radDiv, radSign } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { TEACHER_REFERENCES } from '../bench/references';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { solve } from '../solvers';
import { schoolTraceMeasurement } from '../traceSchoolMeasurement';
import { traceConstruction } from '../traces';
import { sectionKindAnswer } from '../sectionKind';
import { classifyPolygon } from '../../geometry/polygonKind';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSection } from './prepare';
import { solvePreparedSection } from './solve';
import { sectionOutcome, SECTION_ACTIVATION_ENABLED } from './publicAdapter';
import { SECTION_AREA_PLANNERS, SECTION_KIND_PLANNERS, SECTION_RULES } from './registry';
import { checkedTraceTeaching } from './retainedTraceTeachingCore';
import { sectionTraceCertificate } from './traceCertificate';
import { factKey } from '../claim/identity';
import type { ReplayedProof } from '../claim/types';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { assertDerivationEvidence } from '../claim/derivationEvidence';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { radMulRat } from '../../math/rad';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

function expectAllSideLengths(proof: ReplayedProof) {
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  if (root.kind !== 'section-kind' && root.kind !== 'section-area-sq') throw Error('Missing native triangle root');
  const lengths = proof.applications.flatMap((app) => app.outputs).filter((claim) => claim.kind === 'length-sq');
  for (const [i, a] of root.cycle.entries()) {
    const b = root.cycle[(i + 1) % root.cycle.length];
    expect(
      lengths.some(
        (claim) => radSign(claim.value) > 0 && factKey(claim) === factKey({ kind: 'length-sq', segment: [a, b], value: claim.value }),
      ),
    ).toBe(true);
  }
}

/** A generous bound on the printed steps of a native corner argument: it catches a runaway, not a re-split of the steps. */
const STEP_CEILING = 12;
const cases = [
  { id: 'cube-section-triangle', kind: 'section' },
  { id: 'school-box-triangular-section', kind: 'section' },
  { id: 'supplement1-cube-kind-a1bc1', kind: 'section-kind' },
] as const;
afterEach(() => setAppLocale('ru'));

describe('complete native box-corner arguments', () => {
  it.each(cases)(
    '$id preserves its original complete school argument in traces and the enabled geometric preview',
    (c) => {
      const reference = TEACHER_REFERENCES.find((r) => r.task === c.id && r.method === 'traces')!;
      expect(reference).toBeDefined();
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const base = libraryInput(LIBRARY.find((t) => t.id === c.id)!).input;
        for (const method of ['traces', 'synthetic'] as const) {
          const input = { ...base, method },
            prepared = prepareSection(input, c.kind, c.kind === 'section' ? SECTION_AREA_PLANNERS : SECTION_KIND_PLANNERS);
          if (prepared.status !== 'ready') throw Error(prepared.reason);
          const outcome = method === 'traces' ? solve(c.kind, input) : sectionOutcome(c.kind, input, true);
          if (!outcome?.ok || outcome.diagnostics?.kind !== 'semantic-proof')
            throw Error(outcome?.ok ? 'Expected complete semantic proof' : outcome?.error);
          const { proof, blocks } = outcome.diagnostics;
          expect(proof.context.method).toBe(method);
          expect(
            prepared.plans.some(
              (plan) => plan.snapshot.id === proof.snapshot && sectionTraceCertificate(plan.snapshot, plan.recipe, proof) !== null,
            ),
          ).toBe(true);
          expect(proof.applications.flatMap((a) => a.introduces)).toEqual([]);
          expectAllSideLengths(proof);
          expect(Object.values(blocks).flat()).toHaveLength(proof.applications.length);
          expect(new Set(Object.values(blocks).flat())).toEqual(new Set(proof.applications.map((a) => a.id)));
          const root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
          if (reference.expected.quantity === 'area') {
            expect(root.kind).toBe('section-area-sq');
            if (root.kind === 'section-area-sq') expect(radEq(root.value, reference.expected.squared)).toBe(true);
          } else {
            expect(reference.expected.quantity).toBe('polygon-kind');
            expect(root.kind).toBe('section-kind');
            if (root.kind === 'section-kind') expect(root.value).toBe('equilateral-triangle');
          }
          expect(outcome.solution.steps.length).toBeLessThanOrEqual(STEP_CEILING);
          expect(outcome.solution.steps.flatMap((s) => s.lines).join(' ')).not.toMatch(/\\vec|\\times|\\begin\{vmatrix\}/);
          const serialized = JSON.parse(JSON.stringify(serializeProofDiagnostics(outcome.diagnostics, outcome.solution.steps, method)));
          expect(inspectProofDiagnostics(serialized, outcome.solution.steps, method).structuralIssues).toEqual([]);
          for (const step of outcome.solution.steps) {
            expect(step.cues.length).toBeGreaterThan(0);
            expect(step.note!.length).toBeLessThanOrEqual(340);
            expect(step.lines.length).toBeLessThanOrEqual(9);
            for (const line of step.lines) {
              expect(line).not.toMatch(/[А-Яа-яЁё]/);
              const holder = new Window().document.createElement('div');
              holder.innerHTML = renderToString(line, { output: 'mathml', throwOnError: true });
              expect(holder.querySelector('mfrac mfrac')).toBeNull();
              for (const side of line.split('=')) expect((side.match(/[+]/g) ?? []).length).toBeLessThanOrEqual(1);
            }
            if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
            if (locale === 'en' && c.id === 'school-box-triangular-section') {
              expect(step.title + step.note).not.toMatch(/equilateral/);
            }
            expect(step.lines.join(' ')).not.toMatch(/:\\left\(\d+\\right\)/);
          }
        }
        expect(SECTION_ACTIVATION_ENABLED).toBe(true);
        expect(sectionOutcome(c.kind, { ...base, method: 'synthetic' }, false)).toBeNull();
      }
    },
    120_000,
  );

  it.each([
    ['1/2', '3', '4', 'vertex'],
    ['1/2', '3', '4', 'center'],
    ['7/3', '5/2', '2', 'vertex'],
    ['7/3', '5/2', '2', 'center'],
    ['2', '2', '2', 'vertex'],
    ['5/2', '5/2', '5/2', 'center'],
    ['sqrt(2)', '3/2', 'sqrt(3)', 'vertex'],
    ['sqrt(2)', 'sqrt(2)', 'sqrt(2)', 'center'],
  ] as const)('keeps exact native-corner area at dimensions %s/%s/%s from %s', (a, b, c, origin) => {
    const scene = templateScene('box', { a, b, c, origin }),
      input = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['B', 'D', 'A1'] } }), method: 'traces' as const };
    const outcome = solve('section', input);
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected finite corner continuation');
    const proof = outcome.diagnostics.proof;
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    const x = parseExact(a),
      y = parseExact(b),
      z = parseExact(c),
      expected = radDiv(radAdd(radAdd(radSquare(radMul(x, y)), radSquare(radMul(x, z))), radSquare(radMul(y, z))), radFromInt(4))!;
    expect(root.kind).toBe('section-area-sq');
    if (root.kind === 'section-area-sq') expect(radEq(root.value, expected)).toBe(true);
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(STEP_CEILING);
  });

  it('retains both exact radical terms when equal checked squared edges combine into a product', () => {
    for (const locale of localesFor(localeTurn++))
      for (const kind of ['section', 'section-kind'] as const) {
        setAppLocale(locale);
        const scene = templateScene('box', { a: '1+sqrt(2)', b: '1+sqrt(2)', c: '1+sqrt(2)', origin: 'center' });
        const base = assembleSolveInput({ scene, taskKind: kind, slots: { plane: ['B', 'D', 'A1'] } });
        for (const method of ['traces', 'synthetic'] as const) {
          const input = { ...base, method },
            outcome = method === 'traces' ? solve(kind, input) : sectionOutcome(kind, input, true);
          if (!outcome?.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked additive-edge winner');
          expect(outcome.solution.steps.length).toBeLessThanOrEqual(STEP_CEILING);
          const prepared = prepareSection(input, kind, kind === 'section' ? SECTION_AREA_PLANNERS : SECTION_KIND_PLANNERS);
          if (prepared.status !== 'ready') throw Error(prepared.reason);
          const proof = outcome.diagnostics.proof,
            snapshot = prepared.plans.find((plan) => plan.snapshot.id === proof.snapshot)!.snapshot;
          const ordinary = checkedTraceTeaching(snapshot, proof, [
            'area.equilateral',
            'section.kind-goal',
            'metric.congruent-right-triangles',
          ]);
          expect(() => ordinary.literal(parseExact('3+2*sqrt(2)'))).toThrow('compact trace scalar');
          const reviewed = checkedTraceTeaching(
            snapshot,
            proof,
            ['area.equilateral', 'section.kind-goal', 'metric.congruent-right-triangles'],
            2,
          );
          expect(reviewed.literal(parseExact('3+2*sqrt(2)'))).toBe('3+2\\sqrt{2}');
          expect(() => reviewed.literal(parseExact('1+sqrt(2)+sqrt(3)'))).toThrow('compact trace scalar');
          const rows = outcome.solution.steps.flatMap((s) => s.lines);
          expect(rows.filter((line) => line.includes('2\\cdot \\left(3+2\\sqrt{2}\\right)=6+4\\sqrt{2}'))).toHaveLength(1);
          expect(outcome.diagnostics.proof.applications.filter((a) => a.rule === 'metric.pythagoras')).toHaveLength(1);
          expectAllSideLengths(proof);
          expect(outcome.diagnostics.proof.applications.filter((a) => a.rule === 'metric.congruent-right-triangles')).toHaveLength(2);
          if (kind === 'section') {
            const proof = outcome.diagnostics.proof,
              root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
            expect(root.kind).toBe('section-area-sq');
            if (root.kind === 'section-area-sq') expect(radEq(root.value, parseExact('(51+36*sqrt(2))/4'))).toBe(true);
            expect(rows.some((line) => line.startsWith('S=\\dfrac{1}{4}\\cdot \\left(6+4\\sqrt{2}\\right)'))).toBe(true);
          }
          for (const step of outcome.solution.steps) {
            expect(step.lines.length).toBeLessThanOrEqual(9);
            for (const line of step.lines) {
              expect(line).not.toMatch(/[А-Яа-яЁё]/);
              const holder = new Window().document.createElement('div');
              holder.innerHTML = renderToString(line, { output: 'mathml', throwOnError: true });
              expect(holder.querySelector('mfrac mfrac')).toBeNull();
            }
          }
        }
      }
  });

  it.each([
    ['1+sqrt(2)', '3', '4'],
    ['sqrt(2)+sqrt(3)', '2', '5'],
  ])('retains exact additive-edge measurement at %s/%s/%s and records an explicitly bounded school search', (a, b, c) => {
    const scene = templateScene('box', { a, b, c, origin: 'vertex' }),
      input = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['B', 'D', 'A1'] } }), method: 'traces' as const };
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const outcome = solve('section', input);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked additive-edge answer');
      const diagnostics = outcome.diagnostics,
        proof = diagnostics.proof,
        root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output],
        [first, second, third] = input.slots.plane.map((point) => point.position);
      expect(root.kind).toBe('section-area-sq');
      if (root.kind !== 'section-area-sq') throw Error('Missing section area');
      expect(radEq(root.value, radMulRat(vLenSq(vCross(vSub(second, first), vSub(third, first))), rat(1, 4)))).toBe(true);
      // A projection measures its base and inclination; only a three-side argument needs every section edge length.
      const sectionHeron = proof.applications.some(
        (app) =>
          app.binding.kind === 'area.heron' &&
          factKey({ kind: 'convex-polygon', cycle: app.binding.triangle }) === factKey({ kind: 'convex-polygon', cycle: root.cycle }),
      );
      if (sectionHeron) expectAllSideLengths(proof);
      else expect(proof.applications.some((app) => app.rule === 'section.area-projection')).toBe(true);
      expect(auditPublishedSolution(outcome.solution, diagnostics).gaps).toEqual([]);
      const ratio = proof.applications.find((app) => app.rule === 'angle.right-ratio');
      if (!ratio || !diagnostics.names || !diagnostics.snapshot) throw Error('Missing exact projection evidence');
      const owner = Object.entries(diagnostics.blocks).find(([, apps]) => apps.includes(ratio.id))![0],
        corrupted = {
          steps: outcome.solution.steps.map((step) =>
            step.id === owner
              ? { ...step, lines: step.lines.map((line) => (line.startsWith('\\cos^{2}\\theta=') ? '\\cos^{2}\\theta=0' : line)) }
              : step,
          ),
          names: diagnostics.names,
          diagnostics: diagnostics.blocks,
        };
      expect(outcome.solution.steps.find((step) => step.id === owner)!.lines.some((line) => line.startsWith('\\cos^{2}\\theta='))).toBe(
        true,
      );
      expect(() => assertDerivationEvidence({ proof, rendered: corrupted, snapshot: diagnostics.snapshot })).toThrow(
        /not stated|false|inconsistent/,
      );
      for (const step of outcome.solution.steps) {
        expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        if (locale === 'en') expect([step.title, step.note].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
    const prepared = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const bounded = solvePreparedSection(prepared, { limits: { proposals: 0 } });
    expect(bounded).toMatchObject({ status: 'not-found', reason: 'budget' });
  });

  it('retains authored native names and two separate scale wrappers around the full triangle proof', () => {
    const loaded = loadLibraryTask(LIBRARY.find((t) => t.id === 'cube-section-triangle')!);
    if (!loaded.ok) throw Error(loaded.error);
    const scene = structuredClone(loaded.loaded.scene);
    scene.points.find((p) => p.name === 'B')!.name = 'B9';
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: loaded.loaded.slots }),
      method: 'traces' as const,
      scale: SYMBOL_SCALE,
    };
    const outcome = solve('section', input);
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected native triangle trace proof');
    const diagnostics = outcome.diagnostics;
    expect(outcome.solution.steps.filter((s) => diagnostics.blocks[s.id])).toHaveLength(3);
    expect(outcome.solution.steps.filter((s) => s.id === 'scale-normalization')).toHaveLength(1);
    expect(outcome.solution.steps.filter((s) => s.id === 'scale-restore')).toHaveLength(1);
    expect(outcome.solution.answerTex).toContain('a^{2}');
    expect(outcome.solution.steps.flatMap((s) => s.cues).some((c) => c.kind === 'point' && c.label && plainName(c.label) === 'B9')).toBe(
      true,
    );
  });

  it('retains supported rectangle and non-equilateral native classifications through the trace boundary', () => {
    const box = libraryInput(LIBRARY.find((t) => t.id === 'school-box-triangular-section')!).input;
    expect(schoolTraceMeasurement('section-kind', { ...box, method: 'traces' })?.ok).toBe(true);
    const rectangle = libraryInput(LIBRARY.find((t) => t.id === 'supplement1-cube-abc1d1')!).input;
    expect(schoolTraceMeasurement('section', { ...rectangle, method: 'traces' })?.ok).toBe(true);
  });
});

describe('native trace classification answer compatibility', () => {
  it('retains the original public answer alongside the complete native proof', () => {
    const input = { ...libraryInput(LIBRARY.find((task) => task.id === 'supplement1-cube-kind-a1bc1')!).input, method: 'traces' as const };
    const outcome = solve('section-kind', input);
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected the native school proof');
    expect(outcome.solution.answerTex).toBe('A_{1}B=BC_{1}=C_{1}A_{1}');
    expect(outcome.solution.answerText).toBe('Сечение A₁BC₁ — равносторонний треугольник');
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(STEP_CEILING);
    const finalStep = outcome.solution.steps.at(-1)!;
    expect(outcome.diagnostics.blocks[finalStep.id]).toContain(outcome.diagnostics.proof.root.app);
    expect(outcome.search).toMatchObject({ status: 'searched', family: 'trace-section', strategy: 'native-section', outcome: 'proved' });
    if (outcome.search?.status !== 'searched') throw Error('Expected retained actual search evidence');
    expect(outcome.search.attempts.length).toBeGreaterThan(0);
    expect(outcome.search.stats.goals).toBeGreaterThan(0);
    const proof = outcome.diagnostics.proof;
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    expect(root).toMatchObject({ kind: 'section-kind', value: 'equilateral-triangle' });
    expectAllSideLengths(proof);
    const prepared = prepareSection(input, 'section-kind', SECTION_KIND_PLANNERS);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    expect(
      prepared.plans.some(
        (plan) => plan.snapshot.id === proof.snapshot && sectionTraceCertificate(plan.snapshot, plan.recipe, proof) !== null,
      ),
    ).toBe(true);
    const snapshot = prepared.plans.find((plan) => plan.snapshot.id === proof.snapshot)!.snapshot;
    expect(
      replay(
        snapshot,
        { root: proof.root, applications: proof.applications.map((app) => app.id) },
        Object.fromEntries(proof.applications.map((app) => [app.id, app])),
        SECTION_RULES,
        prepared.plans[0].limits,
        SECTION_AUTHORITY,
        { context: prepared.context, goalPolicy: sectionGoalPolicy(snapshot, prepared.context) },
      ),
    ).toMatchObject({ ok: true });
  });

  it.each([false, true])('follows every authored triangular cycle with renamed source points = %s', (renamed) => {
    const names = renamed ? { A1: 'Q7', B: 'R2', C1: 'T9' } : { A1: 'A1', B: 'B', C1: 'C1' };
    const scene = templateScene('cube', { a: '5/2', origin: 'center' });
    for (const point of scene.points) if (point.name in names) point.name = names[point.name as keyof typeof names];
    for (const refs of [
      ['A1', 'B', 'C1'],
      ['B', 'C1', 'A1'],
      ['C1', 'A1', 'B'],
      ['A1', 'C1', 'B'],
      ['C1', 'B', 'A1'],
      ['B', 'A1', 'C1'],
    ]) {
      const cycle = refs.map((ref) => names[ref as keyof typeof names]);
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const base = assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: [...refs].reverse() } });
        // The statement's complete polygon name takes precedence over the plane slot's order.
        const input = {
          ...base,
          method: 'traces' as const,
          planeNames: [refs.map((ref) => base.allPoints!.find((point) => point.id === ref)!)],
        };
        const outcome = solve('section-kind', { ...input, faces: [...input.faces!].reverse() });
        if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected the renamed native school proof');
        const tex = cycle.map(escapeName);
        expect(outcome.solution.answerTex).toBe(`${tex[0]}${tex[1]}=${tex[1]}${tex[2]}=${tex[2]}${tex[0]}`);
        const region = cycle.map(displayName).join('');
        expect(outcome.solution.answerText).toBe(
          locale === 'ru' ? `Сечение ${region} — равносторонний треугольник` : `Section ${region} is equilateral triangle`,
        );
        expect(outcome.solution.steps.length).toBeLessThanOrEqual(STEP_CEILING);
        const prepared = prepareSection(input, 'section-kind', SECTION_KIND_PLANNERS);
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        const proof = outcome.diagnostics.proof;
        const snapshot = prepared.plans.find((plan) => plan.snapshot.id === proof.snapshot)!.snapshot;
        expect(snapshot.admission!.question!.plane.refs).toEqual([...refs].reverse());
        expect(snapshot.planes[prepared.question.plane]).toEqual({ triple: [...refs].reverse(), displayOrder: refs });
        expect(
          replay(
            snapshot,
            { root: proof.root, applications: proof.applications.map((app) => app.id) },
            Object.fromEntries(proof.applications.map((app) => [app.id, app])),
            SECTION_RULES,
            prepared.plans[0].limits,
            SECTION_AUTHORITY,
            { context: prepared.context, goalPolicy: sectionGoalPolicy(snapshot, prepared.context) },
          ),
        ).toMatchObject({ ok: true });
        const rows = outcome.solution.steps.flatMap((step) => step.lines);
        // The section is named by its corners in the order of the authored cycle.
        expect(
          rows.some((row) => row.includes(tex.join(''))),
          tex.join(''),
        ).toBe(true);
        expect(rows).toContain(outcome.solution.answerTex);
        expect(rows.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        expect(outcome.solution.steps.at(-1)!.title).toBe(locale === 'ru' ? 'Равносторонний треугольник' : 'Equilateral triangle');
        const construction = traceConstruction(input);
        if (!construction.ok) throw Error(construction.error);
        expect({ answerTex: outcome.solution.answerTex, answerText: outcome.solution.answerText }).toEqual(
          sectionKindAnswer(classifyPolygon(construction.polygon), construction.labels),
        );
        expect(outcome.solution.answerTex).not.toMatch(/\\text\{|[А-Яа-яЁё]/);
        expect(outcome.solution.steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/\\vec|\\times|\\begin\{vmatrix\}/);
      }
    }
  });
});
