import { canonicalTaskSlots, legacyTaskSlotSpellings } from '../tasks/taskSlots';
import { encodeSolutionProgress } from './solutionProgressWire';
/** Compatibility checks for durable intent; only the current solver/provider establishes facts. */
import type { Scene } from '../model/types';
import type { Cue, Solution, SolveProofDiagnostics } from '../solve/types';
import type { ExplorationNextChoice, ExplorationView } from '../solve/exploration/types';
import { stableKey } from '../solve/claim/identity';
import { questionView, sourceSceneFromMembership } from './lessonAdditions';
import { canonicalScene } from './persist';
import { decodeSolutionProgress } from './solutionProgressCodec';
import { isStoredNativeExplorationProgress, isStoredSchoolProofExplorationProgress } from './solutionProgressTypes';
import { questionScene } from './questionScene';
import type { AppState } from './store/types';
import type {
  RestoredWalkthroughReveal,
  StoredExplorationChoice,
  StoredSolutionProgress,
  StoredSolutionSelection,
  StoredSolutionSource,
  StoredWalkthroughProgress,
  SolutionProgressCaptureResult,
} from './solutionProgressTypes';
export type {
  RestoredWalkthroughReveal,
  StoredExplorationChoice,
  StoredAnyExplorationProgress,
  StoredSolutionProgress,
  StoredSolutionSelection,
  StoredSolutionSource,
  StoredWalkthroughProgress,
  SolutionProgressCaptureResult,
} from './solutionProgressTypes';
export {
  SOLUTION_PROGRESS_LIMITS,
  SOLUTION_PROGRESS_VERSION,
  isStoredNativeExplorationProgress,
  isStoredSchoolProofExplorationProgress,
} from './solutionProgressTypes';
export { nativeExplorationAreaIntent, resolveNativeExplorationChoice } from './solutionProgressNative';
export { captureExplorationProgress, captureNativeExplorationProgress } from './solutionProgressIntent';

export type SolutionProgressSource = Pick<
  AppState,
  'scene' | 'taskKind' | 'slots' | 'scale' | 'statement' | 'walkthrough' | 'lessonCheckpoint'
>;
const SOURCE_KEYS = ['points', 'segments', 'circles', 'polyhedra', 'sections', 'bodies'] as const;

