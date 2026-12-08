import { angleRightRatio, angleLines } from '../rules/angleMetric';
import { angleLinePlaneNormal } from '../rules/angleProjection';
import { parseExact } from '../../math/parse';
import { v3, vCentroid, vEq } from '../../math/vec3';
import { holds } from './truth';
import { application, candidate, ref } from './core.testSupport';
import { freezeSnapshot } from './identity';
import type { Application, Claim, PointRecord, RuleBinding, RuleSpec } from './types';
import { NOTE_BUDGET } from '../types';
import { mathematicalNoteParts, renderSemanticProof, auditSemanticPublication, addPresentationPrecedence } from './semanticPublication';
import type { SemanticExplanationFragment } from './semanticExplanationRender';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { templateScene } from '../../test/scenes';
import { escapeName } from '../../math/format';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { repeatedCooutputAngle } from '../argumentSelection/repeatedCooutputAngle.testSupport';
import { captureArgument, reconstructArgument } from '../argumentSelection/reconstruct';
import { createArgumentOperation } from '../argumentSelection/operation';
import { solve } from '../solvers';
import { stableKey } from './identity';
import { auditPublishedSolution } from './presentationFinalize';
import { checkPrintedProof, inspectPrintedProof } from './presentationFinalize';
import { proofSemanticSignature } from './proofQuality';
import { finalizeCompetition } from './competitionPolicy';
import { presentationGaps } from './presentationFinalize';
import { buildRenderPlan } from './render';
import { replay, searchLimits } from './replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from '../angles/registry';
import type { CompetitionPlan, CompetitionRequest } from './competition';
import type { AngleValue, SearchStats } from './types';

afterEach(() => setAppLocale('ru'));

