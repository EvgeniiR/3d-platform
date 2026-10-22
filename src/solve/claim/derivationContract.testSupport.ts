/** Published certificates of the enrolled families for contract and mutation tests: the checked proof and the final printed stages. */
import { setAppLocale } from '../../i18n/locale';
import type { MeasureScale } from '../../math/dimension';
import { escapeName } from '../../math/format';
import { radEq } from '../../math/rad';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import { SECTION_EXTENSIONS } from '../sections/presentationContract';
import type { Solution, SolutionStep, SolveProofDiagnostics } from '../types';
import { auditPublishedSolution, type PresentationRecord } from './presentationFinalize';
import type { Application, Claim } from './types';
import { consumedSlots } from '../templates/math';
import { stated } from './derivationEvidence';
import { scalarValue } from './arithmeticWork';
import { isScalarReading } from './compoundWork';

const RATIO = new Set(['division', 'directed-scale', 'parallel-triangles']);
export type SemanticDiagnostics = Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }>;
export interface Published {
  readonly task: string;
  readonly family: string;
  readonly solution: Solution;
  readonly diagnostics: SemanticDiagnostics;
}

/** The solution a teacher receives, with the evidence the platform retains for it. */
export function published(
  task: string,
  options: { readonly method?: 'synthetic' | 'volume'; readonly locale?: 'ru' | 'en'; readonly scale?: MeasureScale } = {},
): Published {
  setAppLocale(options.locale ?? 'en');
  const entry = findLibraryTask(task);
  if (!entry) throw Error(`Unknown library task ${task}`);
  const loaded = libraryInput(entry).input;
  const result = solve(entry.kind, {
    ...loaded,
    slots: { ...loaded.slots },
    method: options.method ?? 'synthetic',
    ...(options.scale ? { scale: options.scale } : {}),
  });
  if (!result.ok) throw Error(`${task}: ${result.error}`);
  if (result.diagnostics?.kind !== 'semantic-proof') throw Error(`${task}: no retained semantic proof`);
  const family = result.search && 'family' in result.search ? result.search.family : '';
  return { task, family, solution: result.solution, diagnostics: result.diagnostics };
}

export type Verdict = { readonly record: PresentationRecord } | { readonly error: string };
/** The contract over the given printed stages (default: the published ones). Structural violations are returned, not thrown. */
export function verdict(certificate: Published, steps: readonly SolutionStep[] = certificate.solution.steps): Verdict {
  try {
    return {
      record: auditPublishedSolution(
        { steps: [...steps] },
        certificate.diagnostics,
        certificate.family === 'section' ? SECTION_EXTENSIONS : [],
      ),
    };
  } catch (error) {
    return { error: String(error) };
  }
}
/** Every violation the verdict names: structural error or content gaps. */
export const violations = (v: Verdict): readonly string[] => ('error' in v ? [v.error] : v.record.gaps);

export const stageOf = (certificate: Published, app: Application): string => {
  const owner = Object.entries(certificate.diagnostics.blocks).find(([, ids]) => ids.includes(app.id));
  if (!owner) throw Error(`No stage owns ${app.rule}`);
  return owner[0];
};
export const mapStage = (steps: readonly SolutionStep[], id: string, change: (step: SolutionStep) => SolutionStep): SolutionStep[] =>
  steps.map((step) => (step.id === id ? change(step) : step));

/** Computed (not merely re-read), consumed squared lengths with the stage that proves them: the quantities most families display. */
export function computedLengths(certificate: Published) {
  const { proof } = certificate.diagnostics;
  const used = consumedSlots(proof);
  return proof.applications.flatMap((app) =>
    stated(app.rule) || isScalarReading(app)
      ? []
      : [...(used.get(app.id) ?? [])].flatMap((slot) => {
          const claim: Claim = app.outputs[slot];
          return claim.kind === 'length-sq' ? [{ app, claim, stage: stageOf(certificate, app) }] : [];
        }),
  );
}
/**
 * Computed lengths that no equal sibling of the same stage can state for them: equal computations printed together form one
 * group and the group is stated by any member, so only a sole member can be mutated away.
 */
export function soleComputedLengths(certificate: Published) {
  const all = computedLengths(certificate);
  return all.filter((one) => !all.some((other) => other !== one && other.stage === one.stage && radEq(other.claim.value, one.claim.value)));
}
export const displayed = (certificate: Published, point: string): string => {
  const name = certificate.diagnostics.names?.[point];
  if (!name) throw Error(`No displayed name for ${point}`);
  return escapeName(name);
};

/** The stage that proves the conclusion of the whole argument. */
export const rootStage = (certificate: Published): string => {
  const { proof } = certificate.diagnostics;
  return stageOf(
    certificate,
    proof.applications.find((app) => app.id === proof.root.app)!,
  );
};

/** The stage of the first computed (not merely re-read) scalar the argument consumes, of any quantity kind. */
export const computedStage = (certificate: Published): string => {
  const { proof } = certificate.diagnostics;
  const used = consumedSlots(proof);
  for (const app of proof.applications) {
    if (stated(app.rule) || isScalarReading(app)) continue;
    const slots = [...(used.get(app.id) ?? [])];
    if (slots.some((slot) => scalarValue(app.outputs[slot]) !== undefined && !RATIO.has(app.outputs[slot].kind)))
      return stageOf(certificate, app);
  }
  throw Error('No computed scalar');
};
