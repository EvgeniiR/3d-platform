import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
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
import { searchLimits } from './replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from '../angles/registry';
import type { CompetitionPlan, CompetitionRequest } from './competition';
import type { AngleValue, SearchStats } from './types';

afterEach(() => setAppLocale('ru'));

describe('ordinary semantic publication and retained independent rechecking', () => {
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
          expect(result.solution.steps).toHaveLength(1);
          const step = result.solution.steps[0];
          // The independently checked witness is CC1; the display must not substitute another parallel edge.
          const names = result.diagnostics.names!;
          const line = (ids: string[]) => ids.map((id) => escapeName(names[id])).join('');
          expect(step.lines).toContain(`\\overrightarrow{${line(['A', 'A1'])}}\\parallel \\overrightarrow{${line(['C', 'C1'])}}`);
          expect(step.lines.some((row) => row.startsWith(`${line(['C', 'C1'])}\\subset`))).toBe(true);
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
    ['school-prism6-long-diagonal-section', 'synthetic'],
    ['school-tetrahedron-half-edge-height', 'volume'],
  ] as const)(
    'preserves metric publication packing through capture and bilingual reconstruction for %s/%s',
    (id, method) => {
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
      candidates: { available: 2, attempted: 2, completed: 2, batchSize: 2, budget: 2, capHit: false, unsearchedPlanIds: [] },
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
