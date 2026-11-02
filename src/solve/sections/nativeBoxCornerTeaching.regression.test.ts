/** Original native-corner references through actual searches, replay, adapters and complete presentation. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { displayName, escapeName, plainName } from '../../math/format';
import { radAdd, radEq, radFromInt, radMul, radSquare, radDiv, radSign, RAD_ONE } from '../../math/rad';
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
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { physicalRows, STEP_ROW_LIMIT } from '../claim/stepRows';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareOrdinarySection as prepareSection } from './ordinary';
import { sectionOutcome, SECTION_ACTIVATION_ENABLED } from './publicAdapter';
import { SECTION_RULES } from './registry';
import { factKey } from '../claim/identity';
import type { ReplayedProof } from '../claim/types';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { radMulRat } from '../../math/rad';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

/**
 * Every side of the triangle is established by the proof: an area needs each side measured, and a kind needs each side either
 * measured or equated with another side of the cycle (the equal face diagonals of congruent right triangles).
 */
function expectAllSideLengths(proof: ReplayedProof) {
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  if (root.kind !== 'section-kind' && root.kind !== 'section-area-sq') throw Error('Missing native triangle root');
  const outputs = proof.applications.flatMap((app) => app.outputs);
  const lengths = outputs.filter((claim) => claim.kind === 'length-sq');
  const equalities = root.kind === 'section-kind' ? outputs.filter((claim) => claim.kind === 'equal-length') : [];
  for (const [i, a] of root.cycle.entries()) {
    const b = root.cycle[(i + 1) % root.cycle.length];
    const side = factKey({ kind: 'length-sq', segment: [a, b], value: RAD_ONE });
    const named = (segment: readonly string[]) =>
      factKey({ kind: 'length-sq', segment: [segment[0], segment[1]], value: RAD_ONE }) === side;
    expect(
      lengths.some(
        (claim) => radSign(claim.value) > 0 && factKey(claim) === factKey({ kind: 'length-sq', segment: [a, b], value: claim.value }),
      ) || equalities.some((claim) => claim.kind === 'equal-length' && (named(claim.first) || named(claim.second))),
    ).toBe(true);
  }
}

/** A generous bound on the printed steps of a native corner argument: it catches a runaway, not a re-split of the steps. */
const STEP_CEILING = 12;
/**
 * The board's bound is STEP_ROW_LIMIT. Heron over squares with an additive radical (1+√2) prints its six-term sum as five
 * partial sums of two rows each, and one application is not split between steps, so this step reaches 11 rows.
 */
const ADDITIVE_HERON_ROWS = STEP_ROW_LIMIT + 2;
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
            prepared = prepareSection(input, c.kind);
          if (prepared.status !== 'ready') throw Error(prepared.reason);
          const outcome = method === 'traces' ? solve(c.kind, input) : sectionOutcome(c.kind, input, true);
          if (!outcome?.ok || outcome.diagnostics?.kind !== 'semantic-proof')
            throw Error(outcome?.ok ? 'Expected complete semantic proof' : outcome?.error);
          const { proof, blocks } = outcome.diagnostics;
          expect(proof.context.method).toBe(method);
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
              if (locale === 'en') expect(line).not.toMatch(/[А-Яа-яЁё]/);
              const holder = new Window().document.createElement('div');
              holder.innerHTML = renderToString(line, { output: 'mathml', throwOnError: true });
              expect(holder.querySelector('mfrac mfrac')).toBeNull();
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

  it.each([
    ['1+sqrt(2)', '3', '4'],
    ['sqrt(2)+sqrt(3)', '2', '5'],
  ])('retains exact additive-edge measurement at %s/%s/%s', (a, b, c) => {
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
      // Only a three-side argument needs every section edge length.
      const sectionHeron = proof.applications.some(
        (app) =>
          app.binding.kind === 'area.heron' &&
          factKey({ kind: 'convex-polygon', cycle: app.binding.triangle }) === factKey({ kind: 'convex-polygon', cycle: root.cycle }),
      );
      if (sectionHeron) expectAllSideLengths(proof);
      expect(auditPublishedSolution(outcome.solution, diagnostics).gaps).toEqual([]);
      for (const step of outcome.solution.steps) {
        expect(physicalRows(step.lines)).toBeLessThanOrEqual(ADDITIVE_HERON_ROWS);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        if (locale === 'en') expect([step.title, step.note].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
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
    expect(outcome.solution.steps.filter((s) => diagnostics.blocks[s.id]).length).toBeGreaterThan(0);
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
    const proof = outcome.diagnostics.proof;
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    expect(root).toMatchObject({ kind: 'section-kind', value: 'equilateral-triangle' });
    expectAllSideLengths(proof);
    const snapshot = outcome.diagnostics.snapshot;
    if (!snapshot) throw Error('Expected the proof snapshot');
    expect(
      replay(
        snapshot,
        { root: proof.root, applications: proof.applications.map((app) => app.id) },
        Object.fromEntries(proof.applications.map((app) => [app.id, app])),
        SECTION_RULES,
        undefined,
        SECTION_AUTHORITY,
        { context: proof.context, goalPolicy: sectionGoalPolicy(snapshot, proof.context) },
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
        const proof = outcome.diagnostics.proof;
        const snapshot = outcome.diagnostics.snapshot;
        if (!snapshot) throw Error('Expected the proof snapshot');
        expect(snapshot.admission!.question!.plane.refs).toEqual([...refs].reverse());
        expect(
          replay(
            snapshot,
            { root: proof.root, applications: proof.applications.map((app) => app.id) },
            Object.fromEntries(proof.applications.map((app) => [app.id, app])),
            SECTION_RULES,
            undefined,
            SECTION_AUTHORITY,
            { context: proof.context, goalPolicy: sectionGoalPolicy(snapshot, proof.context) },
          ),
        ).toMatchObject({ ok: true });
        const rows = outcome.solution.steps.flatMap((step) => step.lines);
        // The section is named by its corners in the order of the authored cycle.
        expect(
          rows.some((row) => row.includes(tex.join(''))),
          tex.join(''),
        ).toBe(true);
        if (locale === 'en') expect(rows.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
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