/** A compact compatibility digest is never proof evidence or an executable session identity. */
function digest(value: unknown): string {
  const text = stableKey(value);
  let a = 1779033703,
    b = 3144134277,
    c = 1013904242,
    d = 2773480762;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = b ^ Math.imul(a ^ code, 597399067);
    b = c ^ Math.imul(b ^ code, 2869860233);
    c = d ^ Math.imul(c ^ code, 951274213);
    d = a ^ Math.imul(d ^ code, 2716044179);
  }
  a = Math.imul(c ^ (a >>> 18), 597399067);
  b = Math.imul(d ^ (b >>> 22), 2869860233);
  c = Math.imul(a ^ (c >>> 17), 951274213);
  d = Math.imul(b ^ (d >>> 19), 2716044179);
  return [a ^ b ^ c ^ d, b ^ a, c ^ a, d ^ a].map((part) => (part >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Captures membership only; source definitions always come from the current document. */
export function captureSolutionSource(state: SolutionProgressSource, scene = questionView(state)): StoredSolutionSource {
  return Object.fromEntries(SOURCE_KEYS.map((key) => [key, scene[key].map(({ id }) => id)])) as unknown as StoredSolutionSource;
}

/**
 * Restores the original question's scope through the one existing reachability rule.
 * Imported membership cannot hide vertices, objects named by the task/statement or their dependencies.
 * This is a new baseline over current definitions, not the old walkthrough's undo checkpoint.
 */
export function solutionSourceScene(state: SolutionProgressSource, source?: StoredSolutionSource): Scene {
  if (!source) return questionView(state);
  return sourceSceneFromMembership(state, source);
}

const canonicalQuestions = new WeakMap<Scene, string>();

/** Locale, authored prose, camera, drawing style and disclosure cannot change the mathematical source. */
export function solutionSourceFingerprint(state: SolutionProgressSource, scene = questionView(state)): string {
  return fingerprintWithSlots(state, scene, canonicalTaskSlots(state.taskKind, state.slots));
}

function fingerprintWithSlots(state: SolutionProgressSource, scene: Scene, slots: SolutionProgressSource['slots']): string {
  const statement = state.statement;
  const naming =
    statement.mode === 'scene'
      ? statement.nodes.flatMap((node) => (node.kind === 'reference' && node.reference.kind === 'face' ? [[...node.reference.refs]] : []))
      : [];
  const curriculumSource = statement.mode === 'scene' && statement.generator?.kind === 'library' ? statement.generator.taskId : null;
  let mathematicalScene = canonicalQuestions.get(scene);
  if (mathematicalScene === undefined) {
    mathematicalScene = questionScene(canonicalScene(scene));
    canonicalQuestions.set(scene, mathematicalScene);
  }
  return `sq1:${digest({
    scene: mathematicalScene,
    kind: state.taskKind,
    slots,
    scale: state.scale,
    curriculumSource,
    naming,
  })}`;
}

function cueShape(cue: Cue): object {
  const { label: _label, ...shape } = cue as Exclude<Cue, { kind: 'body' }>;
  return shape;
}

/**
 * Fingerprints the actual published argument without translated prose or presentation labels.
 * Legacy arguments use their stable mathematical step contract; typed arguments also bind raw checked applications.
 * The proof, outputs and geometry are digested transiently and never embedded in the saved record.
 */
export function solutionProofFingerprint(solution: Solution, diagnostics?: SolveProofDiagnostics): string {
  let evidence: unknown = null;
  if (diagnostics?.kind === 'semantic-proof') {
    const nodes = new Map<string, string>();
    const port = (ref: { app: string; output: number }): object => {
      const node = nodes.get(ref.app);
      if (!node) throw new Error('A current checked proof references an unavailable producer');
      return { node, output: ref.output };
    };
    for (const app of diagnostics.proof.applications) {
      nodes.set(
        app.id,
        digest({
          rule: app.rule,
          revision: app.revision,
          binding: app.binding,
          premises: app.premises.map(port),
          outputs: app.outputs,
          introduces: app.introduces,
        }),
      );
    }
    evidence = { kind: diagnostics.kind, context: diagnostics.proof.context, root: port(diagnostics.proof.root) };
  } else if (diagnostics?.kind === 'coordinate-proof') {
    const nodes = new Map<string, string>();
    const port = (ref: { app: string; kind: string }): object => {
      const node = nodes.get(ref.app);
      if (!node) throw new Error('A current checked coordinate proof references an unavailable producer');
      return { node, kind: ref.kind };
    };
    for (const app of diagnostics.proof.applications) {
      nodes.set(
        app.id,
        digest({
          binding: app.binding,
          premises: app.premises.map(port),
          output: app.output,
          introduces: app.introduces,
          defines: app.defines,
          uses: app.uses,
        }),
      );
    }
    evidence = { kind: diagnostics.kind, root: port(diagnostics.proof.candidate.root) };
  }
  return `sp1:${digest({
    profile: 'published-solution-structure-v1',
    method: solution.method,
    argument: solution.argument,
    route: solution.route,
    fallback: solution.routeFallback,
    coordinateFrame: solution.coordinateFrame,
    steps: solution.steps.map((step) => ({
      id: step.id,
      dependsOn: step.dependsOn,
      defines: step.defines,
      definedPoints: step.definedPoints,
      group: step.group ? { code: step.group.code, computation: step.group.computation } : undefined,
      cues: step.cues.map(cueShape),
      view: step.view
        ? {
            direction: step.view.direction,
            up: step.view.up,
            aim: step.view.aim,
            trueShape: step.view.trueShape,
            through: step.view.trueShape ? step.view.plane.through : undefined,
          }
        : undefined,
    })),
    cues: solution.cues.map(cueShape),
    evidence,
  })}`;
}

export function captureWalkthroughProgress(
  state: Pick<AppState, 'revealed' | 'revealedStage' | 'activeStepId' | 'stepPlaneId' | 'hideAnswer' | 'walkthrough'>,
  solution: Solution,
  selection: StoredSolutionSelection = { kind: 'ordinary' },
  diagnostics?: SolveProofDiagnostics,
): StoredWalkthroughProgress {
  const stepIds = solution.steps.map(({ id }) => id);
  const revealed = Math.max(0, Math.min(stepIds.length, state.revealed));
  const visible = stepIds.slice(0, revealed);
  const activeStepId = state.activeStepId !== null && visible.includes(state.activeStepId) ? state.activeStepId : null;
  const plane = solution.steps.find((step) => step.id === state.stepPlaneId);
  return {
    selection,
    proof: solutionProofFingerprint(solution, diagnostics),
    stepIds,
    revealed,
    stage: revealed > 0 ? state.revealedStage : 'full',
    activeStepId,
    stepPlaneId: plane?.view?.trueShape && visible.includes(plane.id) ? plane.id : null,
    hideAnswer: state.hideAnswer,
    view: state.walkthrough ?? 'card',
  };
}

/** A saved count cannot be applied to a different proof, even if that proof has the same number of steps. */
export function restoreWalkthroughProgress(
  saved: StoredWalkthroughProgress,
  solution: Solution,
  diagnostics?: SolveProofDiagnostics,
): { status: 'ready'; reveal: RestoredWalkthroughReveal } | { status: 'stale' } {
  const ids = solution.steps.map(({ id }) => id);
  if (
    saved.proof !== solutionProofFingerprint(solution, diagnostics) ||
    saved.stepIds.length !== ids.length ||
    saved.stepIds.some((id, index) => id !== ids[index])
  )
    return { status: 'stale' };
  const visible = ids.slice(0, saved.revealed);
  if (saved.revealed > ids.length || (saved.activeStepId !== null && !visible.includes(saved.activeStepId))) return { status: 'stale' };
  const plane = solution.steps.find((step) => step.id === saved.stepPlaneId);
  if (saved.stepPlaneId !== null && (!visible.includes(saved.stepPlaneId) || !plane?.view?.trueShape)) return { status: 'stale' };
  return {
    status: 'ready',
    reveal: {
      revealed: saved.revealed,
      revealedStage: saved.stage,
      activeStepId: saved.activeStepId,
      stepPlaneId: saved.stepPlaneId,
      hideAnswer: saved.hideAnswer,
      walkthrough: saved.view,
    },
  };
}

/** A matching source permits fresh replay; it never restores a fact or proves a saved argument. */
export function solutionProgressCompatibility(
  progress: StoredSolutionProgress | null | undefined,
  state: SolutionProgressSource,
  scene = progress ? solutionSourceScene(state, progress.source) : questionView(state),
): 'absent' | 'ready' | 'stale' | 'unsupported' {
  if (!progress) return 'absent';
  if (
    progress.version !== 1 ||
    [
      progress.exploration,
      progress.walkthrough?.selection.kind === 'exploration' ? progress.walkthrough.selection.exploration : undefined,
    ].some((intent) => intent && !isStoredNativeExplorationProgress(intent) && !isStoredSchoolProofExplorationProgress(intent))
  )
    return 'unsupported';
  return legacyTaskSlotSpellings(state.taskKind, state.slots).some((slots) => progress.basis === fingerprintWithSlots(state, scene, slots))
    ? 'ready'
    : 'stale';
}

/** A caller must focus the uniquely matched current goal before resolving a current issued choice. */
export function resolveExplorationChoice(
  view: ExplorationView,
  intent: StoredExplorationChoice,
):
  | { status: 'ready'; choice: ExplorationNextChoice }
  | { status: 'missing-goal' | 'ambiguous-goal' | 'missing-choice' | 'ambiguous-choice' } {
  const goals =
    intent.kind === 'replace'
      ? (view.outline?.nodes ?? [])
          .filter((goal) => goal.status === 'proved' && stableKey(goal.quantity) === stableKey(intent.target))
          .map((goal) => ({ ...goal, ref: goal.goal }))
      : view.openGoals.filter((goal) => stableKey(goal.quantity) === stableKey(intent.target));
  if (goals.length !== 1) return { status: goals.length === 0 ? 'missing-goal' : 'ambiguous-goal' };
  const choices = view.choices.filter(
    (choice) =>
      stableKey(choice.targetGoal) === stableKey(goals[0].ref) &&
      choice.kind === (intent.kind === 'replace' ? 'replace-method' : intent.kind) &&
      stableKey(choice.action) === stableKey(intent.action),
  );
  if (choices.length !== 1) return { status: choices.length === 0 ? 'missing-choice' : 'ambiguous-choice' };
  return { status: 'ready', choice: choices[0] };
}

/** Own capture reports refusal before a UI can claim that the current progress was stored. */
export function validateSolutionProgressCapture(
  progress: StoredSolutionProgress,
  state: SolutionProgressSource,
): SolutionProgressCaptureResult {
  const decoded = decodeSolutionProgress(encodeSolutionProgress(progress), new Set(state.scene.points.map(({ id }) => id)));
  if (decoded.status !== 'ready')
    return { status: 'refused', reason: decoded.status === 'refused' && decoded.reason === 'capacity' ? 'capacity' : 'invalid' };
  if (solutionProgressCompatibility(decoded.progress, state) !== 'ready') return { status: 'refused', reason: 'stale' };
  return { status: 'ready', progress: decoded.progress };
}