describe('ordinary semantic publication and retained independent rechecking', () => {
  it.each(['ru', 'en'] as const)(
    'keeps grouped dihedral visits in the checked plan order in %s',
    (locale) => {
      setAppLocale(locale);
      for (const id of ['tetrahedron-dihedral', 'cube-dihedral-abc1', 'school-pyramid4-base-dihedral']) {
        const task = findLibraryTask(id)!;
        const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
        if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(`Missing checked dihedral proof: ${id}`);
        const evidence = result.diagnostics;
        expect(auditPublishedSolution(result.solution, evidence).gaps).toEqual([]);
        for (const node of evidence.semanticExplanation!.nodes) expect(evidence.blocks[node.id]).toEqual(node.owners);
      }
    },
    30_000,
  );

  it('retains the required checked triangle without family formula templates', () => {
    const task = findLibraryTask('school-pyramid4-base-dihedral')!;
    const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked pyramid proof');
    const { snapshot, proof } = result.diagnostics;
    const { rendered } = renderSemanticProof(snapshot!, proof, buildRenderPlan(snapshot!, proof, ANGLE_RULES));
    expect(auditSemanticPublication(snapshot!, proof, rendered, rendered.steps)?.gaps).toEqual([]);
    const centre = rendered.steps.find((step) => step.lines.some((line) => line.includes('AC\\cap BD=')))!;
    const radii = rendered.steps.find((step) => step.lines.includes('HO\\perp AB'))!;
    for (const [step, labels] of [
      [centre, ['AC', 'BD']],
      [radii, ['OA', 'OB']],
    ] as const) {
      expect(step.cues.filter((cue) => cue.kind === 'segment').map((cue) => cue.label)).toEqual(expect.arrayContaining([...labels]));
    }
    const metric = proof.applications.find(
      (app) => app.binding.kind === 'angle.right-ratio' || app.binding.kind === 'angle.right-tangent',
    )!;
    if (metric.binding.kind !== 'angle.right-ratio' && metric.binding.kind !== 'angle.right-tangent') throw Error('Missing triangle');
    const vertices = [metric.binding.at, metric.binding.a, metric.binding.b].map((id) => proof.points[id]);
    expect(
      rendered.steps
        .at(-1)!
        .cues.some((cue) => cue.kind === 'polygon' && vertices.every((point) => cue.points.some((at) => vEq(at, point)))),
    ).toBe(true);
  });

  it('keeps mandatory introductions and reductions at every note-budget boundary', () => {
    const fragment = (introductions: string[], reductions: string[]): SemanticExplanationFragment => ({
      introductions,
      reductions,
      lines: [],
      notes: [],
      uses: [],
      aliases: [],
      justifications: [],
      introducedClaims: [],
      introducedPoints: [],
      introducedDefinitions: [],
      obligations: [],
    });
    for (let length = 1; length <= NOTE_BUDGET + 20; length++) {
      const intro = 'I'.repeat(Math.floor(length / 2));
      const reduction = 'R'.repeat(length - intro.length);
      const input = fragment(intro ? [intro] : [], [reduction]);
      const expected = [...input.introductions, ...input.reductions!];
      const parts = mathematicalNoteParts(input);
      if (expected.join(' ').length > NOTE_BUDGET) expect(parts).toBeNull();
      else expect(parts).toEqual(expected);
    }
  });

  it('requires refinement instead of dropping the theorem explanation to fit mandatory wording', () => {
    const introductions = ['I'.repeat(170)],
      reductions = ['R'.repeat(140)];
    const fragment: SemanticExplanationFragment = {
      introductions,
      reductions,
      lines: [],
      notes: [],
      uses: [],
      aliases: [],
      introducedClaims: [],
      introducedPoints: [],
      introducedDefinitions: [],
      obligations: [],
      justifications: [
        {
          owner: 'theorem',
          premises: [],
          conclusions: [],
          text: '',
          basis: 'by the perpendicular-plane theorem',
          goals: ['the altitude'],
          facts: [],
          quantities: ['the altitude'],
          bookkeeping: false,
        },
      ],
    };
    expect(mathematicalNoteParts(fragment)).toBeNull();
  });

  it('states a sentence once across the construction and theorem explanation', () => {
    const introduction = 'Let H be the foot of the perpendicular.';
    const explanation = 'The projected segments are perpendicular.';
    const fragment: SemanticExplanationFragment = {
      introductions: [introduction],
      reductions: [explanation],
      lines: [],
      notes: [explanation],
      uses: [],
      aliases: [],
      justifications: [],
      introducedClaims: [],
      introducedPoints: [],
      introducedDefinitions: [],
      obligations: [],
    };
    expect(mathematicalNoteParts(fragment)).toEqual([introduction, explanation]);
  });

  it.each(['ru', 'en'] as const)(
    'names the constructed foot and the median-altitude length in %s',
    (locale) => {
      setAppLocale(locale);
      const task = findLibraryTask('school-prism3-point-face-diagonal')!;
      const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked distance proof');
      const { proof } = result.diagnostics;
      expect(proof.applications.some(({ binding }) => binding.kind === 'area.isosceles')).toBe(true);
      const foot = result.solution.steps.find(({ defines }) => defines === 'H');
      expect(foot?.title).toBe(
        locale === 'ru'
          ? 'точка H — основание перпендикуляра из точки A на прямую BC₁'
          : 'point H is the foot of the perpendicular from the point A to the line BC₁',
      );
      const areaStep = result.solution.steps.find(({ lines }) => lines.some((line) => line.startsWith('h^2=')));
      expect(areaStep?.note).toContain(
        locale === 'ru' ? 'медиана к основанию AB — высота длины h' : 'median to base AB is an altitude of length h',
      );
      expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
    },
    30_000,
  );

  it.each([
    ['pyramid-lateral-edge-angle', 'SO\\perp AO', 'AO=\\tfrac23 AM'],
    ['school-prism3-quarter-edge', 'CM\\perp AC', 'CM=\\dfrac{CC_{1}}{4}'],
  ])(
    'establishes the right triangle before independent leg arithmetic for %s',
    (id, perpendicular, length) => {
      const task = findLibraryTask(id)!;
      const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked line–plane angle proof');
      const lines = result.solution.steps.flatMap((step) => step.lines);
      const rightAngle = lines.indexOf(perpendicular);
      expect(rightAngle).toBeGreaterThanOrEqual(0);
      expect(lines.findIndex((line) => line.startsWith(length))).toBeGreaterThan(rightAngle);
      expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
    },
    30_000,
  );

  it.each(['ru', 'en'] as const)(
    'keeps a checked sixty-degree predecessor auxiliary in the thirty-degree complement step in %s',
    (locale) => {
      setAppLocale(locale);
      const point = (name: string, x: string, y: string, z: string): PointRecord => ({
        origin: 'given',
        name,
        definition: { kind: 'fixed', position: v3(parseExact(x), parseExact(y), parseExact(z)) },
      });
      const facts: Claim[] = [
        { kind: 'line-perp-plane', line: ['B', 'P'], plane: 'base' },
        { kind: 'orthogonal-directions', first: ['B', 'A'], second: ['B', 'P'] },
        { kind: 'length-sq', segment: ['B', 'P'], value: parseExact('1') },
        { kind: 'length-sq', segment: ['A', 'P'], value: parseExact('4') },
      ];
      const snapshot = freezeSnapshot({
        points: {
          A: point('A', '0', '0', '0'),
          B: point('B', 'sqrt(3)', '0', '0'),
          C: point('C', '0', '1', '0'),
          P: point('P', 'sqrt(3)', '0', '1'),
        },
        planes: { base: { triple: ['A', 'B', 'C'] } },
        reservedNames: [],
        sources: Object.fromEntries(
          facts.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: `fixture.${at}` } }]),
        ),
      });
      const source: RuleSpec = {
        id: 'source.admit',
        revision: 1,
        family: 'definition',
        chapter: 'foundations',
        cost: 0,
        print: 'inline',
        *propose() {},
        check(actual, binding, inputs) {
          const claim = binding.kind === 'source.admit' ? actual.sources[binding.source]?.claim : undefined;
          return actual.id === snapshot.id && !inputs.length && claim && holds(actual, claim) ? { outputs: [claim], introduces: [] } : null;
        },
      };
      const registry = [source, angleRightRatio, angleLines, angleLinePlaneNormal];
      const apps: Application[] = facts.map((claim, at) =>
        application(snapshot, { kind: 'source.admit', source: String(at) }, [], [claim]),
      );
      const add = (binding: RuleBinding, premises: ReturnType<typeof ref>[]) => {
        const checked = registry
          .find((rule) => rule.id === binding.kind)!
          .check(
            snapshot,
            binding,
            premises.map((entry) => apps.find((app) => app.id === entry.app)!.outputs[entry.output]),
          );
        if (!checked) throw Error(`Original checker refused ${binding.kind}`);
        const next = application(snapshot, binding, premises, checked.outputs, checked.introduces);
        apps.push(next);
        return next;
      };
      const metric = add({ kind: 'angle.right-ratio', at: 'P', a: 'A', b: 'B', right: 'B' }, [ref(apps[1]), ref(apps[2]), ref(apps[3])]);
      const lines = add({ kind: 'angle.lines', first: ['A', 'P'], second: ['B', 'P'], at: 'P', a: 'A', b: 'B' }, [ref(metric)]);
      const root = add({ kind: 'angle.line-plane-normal', line: ['A', 'P'], plane: 'base', normal: ['B', 'P'] }, [
        ref(apps[0]),
        ref(lines),
      ]);
      expect(metric.outputs[0].kind === 'angle' && metric.outputs[0].value.cosSquared).toEqual(parseExact('1/4'));
      expect(root.outputs[0].kind === 'angle' && root.outputs[0].value.cosSquared).toEqual(parseExact('3/4'));
      const graph = candidate(apps);
      const replayed = replay(
        snapshot,
        graph.candidate,
        graph.store,
        registry,
        {},
        { validate: (actual) => actual.id === snapshot.id },
        { context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false } },
      );
      if (!replayed.ok) throw Error(replayed.error);
      const proof = replayed.proof;
      const { rendered } = renderSemanticProof(snapshot, proof, buildRenderPlan(snapshot, proof, registry), {}, true);
      expect(auditSemanticPublication(snapshot, proof, rendered, rendered.steps)?.gaps).toEqual([]);
      const final = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(root.id))!;
      const predecessorAngles = final.cues.filter((cue) => cue.kind === 'angle');
      expect(predecessorAngles.length).toBeGreaterThan(0);
      expect(predecessorAngles.every((cue) => cue.color === 'aux')).toBe(true);
      const calculation = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(metric.id))!;
      expect(calculation.id).not.toBe(final.id);
      expect(calculation.cues.some((cue) => cue.kind === 'angle' && cue.color === 'result')).toBe(true);
    },
  );

  it('refuses an ordinary publisher or retained payload stripped of checked semantics while keeping string observations supplementary', () => {
    const { published } = repeatedCooutputAngle(),
      diagnostics = published.diagnostics;
    const rendered = { names: diagnostics.names!, diagnostics: diagnostics.blocks };
    expect(inspectPrintedProof(diagnostics.proof, { solution: published.solution, rendered }, diagnostics.snapshot).contract).toBe(
      'displayed-derivation-observations-v1',
    );
    expect(() => checkPrintedProof(diagnostics.proof, { solution: published.solution, rendered }, diagnostics.snapshot)).toThrow(
      /lacks its checked semantic explanation/,
    );
    expect(() => auditPublishedSolution(published.solution, { ...diagnostics, semanticExplanation: undefined })).toThrow(
      /lacks its checked semantic explanation/,
    );
    expect(() => auditPublishedSolution(published.solution, { ...diagnostics, snapshot: undefined })).toThrow(
      /lacks its mathematical source/,
    );
  });

  it('retains one repeated-cooutput angle argument through ordinary selection, serialization and bilingual restoration', () => {
    const { input, published } = repeatedCooutputAngle();
    const evidence = published.diagnostics;
    expect(evidence.semanticExplanation?.contract).toBe('semantic-explanation-v1');
    expect(auditPublishedSolution(published.solution, evidence).gaps).toEqual([]);
    const captured = captureArgument('angle-planes', input, published, createArgumentOperation());
    if (captured.status !== 'ready') throw Error(captured.reason);
    const saved = JSON.parse(JSON.stringify(captured.intent));
    const semantics = stableKey(evidence.semanticExplanation);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const restored = reconstructArgument('angle-planes', input, saved, createArgumentOperation());
      expect(restored.status).toBe('published');
      if (restored.status !== 'published') throw Error(restored.reason);
      expect(proofSemanticSignature(restored.diagnostics.proof)).toBe(proofSemanticSignature(evidence.proof));
      expect(stableKey(restored.diagnostics.semanticExplanation)).toBe(semantics);
      expect(auditPublishedSolution(restored.solution, restored.diagnostics).gaps).toEqual([]);
    }
  });

  it('independently rejects a changed printed object or a changed retained assertion carrying the same value and evidence', () => {
    const { published } = repeatedCooutputAngle();
    const changed = { ...published.diagnostics, semanticExplanation: structuredClone(published.diagnostics.semanticExplanation) };
    const scalar = changed
      .semanticExplanation!.nodes.flatMap((node) => node.assertions)
      .find((assertion) => assertion.claim.kind === 'length-sq')!;
    if (scalar.claim.kind !== 'length-sq') throw Error('Missing length assertion');
    Object.assign(scalar.claim, { segment: ['A', 'D'] });
    expect(() => auditPublishedSolution(published.solution, changed)).toThrow(/altered assertion/);
    const steps = published.solution.steps.map((step) => ({ ...step, lines: [...step.lines] }));
    // A given value is not a printed row, so the foreign row replaces a derived equality.
    const measured = steps.find((step) => step.lines.some((line) => line.includes('=')))!;
    measured.lines[measured.lines.findIndex((line) => line.includes('='))] = 'AD=6';
    expect(() => auditPublishedSolution({ steps }, published.diagnostics)).toThrow(/unexpected mathematical assertion/);
    const falseNote = published.solution.steps.map((step, index) => (index === 0 ? { ...step, note: 'AB ⟂ AC.' } : step));
    expect(() => auditPublishedSolution({ steps: falseNote }, published.diagnostics)).toThrow(
      /altered or additional mathematical statement/,
    );
  });

  it('publishes a structurally different qualitative implication through the same checked contract', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'prove-line-plane-parallel', slots: { line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] } }),
      method: 'synthetic' as const,
    };
    const identities: string[] = [];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = solve('prove-line-plane-parallel', input);
      expect(result.ok).toBe(true);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing qualitative publication');
      const verdict = auditPublishedSolution(result.solution, result.diagnostics);
      expect(verdict.semantics.contract).toBe('semantic-explanation-v1');
      expect(verdict.gaps).toEqual([]);
      expect(
        result.diagnostics.semanticExplanation!.nodes.some((node) => node.inferences.some((inference) => inference.premises.length > 1)),
      ).toBe(true);
      identities.push(stableKey(result.diagnostics.semanticExplanation));
    }
    expect(identities[1]).toBe(identities[0]);
  });

  it('prints the checked parallel witness and its plane containment under renaming and plane reordering', () => {
    for (const renamed of [false, true]) {
      const original = templateScene('box', { a: '4', b: '3', c: '5' });
      const scene = renamed ? { ...original, points: original.points.map((point) => ({ ...point, name: `Z${point.name}` })) } : original;
      for (const plane of [
        ['D', 'D1', 'C1'],
        ['C1', 'D1', 'D'],
      ]) {
        const input = {
          ...assembleSolveInput({ scene, taskKind: 'prove-line-plane-parallel', slots: { line: ['A', 'A1'], plane } }),
          method: 'synthetic' as const,
        };
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const result = solve('prove-line-plane-parallel', input);
          if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked parallelism proof');
          const step = {
            lines: result.solution.steps.flatMap((step) => step.lines),
            note: result.solution.steps.map((step) => step.note).join(' '),
          };
          // Read the actual original premise; no different parallel carrier may replace it in the display.
          const proof = result.diagnostics.proof;
          const witness = proof.applications
            .flatMap((app) => app.premises)
            .map((ref) => proof.applications.find((app) => app.id === ref.app)!.outputs[ref.output])
            .find((claim) => claim.kind === 'line-in-plane');
          if (witness?.kind !== 'line-in-plane') throw Error('Missing checked parallel witness');
          const names = result.diagnostics.names!;
          const line = (ids: string[]) => ids.map((id) => escapeName(names[id])).join('');
          expect(step.lines).toContain(`\\overrightarrow{${line(['A', 'A1'])}}\\parallel \\overrightarrow{${line([...witness.line])}}`);
          expect(step.lines.some((row) => row.startsWith(`${line([...witness.line])}\\subset`))).toBe(true);
          expect(step.note).toContain('∥');
          expect(step.note).toContain('⊂');
          expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
          // Preserve the corpus answer independently of the added supporting rows.
          if (!renamed && plane[0] === 'D') expect(result.solution.answerTex).toBe('AA_{1}\\parallel (DD_{1}C_{1})');
          if (renamed) expect(step.lines.join(' ')).toContain('Z');
        }
      }
    }
  });

  it.each([
    ['school-prism6-long-diagonal-section', 'synthetic', 'ru'],
    ['school-tetrahedron-half-edge-height', 'volume', 'ru'],
    ['school-tetrahedron-half-edge-height', 'volume', 'en'],
  ] as const)(
    'preserves metric publication packing through capture and bilingual reconstruction for %s/%s in %s',
    (id, method, captureLocale) => {
      setAppLocale(captureLocale);
      const task = findLibraryTask(id)!;
      if (task.kind !== 'section' && task.kind !== 'distance-point-plane') throw Error('Wrong metric fixture');
      const input = { ...libraryInput(task).input, method };
      const result = solve(task.kind, input);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing metric proof');
      const captured = captureArgument(task.kind, input, result, createArgumentOperation());
      if (captured.status !== 'ready') throw Error(captured.reason);
      const ids = result.solution.steps.map((step) => step.id);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const restored = reconstructArgument(task.kind, input, captured.intent, createArgumentOperation());
        if (restored.status !== 'published') throw Error(restored.reason);
        expect(restored.solution.steps.map((step) => step.id)).toEqual(ids);
        expect(restored.solution.answerTex.split('\\approx')[0]).toBe(result.solution.answerTex.split('\\approx')[0]);
        expect(auditPublishedSolution(restored.solution, restored.diagnostics).gaps).toEqual([]);
        if (task.kind === 'section') {
          const proof = restored.diagnostics.proof;
          const reading = proof.applications.find(
            ({ binding }) => binding.kind === 'regular.radius' || binding.kind === 'regular.hexagon-diameter',
          );
          if (!reading) throw Error('Missing checked hexagon metric proof');
          const binding = reading.binding;
          if (binding.kind !== 'regular.radius' && binding.kind !== 'regular.hexagon-diameter')
            throw Error('Missing checked hexagon radius or diameter');
          const side =
            binding.kind === 'regular.hexagon-diameter'
              ? binding.side
              : reading.premises
                  .map(({ app, output }) => proof.applications.find(({ id }) => id === app)!.outputs[output])
                  .find((claim) => claim.kind === 'length-sq')!.segment;
          const step = restored.solution.steps.find(({ id }) => restored.diagnostics.blocks[id]?.includes(reading.id))!;
          const centre =
            binding.kind === 'regular.radius' ? proof.points[binding.centre] : vCentroid(binding.cycle.map((id) => proof.points[id]));
          const [first, second] = side.map((id) => proof.points[id]);
          for (const end of [first, second]) {
            expect(
              step.cues.some(
                (cue) =>
                  cue.kind === 'segment' &&
                  cue.label &&
                  ((vEq(cue.from, centre) && vEq(cue.to, end)) || (vEq(cue.from, end) && vEq(cue.to, centre))),
              ),
            ).toBe(true);
          }
          expect(step.cues).toContainEqual(
            expect.objectContaining({
              kind: 'angle',
              at: centre,
              toward1: first,
              toward2: second,
              label: binding.kind === 'regular.radius' ? expect.stringMatching(/^∠/u) : '60°',
            }),
          );
        }
      }
    },
    60_000,
  );

  it('retains unmet semantic obligations through selection and uses the existing complete-rival and known-gap fallback policy', () => {
    const { published } = repeatedCooutputAngle();
    const diagnostics = published.diagnostics,
      proof = diagnostics.proof,
      snapshot = diagnostics.snapshot!;
    const proposal = structuredClone(diagnostics.semanticExplanation!);
    const missingNode = proposal.nodes.find(
      (node) =>
        node.assertions.length > 1 &&
        node.assertions.some(
          (assertion) =>
            assertion.claim.kind === 'length-sq' &&
            proof.applications.find((app) => app.id === assertion.evidence.app)?.rule === 'source.admit',
        ),
    )!;
    const missing = missingNode.assertions.find(
      (assertion) =>
        assertion.claim.kind === 'length-sq' &&
        proof.applications.find((app) => app.id === assertion.evidence.app)?.rule === 'source.admit',
    )!;
    if (missing.claim.kind !== 'length-sq') throw Error('Missing stated length fixture');
    const label = missing.claim.segment.map((point) => escapeName(diagnostics.names![point])).join('');
    Object.assign(missingNode, { assertions: missingNode.assertions.filter((assertion) => assertion !== missing) });
    const incomplete = {
      ...published,
      solution: {
        ...published.solution,
        steps: published.solution.steps.map((step) =>
          step.id === missingNode.id ? { ...step, lines: step.lines.filter((line) => !line.startsWith(`${label}=`)), note: '' } : step,
        ),
      },
      diagnostics: { ...diagnostics, semanticExplanation: proposal },
    };
    const completeRecord = auditPublishedSolution(published.solution, diagnostics);
    const incompleteRecord = auditPublishedSolution(incomplete.solution, incomplete.diagnostics);
    expect(incompleteRecord.semantics.contract).toBe('semantic-explanation-v1');
    expect(incompleteRecord.gaps).toContainEqual(expect.stringContaining('Missing required proposition'));
    expect(
      auditPublishedSolution(incomplete.solution, { ...incomplete.diagnostics, semanticExplanation: structuredClone(proposal) }).gaps,
    ).toEqual(incompleteRecord.gaps);
    const rootClaim = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    if (rootClaim.kind !== 'angle') throw Error('Expected angle root');
    const plans: CompetitionPlan[] = ['a-incomplete', 'b-complete'].map((id) => ({
      id,
      snapshot,
      rules: ANGLE_RULES,
      goal: (claim) => stableKey(claim) === stableKey(rootClaim),
      goalPolicy: { id: 'semantic-publication-policy-fixture', accept: (_source, candidate) => candidate.root.fact === proof.root.fact },
    }));
    const stats: SearchStats = {
      proposals: 0,
      combinations: 0,
      expansions: 0,
      goals: 1,
      applications: proof.applications.length,
      facts: 0,
      discarded: 0,
      caps: [],
      pruned: [],
    };
    const renderPlan = buildRenderPlan(snapshot, proof, ANGLE_RULES);
    const found = {
      status: 'proved' as const,
      candidate: { root: proof.root, applications: proof.applications.map((app) => app.id) },
      store: Object.fromEntries(proof.applications.map((app) => [app.id, app])),
      proof,
      renderPlan,
      stats,
      search: 'exhausted' as const,
    };
    const state = {
      plans,
      context: proof.context,
      attempts: plans.map((plan) => ({ id: plan.id, allocatedLimits: searchLimits(), found })),
      candidates: { available: 2, attempted: 2, completed: 2, capHit: false },
    };
    const request: CompetitionRequest<AngleValue> = {
      plans,
      context: proof.context,
      registry: ANGLE_RULES,
      authority: FIGURE_AUTHORITY,
      renderPolicy: { id: 'semantic-publication-policy-fixture', split: (block) => [block.applications.map((app) => app.id)] },
      readValue: (_plan, claim) => (claim.kind === 'angle' ? claim.value : null),
      equalValues: (a, b) => stableKey(a) === stableKey(b),
      finalize: (plan) => ({ derivation: plan.id === 'a-incomplete' ? incompleteRecord : completeRecord }),
      gaps: presentationGaps,
    };
    const selected = finalizeCompetition(request, state);
    expect(selected.status).toBe('proved');
    if (selected.status !== 'proved') throw Error(selected.status);
    expect(selected.planId).toBe('b-complete');
    expect(selected.selection?.finalization?.incomplete).toContainEqual({ plan: 'a-incomplete', gaps: incompleteRecord.gaps });
    const fallback = finalizeCompetition({ ...request, finalize: () => ({ derivation: incompleteRecord }) }, state);
    expect(fallback.status).toBe('proved');
    if (fallback.status !== 'proved') throw Error(fallback.status);
    expect(fallback.selection?.finalization?.published?.gaps).toEqual(incompleteRecord.gaps);
  });
});

