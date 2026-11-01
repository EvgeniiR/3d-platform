import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { escapeName } from '../../math/format';
/** Independent source references frozen before implementation; human teaching review remains pending. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appendFileSync } from 'node:fs';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { plainName } from '../../math/format';
import { stepDefinedLabels } from '../solutionLabels';
import type { ProofSnapshot } from '../claim/types';
import { parseExact as q } from '../../math/parse';
import { radEq } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { inspectProofDiagnostics, serializeProofDiagnostics } from './proofDiagnostics';
import { FIGURE_AUTHORITY, validateFigureSource } from '../rules/figureSources';
import { freezeSnapshot } from '../claim/identity';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { preparePointPlane } from '../pointPlane/prepare';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { SECTION_AREA_PLANNERS, SECTION_KIND_PLANNERS, SECTION_RULES } from '../sections/registry';
import { SECTION_ACTIVATION_ENABLED, sectionOutcome } from '../sections/publicAdapter';
import { solveSection } from '../sections/solve';
import { sectionKindLabel } from '../templates/sectionShapes';
import { skewMethodPolicy } from '../skew/methodPolicy';
import { prepareSkew } from '../skew/prepare';
import { SKEW_RULES } from '../skew/registry';
import { solveSkew } from '../skew/solve';
import { solve } from '../solvers';
import { NOTE_BUDGET, type SemanticProofDiagnostics, type Solution } from '../types';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

// Exercise the real public adapter with its activation gate opened only in this test module.
// Search, its candidate archive and winner are never mocked or replaced.
const gate = vi.hoisted(() => ({ production: true, enabled: false }));
vi.mock('../skew/registry', async (original) => {
  const actual = await original<typeof import('../skew/registry')>();
  gate.production = actual.SKEW_ACTIVATION_ENABLED;
  return {
    ...actual,
    get SKEW_ACTIVATION_ENABLED() {
      return gate.enabled;
    },
  };
});
afterEach(() => {
  gate.enabled = false;
  setAppLocale('ru');
});

function presentation(
  solution: Solution,
  diagnostics: SemanticProofDiagnostics,
  ceiling: number,
  english: boolean,
  snapshot: ProofSnapshot,
) {
  expect(solution.method).toBe('synthetic');
  const known = new Set(
    Object.values(snapshot.points).flatMap((point) => (point.origin === 'given' && point.name ? [plainName(point.name)] : [])),
  );
  expect(solution.steps.length).toBeLessThanOrEqual(ceiling);
  expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
  const assessment = inspectProofDiagnostics(
    serializeProofDiagnostics(diagnostics, solution.steps, 'synthetic'),
    solution.steps,
    'synthetic',
  );
  expect(assessment).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
  for (const step of solution.steps) {
    stepDefinedLabels(step).forEach((name) => known.add(plainName(name)));
    for (const cue of step.cues)
      if (cue.kind === 'point' && cue.label) expect(known.has(plainName(cue.label)), `Define ${cue.label} before drawing it`).toBe(true);
    expect(step.note?.trim()).toBeTruthy();
    expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(step.cues.length).toBeGreaterThan(0);
    expect(step.lines.length).toBeGreaterThan(0);
    expect(step.lines.reduce((rows, line) => rows + 1 + (line.match(/\\\\/gu)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
    for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    if (english) expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
  }
  const receipt = process.env.SOLVER_HELDOUT_RECEIPT;
  if (receipt)
    appendFileSync(
      receipt,
      JSON.stringify({
        locale: english ? 'en' : 'ru',
        root: diagnostics.proof.root.fact,
        answer: solution.answerTex,
        text: solution.answerText,
        steps: solution.steps.map((step) => ({
          title: step.title,
          note: step.note,
          lines: step.lines,
          defines: stepDefinedLabels(step),
          cues: step.cues.length,
        })),
        ceiling,
      }) + '\n',
    );
}

// Reference: R²=a²/2, r²=a²/4. Original apothem/lateral edge recovers h².
// In right triangle SOM, the altitude OH to SM satisfies OH²=h²r²/(h²+r²).
// BC perpendicular SO and OM proves the normal section, hence OH normal to (SBC).
// Six complete teaching paragraphs including O,M,H, original-given derivation and reasons;
// engineering ceiling9 allows source and construction separation. It is fixed before output.
describe('held-out inverse pyramid source to public proof', () => {
  for (const mode of ['apothem', 'lateral-edge'] as const)
    for (const [scale, expected] of [
      ['1', '28224/625'],
      ['1/3', '3136/625'],
      ['sqrt(2)', '56448/625'],
    ] as const)
      it(`${mode}, scale ${scale}: admits only original dimensions`, () => {
        for (const locale of localesFor(localeTurn++)) {
          setAppLocale(locale);
          const scene = templateScene('pyramid', {
            n: '4',
            a: `14*(${scale})`,
            heightMode: mode,
            [mode === 'apothem' ? 'apothem' : 'lateralEdge']: `${mode === 'apothem' ? '25' : 'sqrt(674)'}*(${scale})`,
            h: '999',
          });
          scene.points.push({ id: 'O', name: 'Q', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
          scene.points.forEach((point, i) => {
            if (point.id !== 'O') point.name = `V${i + 1}`;
          });
          scene.points.reverse();
          const input = {
            ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['O'], plane: ['C', 'B', 'S'] } }),
            method: 'synthetic' as const,
          };
          input.faces = [...input.faces!].reverse();
          const result = solve('distance-point-plane', input);
          expect(result.ok, !result.ok ? result.error : '').toBe(true);
          if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected searched public typed proof');
          const proof = result.diagnostics.proof;
          const prepared = preparePointPlane(input);
          if (prepared.status !== 'ready') throw Error('Fresh original-source admission required');
          const snapshot = result.diagnostics.snapshot;
          if (!snapshot) throw Error('The public proof must retain its source domain');
          expect(
            createExtensibleInferenceWorkspace(prepared.source, proof.context, POINT_PLANE_RULES, FIGURE_AUTHORITY).extend(snapshot),
          ).toEqual({ ok: true });
          expect(snapshot.figure).not.toHaveProperty('height');
          expect(snapshot.figure).toMatchObject({
            kind: 'regular-pyramid',
            mode: mode === 'apothem' ? 'side-apothem' : 'side-lateral-edge',
          });
          const { id: _originalIdentity, ...sourceData } = snapshot;
          if (snapshot.figure?.kind !== 'regular-pyramid') throw Error('Expected regular pyramid authority');
          const forged = freezeSnapshot({
            ...sourceData,
            figure: {
              kind: 'regular-pyramid',
              base: snapshot.figure.base,
              basePlane: snapshot.figure.basePlane,
              apex: snapshot.figure.apex,
              side: snapshot.figure.side,
              mode: 'side-height',
              height: q(`24*(${scale})`),
            },
          });
          expect(validateFigureSource(forged)).toBeNull();
          const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
          const candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
          const checked = replay(snapshot, candidate, store, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
            context: proof.context,
            goalPolicy: pointPlaneMethodPolicy(snapshot, prepared.question, 'geometry'),
          });
          expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
          const root = store[proof.root.app].outputs[proof.root.output];
          if (root.kind !== 'distance-sq') throw Error('Expected squared distance');
          expect(radEq(root.value, q(expected))).toBe(true);
          expect(proof.applications.some((app) => app.rule === 'pyramid.stated-height')).toBe(false);
          const independent = Object.values(snapshot.sources).filter((source) => source.claim.kind === 'length-sq');
          expect(
            independent.every(
              (source) => source.claim.kind !== 'length-sq' || !source.claim.segment.includes('O') || !source.claim.segment.includes('S'),
            ),
          ).toBe(true);
          presentation(result.solution, result.diagnostics, 9, locale === 'en', snapshot);
        }
      });
});

// BDK, K on CC1, CK=tc. Boundary follows its three face traces. Three right triangles
// give BD²=a²+b², BK²=b²+(tc)², DK²=a²+(tc)², then Heron gives
// S²=[a²b²+(tc)²(a²+b²)]/4. Seven full paragraphs; absolute engineering area ceiling9.
const areaReferences = [
  { a: '5', b: '7', c: '11', t: '3/11', expected: '1891/4' },
  { a: '7', b: '7', c: '11', t: '3/11', expected: '3283/4' },
  { a: '7', b: '7', c: '21', t: '1/3', expected: '7203/4' },
] as const;
function sectionInput(a: string, b: string, c: string, t: string, kind: 'section' | 'section-kind', reverse: boolean) {
  const scene = templateScene('box', { a, b, c });
  scene.points.push({
    id: 'K',
    name: 'R',
    role: 'aux',
    def: reverse ? { kind: 'on-line', a: 'C1', b: 'C', t: `1-(${t})` } : { kind: 'on-line', a: 'C', b: 'C1', t },
  });
  scene.points.forEach((point, i) => {
    if (point.id !== 'K') point.name = `W${i + 1}`;
  });
  scene.points.reverse();
  const input = {
    ...assembleSolveInput({ scene, taskKind: kind, slots: { target: ['figure'], plane: reverse ? ['K', 'D', 'B'] : ['B', 'D', 'K'] } }),
    method: 'synthetic' as const,
  };
  input.faces = [...input.faces!].reverse();
  return input;
}
function checkSection(
  input: ReturnType<typeof sectionInput>,
  kind: 'section' | 'section-kind',
  expected: string,
  ceiling: number,
  english: boolean,
) {
  const outcome = solveSection(input, kind, { planners: kind === 'section' ? SECTION_AREA_PLANNERS : SECTION_KIND_PLANNERS });
  expect(outcome.status, 'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : outcome.status).toBe('proved');
  if (outcome.status !== 'proved') throw Error('Expected original-source search');
  expect(outcome.kind).toBe(kind);
  for (const app of outcome.proof.applications) {
    if (app.binding.kind !== 'parallel.perpendicular-transfer') continue;
    const { first, second } = app.binding;
    if (!first.some((point) => second.includes(point))) continue;
    const names = outcome.rendered.names,
      line = (points: readonly string[]) => points.map((id) => escapeName(names[id])).join(''),
      owner = outcome.solution.steps.find((step) => outcome.rendered.diagnostics[step.id].includes(app.id))!;
    expect(owner.lines).not.toContain(`${line(first)}\\parallel ${line(second)}`);
    const other = second.find((point) => !first.includes(point));
    // A conclusion is printed once: the point on the line is shown, with its note, by the first card that needs it
    // (this one or an earlier one) and not repeated by a later card. The compact theorem card of the congruent-fan proof
    // names the transfer in its note instead of a row.
    if (kind === 'section' && other) {
      const row = `${escapeName(names[other])}\\in ${line(first)}`,
        upTo = outcome.solution.steps.slice(0, outcome.solution.steps.indexOf(owner) + 1),
        shown = upTo.find((step) => step.lines.includes(row));
      if (shown) expect(shown.note).toContain(english ? 'points lie on one line' : 'точки лежат на одной прямой');
      else
        // or the point appears on a line of its own card (the transfer is then stated by that card's construction).
        expect(
          upTo.some(
            (step) =>
              step.note?.includes(
                english ? 'line containment and parallel translation preserve' : 'принадлежность прямых и параллельный перенос сохраняют',
              ) || step.lines.some((text) => text.includes(escapeName(names[other]))),
          ),
          row,
        ).toBe(true);
    }
  }
  if (outcome.kind === 'section') expect(radEq(outcome.squaredArea, q(expected))).toBe(true);
  else expect(outcome.sectionKind).toBe(expected);
  const checked = replay(outcome.snapshot, outcome.candidate, outcome.store, SECTION_RULES, undefined, SECTION_AUTHORITY, {
    context: outcome.proof.context,
    goalPolicy: sectionGoalPolicy(outcome.snapshot, outcome.proof.context),
  });
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  presentation(
    outcome.solution,
    { kind: 'semantic-proof', proof: outcome.proof, blocks: outcome.rendered.diagnostics },
    ceiling,
    english,
    outcome.snapshot,
  );
  const adapter = sectionOutcome(kind, input, true);
  expect(adapter?.ok).toBe(true);
  // The public answer prints the approximation of an area after the exact value, and names a classification the way every method does.
  if (adapter?.ok && outcome.kind === 'section')
    expect(adapter.solution.answerTex.split(' \\approx ')[0]).toBe(outcome.solution.answerTex.split(' \\approx ')[0]);
  if (adapter?.ok && outcome.kind === 'section-kind') expect(adapter.solution.answerText).toContain(sectionKindLabel(outcome.sectionKind));
  expect(SECTION_ACTIVATION_ENABLED).toBe(true);
}
describe('held-out cuboid section source proofs', () => {
  it.each(areaReferences)('derives area from $a,$b,$c and authored share $t', (reference) => {
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      checkSection(
        sectionInput(reference.a, reference.b, reference.c, reference.t, 'section', locale === 'en'),
        'section',
        reference.expected,
        9,
        locale === 'en',
      );
    }
  });
  it.each([
    ['699/100', 'isosceles-triangle'],
    ['7', 'equilateral-triangle'],
    ['701/100', 'isosceles-triangle'],
  ] as const)('keeps the strongest label across exact side transition $0', (b, expected) => {
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      checkSection(sectionInput('7', b, '21', '1/3', 'section-kind', locale === 'en'), 'section-kind', expected, 8, locale === 'en');
    }
  });
});

// ZH in the base is perpendicular to chord XY by construction and ZZ1 by right-prism
// orthogonality: it is the common perpendicular. The planar regular-base arguments give
// d²=3a²/4 (triangle), 3a² (hexagon side), a² (hexagon short diagonal).
// Five complete teaching paragraphs plus explicit constructions: absolute ceiling7.
const skewReferences = [
  { n: '3', a: '14/3', first: ['A', 'B'], second: ['C', 'C1'], expected: '49/3', ceiling: 7 },
  // BC joins the two lines and is perpendicular to each: no constructed altitude is needed.
  // Complete square/right-prism/common-perpendicular write-up has an independent three-step ceiling.
  { n: '4', a: '13/6', first: ['A', 'B'], second: ['C', 'C1'], expected: '169/36', ceiling: 3 },
  { n: '6', a: '7/2', first: ['A', 'B'], second: ['D', 'D1'], expected: '147/4', ceiling: 7 },
  { n: '6', a: '7/2', first: ['A', 'C'], second: ['D', 'D1'], expected: '49/4', ceiling: 7 },
] as const;
describe('held-out native prism skew source proofs', () => {
  it.each(skewReferences)('derives n=$n chord $first independently of height', (reference) => {
    for (const [index, h] of ['1/7', '17/5', '23'].entries()) {
      const locale = index === 1 ? 'en' : 'ru';
      setAppLocale(locale);
      const scene = templateScene('prism', { n: reference.n, a: reference.a, h });
      scene.points.forEach((point, i) => {
        point.name = `T${i + 1}`;
      });
      scene.points.reverse();
      const chord = index === 2 ? reference.first.map((id) => `${id}1`) : [...reference.first];
      const input = {
        ...assembleSolveInput({
          scene,
          taskKind: 'distance-skew-lines',
          slots: { l1: [...reference.second].reverse(), l2: chord.reverse() },
        }),
        method: 'synthetic' as const,
      };
      input.faces = [...input.faces!].reverse();
      const prepared = prepareSkew(input);
      const outcome = solveSkew(input, { rules: SKEW_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : outcome.status).toBe('proved');
      if (prepared.status !== 'ready' || outcome.status !== 'proved') throw Error('Expected original-source search');
      expect(radEq(outcome.squared, q(reference.expected))).toBe(true);
      const checked = replay(outcome.snapshot, outcome.candidate, outcome.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
        context: outcome.proof.context,
        goalPolicy: skewMethodPolicy(outcome.snapshot, prepared.originalSkewQuestion, 'geometry'),
      });
      expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
      expect(outcome.proof.applications.some((app) => app.rule === 'distance.lines-volume')).toBe(false);
      presentation(
        outcome.solution,
        { kind: 'semantic-proof', proof: outcome.proof, blocks: outcome.rendered.diagnostics },
        reference.ceiling,
        locale === 'en',
        outcome.snapshot,
      );
      gate.enabled = true;
      const dispatched = (() => {
        try {
          return solve('distance-skew-lines', input);
        } finally {
          gate.enabled = false;
        }
      })();
      expect(dispatched.ok).toBe(true);
      if (dispatched.ok) {
        expect(dispatched.diagnostics?.kind).toBe('semantic-proof');
        expect(dispatched.solution.answerTex).toBe(outcome.solution.answerTex);
        expect(dispatched.solution.steps.length).toBeLessThanOrEqual(reference.ceiling);
      }
      expect(gate.production).toBe(true);
    }
  });
});
