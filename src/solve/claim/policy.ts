import { immutable } from './identity';
import type { Application, Chapter, ProofContext, RuleFamily, RuleSpec } from './types';

/** Explicit compatibility profile for the standalone pilot; production adapters supply context. */
export const PILOT_PROOF_CONTEXT: ProofContext = Object.freeze({
  chapter: 'perpendicularity',
  method: 'synthetic',
  allowBeyondSyllabus: false,
});
const CHAPTERS: readonly Chapter[] = ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra', 'volumes'];
const FAMILIES: readonly RuleFamily[] = [
  'definition',
  'planimetry',
  'stereometry',
  'formula',
  'construction',
  'strategy',
  'beyond-syllabus',
];
const PROOF_METHODS: Readonly<Record<ProofContext['method'], true>> = Object.freeze({
  synthetic: true,
  volume: true,
  traces: true,
});
/** The semantic theorem-method vocabulary shared by replay and serialized proof diagnostics. */
export function isProofMethod(value: unknown): value is ProofContext['method'] {
  return typeof value === 'string' && Object.hasOwn(PROOF_METHODS, value);
}
export function proofContext(input: ProofContext): ProofContext {
  if (!input || !CHAPTERS.includes(input.chapter) || !isProofMethod(input.method) || input.allowBeyondSyllabus !== false)
    throw new Error('Invalid proof context');
  if (
    input.curriculum &&
    (input.curriculum.provenance !== 'explicit' ||
      !Array.isArray(input.curriculum.chapters) ||
      !input.curriculum.chapters.every((chapter) => CHAPTERS.includes(chapter)) ||
      new Set(input.curriculum.chapters).size !== input.curriculum.chapters.length)
  )
    throw new Error('Invalid explicit curriculum');
  return immutable(input);
}
export function ruleMetadata(rule: RuleSpec): { family: RuleFamily; chapter: Chapter } {
  const { family, chapter } = rule;
  if (!family || !chapter || !FAMILIES.includes(family) || !CHAPTERS.includes(chapter))
    throw new Error('Missing or invalid rule curriculum metadata');
  return { family, chapter };
}
/** Eligibility and score are separate: a later inferred chapter only affects preference. */
export function ruleAllowed(rule: RuleSpec, context: ProofContext): boolean {
  const policy = proofContext(context),
    metadata = ruleMetadata(rule);
  return metadata.family !== 'beyond-syllabus' && (!policy.curriculum || policy.curriculum.chapters.includes(metadata.chapter));
}
/** Legacy additive theorem/introduction accounting; full proof choice uses checked DAG quality. */
export function applicationCost(rule: RuleSpec, app: Pick<Application, 'introduces'>, context: ProofContext): number {
  const policy = proofContext(context),
    metadata = ruleMetadata(rule);
  if (policy.curriculum && !policy.curriculum.chapters.includes(metadata.chapter)) throw new Error('Rule outside explicit curriculum');
  if (metadata.family === 'beyond-syllabus') throw new Error('Rule outside enabled curriculum');
  if (!Number.isSafeInteger(rule.cost) || rule.cost < 0) throw new Error('Invalid rule cost');
  return rule.cost + 2 * app.introduces.length + Number(CHAPTERS.indexOf(metadata.chapter) > CHAPTERS.indexOf(policy.chapter));
}