it.each(['ru', 'en'] as const)(
  'publishes checked plane carriers and identifies the angle before measuring it in %s',
  (locale) => {
    setAppLocale(locale);
    for (const [dimensions, renamed] of [
      [{ a: '3', b: '4', c: '5' }, false],
      [{ a: '4', b: '5', c: '6' }, true],
    ] as const) {
      const built = sceneFromTemplate('box', dimensions);
      if (!built.ok) throw Error(built.error);
      const scene = renamed
        ? { ...built.scene, points: built.scene.points.map((point) => ({ ...point, name: `Q${point.name}` })) }
        : built.scene;
      const input = assembleSolveInput({ scene, taskKind: 'angle-planes', slots: { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'D'] } });
      const result = solve('angle-planes', { ...input, method: 'synthetic' });
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked plane-angle publication');
      expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
      const lines = result.solution.steps.flatMap((step) => step.lines);
      const pointName = (id: string) => escapeName(scene.points.find((point) => point.id === id)!.name);
      const expectedCarrier = `${pointName('C')}\\in (${pointName('A1')}${pointName('B1')}${pointName('D')})`;
      const carrier = lines.indexOf(expectedCarrier);
      const edge = `${pointName('C')}${pointName('D')}`;
      const firstRay = lines.findIndex((line) => line.includes(`${pointName('A')}${pointName('D')}\\perp ${edge}`));
      const secondRay = lines.indexOf(`${pointName('A1')}${pointName('D')}\\perp ${edge}`);
      const linearAngle = `\\angle ${pointName('A')}${pointName('D')}${pointName('A1')}`;
      const identification = lines.findIndex((line) => line.startsWith('\\varphi=\\angle(') && line.endsWith(`=${linearAngle}`));
      const arithmetic = lines.indexOf(
        `\\operatorname{tg}\\varphi=\\dfrac{${pointName('A')}${pointName('A1')}}{${pointName('A')}${pointName('D')}}=\\dfrac{${dimensions.c}}{${dimensions.b}}`,
      );
      expect(carrier).toBeGreaterThanOrEqual(0);
      expect(firstRay).toBeGreaterThanOrEqual(0);
      expect(secondRay).toBeGreaterThanOrEqual(0);
      expect(identification).toBeGreaterThan(Math.max(carrier, firstRay, secondRay));
      expect(arithmetic).toBeGreaterThan(identification);
      expect(result.solution.answerTex).toContain(`\\operatorname{arctg}\\left(\\dfrac{${dimensions.c}}{${dimensions.b}}\\right)`);
    }
  },
  30_000,
);

