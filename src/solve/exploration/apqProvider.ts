/** Three retained ordinary proofs in one fixed APQ problem; no independent solver or ranker. */
import { vEq } from '../../math/vec3';
import { compete, type CompetitionPlan } from '../claim/competition';
import { factKey, immutable, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildSchoolRenderPlan } from '../claim/render';
import { auditPublishedSolution, retainedEvidence, type Finalized } from '../claim/presentationFinalize';
import { resolvePoint } from '../claim/truth';
import type { Claim, EvidenceRef, ReplayedProof } from '../claim/types';
import { prepareMeasure } from '../measures/prepare';
import { MEASURE_RULES } from '../measures/registry';
import { createMeasureCompetitionRequest, finishMeasureCompetition } from '../measures/solve';
import { renderMeasureSolution } from '../measures/templates';
import type { PreparedMeasureTask } from '../measures/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { presentPublicSolution } from '../publicPresentation';
import { apqGoalKey, projectApqContinuation, type ApqMacro, type ApqProjection } from './apqProjection';
import { apqFactText, apqGoalOfClaim } from './apqPresentation';
import { explainPerformedApq } from './explanations';
import { admittedLimits, ownExplorationRequest } from './admission';
import type { ExplorationProvider, ExplorationWitness } from './model';
import type { ExplorationRequest } from './types';

type Mode = 'ratios-equilateral' | 'heron' | 'ratios-heron';
const MODES: readonly Mode[] = ['ratios-equilateral', 'heron', 'ratios-heron'];
const triangleKey = (points: readonly string[]) => stableKey([...points].sort());
function areaPath(proof: ReplayedProof) {
  const apps = new Map(proof.applications.map((app) => [app.id, app]));
  const result: { rule: string; triangle: readonly string[] }[] = [];
  let at: EvidenceRef | undefined = proof.root;
  for (let i = 0; at && i < 16; i++) {
    const app = apps.get(at.app),
      output: Claim | undefined = app?.outputs[at.output];
    if (!app || output?.kind !== 'triangle-area-sq') return [];
    result.push({ rule: app.rule, triangle: output.triangle });
    if (app.rule !== 'area.edge-scale') break;
    at = app.premises[1];
  }
  return result;
}