it('keeps metric-dependent geometry ordered and preserves original dependencies', () => {
  // This is ordering metadata, not a fabricated theorem certificate: the original relation is kept separate.
  const original = new Map<string, ReadonlySet<string>>([
    ['metric', new Set<string>()],
    ['geometry', new Set(['metric'])],
    ['conclusion', new Set(['geometry'])],
  ]);
  const before = [...original].map(([id, parents]) => [id, [...parents]]);
  const ordering = new Map([...original].map(([id, parents]) => [id, new Set(parents)]));
  expect(addPresentationPrecedence(ordering, 'geometry', 'metric')).toBe(false);
  expect([...ordering.get('geometry')!]).toEqual(['metric']);
  expect([...ordering.get('metric')!]).toEqual([]);
  expect(addPresentationPrecedence(ordering, 'conclusion', 'metric')).toBe(false);
  expect([...original].map(([id, parents]) => [id, [...parents]])).toEqual(before);
  expect(() => addPresentationPrecedence(ordering, 'unintroduced-point', 'metric')).toThrow('Unknown presentation application');
  expect(ordering.has('unintroduced-point')).toBe(false);
});

it('letters a point or a segment of a published step once, not once per origin', () => {
  // The stage's own cue, a witness written from the other end and a measurement can name the same mark; each extra label is drawn beside it.
  for (const [id, method] of [
    ['prism6-diagonals', 'synthetic'],
    ['cube-distance-skew', 'volume'],
    ['school-prism6-triangle-altitude', 'synthetic'],
  ] as const) {
    const task = findLibraryTask(id)!;
    const result = solve(task.kind, { ...libraryInput(task).input, method });
    if (!result.ok) throw Error(`Missing proof: ${id}`);
    const key = (value: unknown): string => JSON.stringify(value, (_, part) => (typeof part === 'bigint' ? `${part}n` : part));
    for (const step of result.solution.steps) {
      const marks = step.cues.flatMap((cue) =>
        cue.kind === 'point'
          ? [`point ${key(cue.at)} ${cue.label ?? ''}`]
          : cue.kind === 'segment' && cue.label
            ? [`segment ${[key(cue.from), key(cue.to)].sort().join(' ')}`]
            : [],
      );
      expect(new Set(marks).size, `${id}: ${step.title}`).toBe(marks.length);
    }
    if (id !== 'school-prism6-triangle-altitude') continue;
    // Each length is lettered in its own triangle calculation. The last card reuses those names in the area comparison.
    const labels = (step: (typeof result.solution.steps)[number]) =>
      step.cues.flatMap((cue) => (cue.kind === 'segment' && cue.label ? [cue.label] : []));
    const [base, diagonal, altitude] = result.solution.steps;
    expect(labels(base)).toContain('AC');
    expect(base.lines).toContain('AC=4\\sqrt{3}');
    expect(labels(diagonal)).toEqual(expect.arrayContaining(['AF₁ = 5', 'CF₁ = √73']));
    expect(diagonal.lines).toEqual(
      expect.arrayContaining([expect.stringContaining('AF_{1}=5'), expect.stringContaining('CF_{1}=\\sqrt{73}')]),
    );
    expect(labels(diagonal)).not.toContain('F₁A');
    expect(labels(altitude)).toEqual(expect.arrayContaining(['AC', 'AF₁', 'CF₁', 'AH']));
  }
}, 60_000);