type ApqWitness = ExplorationWitness & { readonly projection: ApqProjection };
interface ApqProvider extends ExplorationProvider {
  readonly witnesses: readonly ApqWitness[];
}
export function createApqProvider(original: ExplorationRequest): ApqProvider {
  const owned = ownExplorationRequest(original),
    { input } = owned.request,
    limits = admittedLimits(owned.request);
  let task: PreparedMeasureTask | undefined,
    cursor = 0,
    jobs = 0;
  let status: ExplorationProvider['status'] = 'pending';
  const stops: string[] = [],
    witnesses: ApqWitness[] = [];
  // The accepted APQ finite language shares facts only within its source-bound retained pool.
  const prefix = Object.freeze({});
  let givens: readonly Claim[] = [];
  const finish = () => {
    status = witnesses.length ? 'ready' : 'inconclusive';
  };
  const stop = (reason: string) => {
    stops.push(reason);
  };
  if (!limits.jobs || !limits.witnesses) {
    stop('provider-budget');
    finish();
  }
  const provider: ApqProvider = {
    language: Object.freeze({ profile: 'regular-tetrahedron-area-subdivision-v1', actions: 'apq-school-macros-v1' }),
    acquisition: 'root-only',
    prefix: Object.freeze({
      initial: prefix,
      compatible: (candidate: object) => candidate === prefix,
      ready: (candidate: object) => candidate === prefix,
      extend: (candidate: object) => (candidate === prefix ? prefix : undefined),
    }),
    goalOf: apqGoalOfClaim,
    goalKey: apqGoalKey,
    choiceKey: (macro) =>
      stableKey({
        semantic: macro.semanticKey,
        requires: macro.requires.map((port) => factKey(port.claim)),
        produces: macro.produces.map((port) => factKey(port.claim)).sort(),
      }),
    factText: (claim) => apqFactText(claim, input, owned.locale),
    input,
    locale: owned.locale,
    limits,
    get jobs() {
      return jobs;
    },
    get status() {
      return status;
    },
    get stops() {
      return stops.slice();
    },
    get witnesses() {
      return witnesses.slice();
    },
    get givens() {
      return givens;
    },
    assertCurrent: owned.assertCurrent,
    advance() {
      owned.assertCurrent();
      if (status !== 'pending') return;
      if (jobs >= limits.jobs || witnesses.length >= limits.witnesses) {
        stop('provider-budget');
        finish();
        return;
      }
      jobs++;
      if (!task) {
        const prepared = prepareMeasure('triangle-area', input);
        owned.assertCurrent();
        if (
          prepared.status !== 'ready' ||
          prepared.context.method !== 'synthetic' ||
          prepared.question.kind !== 'triangle-area' ||
          prepared.plans.some(({ recipe }) => recipe.auxiliaryAllowance === 4 && recipe.argument !== 'parallel-projection-ratio')
        ) {
          stop('source-or-provider-unsupported');
          finish();
          return;
        }
        const snapshot = prepared.plans[0]?.snapshot,
          points = input.allPoints;
        if (
          !snapshot ||
          !points ||
          points.length !== input.scene!.points.length ||
          new Set(points.map((p) => p.id)).size !== points.length ||
          points.some((p) => {
            const source = input.scene!.points.find((source) => source.id === p.id),
              exact = resolvePoint(snapshot, p.id);
            return !source || source.name !== p.name || !exact || !vEq(exact, p.position);
          }) ||
          input.slots.tri.some(
            (p) => !points.some((point) => point.id === p.id && point.name === p.name && vEq(point.position, p.position)),
          )
        ) {
          stop('source-point-frame');
          finish();
          return;
        }
        task = prepared;
        if (jobs >= limits.jobs) {
          stop('provider-budget');
          finish();
        }
        return;
      }
      const mode = MODES[cursor++];
      if (!mode) {
        finish();
        return;
      }
      const plan = task.plans.find(
        ({ recipe }) => recipe.id === (mode === 'heron' ? 'measure.triangle.subdivision-sides' : 'measure.triangle.common-heights'),
      );
      if (!plan) {
        stop(`${mode}:unsupported-recipe`);
        if (cursor >= MODES.length) finish();
        return;
      }
      const selected = immutable({ ...task, plans: [plan] });
      const request = createMeasureCompetitionRequest(selected, { candidateBudget: 1 });
      const native = new Set(input.scene!.points.filter((p) => p.role === 'vertex').map((p) => p.id));
      const host = new Set<string>();
      for (const p of input.slots.tri) {
        const source = input.scene!.points.find((point) => point.id === p.id)!;
        if (native.has(p.id)) host.add(p.id);
        else if (source.def.kind === 'on-line') {
          host.add(source.def.a);
          host.add(source.def.b);
        }
      }
      const guardedPlans = request.plans.map((entry): CompetitionPlan => ({
        ...entry,
        goalPolicy: {
          id: `${entry.goalPolicy.id}:guided-apq:${mode}`,
          accept(snapshot, proof) {
            if (!entry.goalPolicy.accept(snapshot, proof)) return false;
            const path = areaPath(proof);
            if (mode === 'heron') return path[0]?.rule === 'area.heron';
            return (
              path.length === 3 &&
              path[0].rule === 'area.edge-scale' &&
              path[1].rule === 'area.edge-scale' &&
              path[2].rule === (mode === 'ratios-heron' ? 'area.heron' : 'area.equilateral') &&
              triangleKey(path[2].triangle) === triangleKey([...host])
            );
          },
        },
      }));
      const bounded = { ...request, plans: guardedPlans };
      const outcome = finishMeasureCompetition(selected, compete(bounded));
      owned.assertCurrent();
      if (outcome.status !== 'proved') stop(`${mode}:${outcome.status}`);
      else {
        const chosen = guardedPlans.find((entry) => entry.id === outcome.planId)!;
        const publish = (requirements: ReadonlyMap<string, string>) => {
          owned.assertCurrent();
          const checked = replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, request.limits, FIGURE_AUTHORITY, {
            context: selected.context,
            goalPolicy: {
              id: `${chosen.goalPolicy.id}:committed`,
              accept(snapshot, proof) {
                if (!chosen.goalPolicy.accept(snapshot, proof) || selected.question.kind !== 'triangle-area') return false;
                const projected = projectApqContinuation({ snapshot, proof, question: selected.question });
                return (
                  projected.status === 'projected' &&
                  [...requirements].every(([goal, semantic]) =>
                    projected.macros.some((macro) => macro.target === goal && macro.semanticKey === semantic),
                  )
                );
              },
            },
          });
          owned.assertCurrent();
          if (!checked.ok) throw Error(`Fresh guided replay refused: ${checked.error}`);
          const renderPlan = buildSchoolRenderPlan(outcome.snapshot, checked.proof, MEASURE_RULES, { policy: request.renderPolicy });
          owned.assertCurrent();
          const rendered = request.finalize!(chosen, checked.proof, renderPlan) as Finalized<ReturnType<typeof renderMeasureSolution>>;
          owned.assertCurrent();
          const solution = presentPublicSolution('triangle-area', input, rendered.solution, true, true);
          const evidence = retainedEvidence(checked.proof, rendered.rendered, outcome.snapshot, rendered.derivation);
          const audit = auditPublishedSolution(solution, evidence);
          owned.assertCurrent();
          if (rendered.derivation.gaps.length || audit.gaps.length) throw Error('Guided publication gaps');
          return immutable({ solution, evidence });
        };
        const publication = publish(new Map());
        const projection = projectApqContinuation({
          snapshot: outcome.snapshot,
          proof: publication.evidence.proof,
          question: selected.question as Extract<PreparedMeasureTask['question'], { kind: 'triangle-area' }>,
        });
        if (projection.status !== 'projected') stop(`${mode}:unsupported-actions`);
        else if (projection.macros.length > limits.macros) stop(`${mode}:macro-budget`);
        else if (
          witnesses.length &&
          (projection.rootGoal !== witnesses[0].projection.rootGoal ||
            stableKey(projection.givens.map(factKey).sort()) !== stableKey(givens.map(factKey).sort()))
        )
          stop(`${mode}:source-frame-mismatch`);
        else {
          givens = projection.givens;
          owned.assertCurrent();
          witnesses.push(
            Object.freeze({
              id: mode,
              projection,
              publish,
              explain: (macro: ApqMacro, known: ReadonlySet<string>) =>
                explainPerformedApq(projection, macro, known, owned.locale, input.scale ?? undefined),
            }),
          );
        }
      }
      if (cursor >= MODES.length) finish();
      else if (jobs >= limits.jobs || witnesses.length >= limits.witnesses) {
        stop('provider-budget');
        finish();
      }
    },
  };
  return Object.freeze(provider);
}
