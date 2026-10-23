/** Conditional native school deductions. Prefix readiness and performed facts belong to the caller. */
import { appLocale } from '../../i18n/locale';
import { immutable, stableKey } from '../claim/identity';
import { claimPoints } from '../claim/truth';
import type { Claim, EvidenceRef } from '../claim/types';
import type { Cue } from '../types';
import {
  constructedSectionProgramView,
  type CheckedConstructedSectionProgram,
  type ConstructedSectionProgramView,
} from './constructedSectionProgram';
import {
  nativeSectionPublicationView,
  constructedSectionPublicationView,
  type NativeSectionPublication,
  type ConstructedSectionPublication,
} from './finalize';
import type { NativeProgramQuantity } from './nativeProgramQuantity';
import { NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE } from './nativeMidpointSectionFrame';
import { nativeSectionProgramView, type CheckedSectionProgram, type NativeSectionProgramView } from './nativeSectionProgram';
import {
  createNativeSectionPublicationMeter,
  NATIVE_SECTION_PUBLICATION_LIMITS,
  type NativeSectionPublicationMeter,
  type NativeSectionPublicationOptions,
  type NativeSectionPublicationStats,
} from './nativeSectionPublicationBudget';
import { readNativeSectionRuleFrame } from './nativeSectionRuleAudit';
import {
  inspectNativeSectionRules,
  NativeSectionPublicationError,
  sectionEvidenceKey,
  type NativeSectionRuleObligations,
} from './nativeSectionRuleObligations';
import {
  nativeSectionRuleRelationRows,
  nativeSectionRuleTaskOrder,
  renderNativeSectionRuleFrame,
  type NativeSectionRuleFragment,
  type NativeSectionRuleRendering,
} from './nativeSectionRuleRender';
import { createSectionRuleFragment } from './templates';

interface NativeSectionSourceBoundary {
  readonly source: string;
  readonly claim: Claim;
}
export interface NativeSectionRuleActionSelection {
  readonly program: CheckedSectionProgram | CheckedConstructedSectionProgram;
  /** Required for constructed or dimensional actions: the exact authenticated normalized parent. */
  readonly publication?: NativeSectionPublication | ConstructedSectionPublication;
  /** One application, or its actual area producer followed by the section-area goal. */
  readonly applications: readonly string[];
  readonly selectedOutput: EvidenceRef;
  readonly activeOutputs: readonly EvidenceRef[];
}
export interface NativeSectionRuleActionRequest extends NativeSectionRuleActionSelection {
  /** Explicit assumptions only; these records confer no source or performed-prefix authority. */
  readonly knownBoundary: readonly EvidenceRef[];
  readonly knownSources: readonly NativeSectionSourceBoundary[];
}
declare const actionBrand: unique symbol;
export interface AuditedNativeSectionRuleAction {
  readonly [actionBrand]: true;
  readonly profile: 'audited-native-section-rule-action-v1';
}
interface NativeSectionRuleFactRows {
  readonly reference: EvidenceRef;
  readonly formulas: readonly string[];
  readonly cues: readonly Cue[];
}
export interface NativeSectionRuleActionView extends NativeSectionRuleActionSelection {
  readonly requiredRefs: readonly EvidenceRef[];
  readonly requiredSources: readonly NativeSectionSourceBoundary[];
  readonly premises: readonly NativeSectionRuleFactRows[];
  readonly produced: readonly NativeSectionRuleFactRows[];
  readonly sourcePremises: readonly (NativeSectionSourceBoundary & {
    readonly formulas: readonly string[];
    readonly cues: readonly Cue[];
  })[];
  readonly locale: 'ru' | 'en';
  readonly language: 'acyclic-program-v1' | 'full-cooutput-ancestor-v1';
  readonly quantity: NativeProgramQuantity;
  /** A conditional deduction, without completion, optimization or performed-prefix authority. */
  readonly explanation: {
    readonly title: string;
    readonly formulas: readonly string[];
    readonly note: string;
    readonly cues: readonly Cue[];
  };
}
export type NativeSectionRuleActionRequirements = (
  | {
      readonly status: 'supported';
      readonly applications: readonly string[];
      readonly selectedOutput: EvidenceRef;
      readonly activeOutputs: readonly EvidenceRef[];
      readonly requiredRefs: readonly EvidenceRef[];
      readonly requiredSources: readonly NativeSectionSourceBoundary[];
    }
  | { readonly status: 'unsupported-schema' | 'incomplete'; readonly reason: string }
) & { readonly stats: NativeSectionPublicationStats };
export type NativeSectionRuleActionResult = (
  | { readonly status: 'audited'; readonly action: AuditedNativeSectionRuleAction }
  | { readonly status: 'unsupported-schema' | 'incomplete'; readonly reason: string }
) & { readonly stats: NativeSectionPublicationStats };

const parentHelpers = [constructedSectionProgramView, nativeSectionPublicationView, constructedSectionPublicationView] as const;
const originalHelpers = [
  appLocale,
  immutable,
  stableKey,
  nativeSectionProgramView,
  createNativeSectionPublicationMeter,
  inspectNativeSectionRules,
  sectionEvidenceKey,
  renderNativeSectionRuleFrame,
  readNativeSectionRuleFrame,
  createSectionRuleFragment,
  nativeSectionRuleRelationRows,
  nativeSectionRuleTaskOrder,
] as const;
function assertHelpers(): void {
  if (
    [constructedSectionProgramView, nativeSectionPublicationView, constructedSectionPublicationView].some(
      (helper, at) => helper !== parentHelpers[at],
    )
  )
    throw new NativeSectionPublicationError('invalid', 'the parent program or publication reader changed');
  const current = [
    appLocale,
    immutable,
    stableKey,
    nativeSectionProgramView,
    createNativeSectionPublicationMeter,
    inspectNativeSectionRules,
    sectionEvidenceKey,
    renderNativeSectionRuleFrame,
    readNativeSectionRuleFrame,
    createSectionRuleFragment,
    nativeSectionRuleRelationRows,
    nativeSectionRuleTaskOrder,
  ];
  if (current.some((helper, at) => helper !== originalHelpers[at]))
    throw new NativeSectionPublicationError('invalid', 'the native action reader, formatter or auditor changed');
}
const requireAction: (condition: unknown, reason: string) => asserts condition = (condition, reason) => {
  if (!condition) throw new NativeSectionPublicationError('unsupported-schema', reason);
};

function dataField(object: unknown, key: string, optional = false): unknown {
  requireAction(object !== null && typeof object === 'object', 'an action request must contain plain data');
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  requireAction((optional && !descriptor) || (descriptor && 'value' in descriptor), 'an action field is missing or has an accessor');
  return descriptor?.value;
}
function dataArray(value: unknown, maximum: number): readonly unknown[] {
  requireAction(Array.isArray(value) && value.length <= maximum, 'an action vector exceeds its bounded shape');
  requireAction(
    Reflect.ownKeys(value).length === value.length + 1 &&
      Array.from({ length: value.length }, (_, at) => Object.getOwnPropertyDescriptor(value, String(at))).every(
        (descriptor) => descriptor && 'value' in descriptor,
      ),
    'an action vector must contain only data entries',
  );
  return value;
}
function captureReference(value: unknown): EvidenceRef {
  const app = dataField(value, 'app'),
    output = dataField(value, 'output'),
    fact = dataField(value, 'fact');
  requireAction(
    Reflect.ownKeys(value as object).length === 3 &&
      typeof app === 'string' &&
      app.length > 0 &&
      app.length <= 65_536 &&
      Number.isSafeInteger(output) &&
      (output as number) >= 0 &&
      typeof fact === 'string' &&
      fact.length > 0 &&
      fact.length <= 65_536,
    'an action output is not an exact bounded reference',
  );
  return immutable({ app, output: output as number, fact });
}
function checkpointOptions(options: Pick<NativeSectionPublicationOptions, 'checkpoint'>): (() => boolean) | undefined {
  const callback = dataField(options, 'checkpoint', true);
  requireAction(callback === undefined || typeof callback === 'function', 'the action checkpoint must be a data callback');
  return callback as (() => boolean) | undefined;
}
function actionMeter(options: NativeSectionPublicationOptions): NativeSectionPublicationMeter {
  assertHelpers();
  const checkpoint = checkpointOptions(options),
    observer = dataField(options, 'observe', true),
    supplied = dataField(options, 'limits', true);
  requireAction(observer === undefined || typeof observer === 'function', 'the action accounting observer must be a data callback');
  let limits: NativeSectionPublicationOptions['limits'];
  if (supplied !== undefined) {
    requireAction(supplied !== null && typeof supplied === 'object', 'action limits must contain data capacities');
    const fields = Object.getOwnPropertyDescriptors(supplied);
    requireAction(
      Reflect.ownKeys(fields).length <= Object.keys(NATIVE_SECTION_PUBLICATION_LIMITS).length &&
        Reflect.ownKeys(fields).every(
          (key) => typeof key === 'string' && Object.hasOwn(NATIVE_SECTION_PUBLICATION_LIMITS, key) && 'value' in fields[key],
        ),
      'action limits must contain only fixed data capacities',
    );
    limits = Object.fromEntries(Object.entries(fields).map(([key, descriptor]) => [key, descriptor.value]));
  }
  return createNativeSectionPublicationMeter({
    limits,
    observe: observer as NativeSectionPublicationOptions['observe'],
    checkpoint() {
      assertHelpers();
      const proceed = checkpoint?.() ?? true;
      assertHelpers();
      return proceed;
    },
  });
}

/** Preserve publication cancellation across the native reader's guarded observation callback. */
function readCurrent(
  program: CheckedSectionProgram | CheckedConstructedSectionProgram,
  checkpoint: () => void,
): NativeSectionProgramView | ConstructedSectionProgramView {
  let interrupted = false,
    interruption: unknown;
  try {
    return (program.profile === 'checked-constructed-section-program-v1' ? parentHelpers[0] : originalHelpers[3])(
      program as CheckedSectionProgram & CheckedConstructedSectionProgram,
      {
        checkpoint() {
          assertHelpers();
          try {
            checkpoint();
          } catch (error) {
            interrupted = true;
            interruption = error;
            throw error;
          }
          assertHelpers();
        },
      },
    );
  } catch (error) {
    if (interrupted) throw interruption;
    throw error;
  }
}
interface ActionFrame {
  readonly selection: NativeSectionRuleActionSelection;
  readonly original: NativeSectionProgramView | ConstructedSectionProgramView;
  readonly parentNames: Readonly<Record<string, string>>;
  readonly model: NativeSectionRuleObligations;
  readonly requiredRefs: readonly EvidenceRef[];
  readonly requiredSources: readonly NativeSectionSourceBoundary[];
}
function deriveAction(selection: NativeSectionRuleActionSelection, meter: NativeSectionPublicationMeter): ActionFrame {
  meter.checkpoint();
  const program = dataField(selection, 'program') as CheckedSectionProgram | CheckedConstructedSectionProgram,
    applications = immutable(
      dataArray(dataField(selection, 'applications'), 2).map((id) => {
        requireAction(typeof id === 'string' && id.length > 0 && id.length <= 65_536, 'an action application must have a bounded identity');
        return id;
      }),
    ),
    selectedOutput = captureReference(dataField(selection, 'selectedOutput')),
    activeOutputs = dataArray(dataField(selection, 'activeOutputs'), 1).map(captureReference);
  requireAction(
    applications.length > 0 && new Set(applications).size === applications.length,
    'one application or an ordered area-goal pair is required',
  );
  requireAction(
    activeOutputs.length === 1 && sectionEvidenceKey(activeOutputs[0]) === sectionEvidenceKey(selectedOutput),
    'only the explicitly selected output may be public',
  );
  const original = readCurrent(program, meter.checkpoint);
  requireAction(
    original.input.method === 'synthetic' && original.input.route === undefined && original.recipe.route === undefined,
    'the conditional action language requires an unqualified synthetic section',
  );
  const publication = dataField(selection, 'publication', true) as NativeSectionPublication | ConstructedSectionPublication | undefined;
  requireAction(
    publication || (original.language === 'acyclic-program-v1' && original.quantity.identity === 'plain'),
    'a dimensional or constructed action requires its authenticated parent publication',
  );
  const parent =
    publication &&
    (publication.profile === 'checked-constructed-section-publication-v1'
      ? constructedSectionPublicationView(publication, {
          checkpoint: () => {
            meter.checkpoint();
            return true;
          },
        })
      : nativeSectionPublicationView(publication, {
          checkpoint: () => {
            meter.checkpoint();
            return true;
          },
        }));
  requireAction(
    !parent || (parent.program === program && parent.locale === appLocale() && parent.language === original.language),
    'the action parent differs from its program or locale',
  );
  const sourceContext =
    original.language === 'full-cooutput-ancestor-v1'
      ? { sourceProfile: NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE, task: original.task }
      : undefined;
  const full = inspectNativeSectionRules(original.snapshot, original.proof, meter, activeOutputs, sourceContext);
  const selected = new Set(applications);
  requireAction([...selected].every((id) => full.archive.has(id)) && selected.has(selectedOutput.app), 'a selected application is foreign');
  full.output(selectedOutput);
  const internal: EvidenceRef[] = [];
  if (applications.length === 2) {
    const area = full.archive.get(applications[0])!,
      goal = full.archive.get(applications[1])!;
    const areaRoles = goal.premises.filter((reference) => full.output(reference).kind === 'polygon-area-sq');
    requireAction(
      ['section.area-rectangle', 'section.area-fan', 'section.area-partition', 'section.area-interior-fan'].includes(area.rule) &&
        goal.rule === 'section.area-goal' &&
        goal.id === original.proof.root.app &&
        sectionEvidenceKey(selectedOutput) === sectionEvidenceKey(original.proof.root) &&
        areaRoles.length === 1 &&
        areaRoles[0].app === area.id,
      'the pair must be the actual area producer and its original section-area consumer',
    );
    internal.push(areaRoles[0]);
  }
  const order = full.order.filter((id) => selected.has(id));
  requireAction(order.at(-1) === selectedOutput.app, 'the selected output must complete the conditional action');
  const required = new Map<string, EvidenceRef>(),
    sources = new Map<string, NativeSectionSourceBoundary>(),
    active = new Map<string, EvidenceRef[]>();
  for (const reference of [...internal, selectedOutput]) {
    const refs = active.get(reference.app) ?? [];
    refs.push(reference);
    active.set(reference.app, refs);
  }
  const dimensions = new Map([...full.dimensions].filter(([id]) => selected.has(id))),
    explanatory = new Map([...full.explanatory].filter(([id]) => selected.has(id)));
  for (const id of order) {
    const dimension = dimensions.get(id);
    for (const reference of [
      ...full.archive.get(id)!.premises,
      ...(explanatory.get(id) ?? []),
      ...(dimension?.equality ? [dimension.equality] : []),
    ])
      if (!selected.has(reference.app)) required.set(sectionEvidenceKey(reference), reference);
    const application = full.archive.get(id)!;
    if (!dimension && application.binding.kind === 'source.admit') {
      const source = { source: application.binding.source, claim: original.snapshot.sources[application.binding.source].claim };
      sources.set(stableKey(source), source);
    }
    if (dimension) {
      const source = { source: dimension.source, claim: dimension.axis };
      sources.set(stableKey(source), source);
    }
  }
  const model: NativeSectionRuleObligations = {
    ...full,
    order,
    required: [...internal, selectedOutput],
    extra: [],
    active,
    dimensions,
    explanatory,
    sourceConsequences: new Map([...full.sourceConsequences].filter(([id]) => selected.has(id))),
    orderedPremiseRoles: order.reduce((sum, id) => sum + full.archive.get(id)!.premises.length, 0),
  };
  return {
    selection: Object.freeze({
      program,
      ...(publication ? { publication } : {}),
      ...immutable({ applications, selectedOutput, activeOutputs }),
    }),
    parentNames: parent?.evidence.names ?? {},
    original,
    model,
    requiredRefs: immutable([...required.values()]),
    requiredSources: immutable([...sources.values()]),
  };
}
function refused(error: unknown, meter: NativeSectionPublicationMeter) {
  return {
    status:
      error instanceof NativeSectionPublicationError && error.kind === 'incomplete'
        ? ('incomplete' as const)
        : ('unsupported-schema' as const),
    reason: error instanceof Error ? error.message : String(error),
    stats: meter.stats(),
  };
}
function finalCurrent(frame: ActionFrame, meter: NativeSectionPublicationMeter, locale: 'ru' | 'en'): void {
  assertHelpers();
  requireAction(readCurrent(frame.selection.program, meter.checkpoint) === frame.original, 'the native action program changed');
  if (frame.selection.publication) {
    const publication = frame.selection.publication;
    const parent =
      publication.profile === 'checked-constructed-section-publication-v1'
        ? constructedSectionPublicationView(publication)
        : nativeSectionPublicationView(publication);
    requireAction(parent.program === frame.selection.program && parent.locale === locale, 'the action parent publication changed');
  }
  assertHelpers();
  requireAction(appLocale() === locale, 'the native action locale changed');
}

export function nativeSectionRuleActionRequirements(
  selection: NativeSectionRuleActionSelection,
  options: NativeSectionPublicationOptions = {},
): NativeSectionRuleActionRequirements {
  const meter = actionMeter(options);
  try {
    const locale = appLocale(),
      frame = deriveAction(selection, meter);
    const result = immutable({
      status: 'supported' as const,
      applications: frame.selection.applications,
      selectedOutput: frame.selection.selectedOutput,
      activeOutputs: frame.selection.activeOutputs,
      requiredRefs: frame.requiredRefs,
      requiredSources: frame.requiredSources,
    });
    meter.artifact(stableKey(result));
    finalCurrent(frame, meter, locale);
    return { ...result, stats: meter.stats() };
  } catch (error) {
    return refused(error, meter);
  }
}

/** Compare the bounded original source shape without reading an untrusted accessor. */
function sameBoundaryData(actual: unknown, expected: unknown): boolean {
  if (!expected || typeof expected !== 'object') return actual === expected;
  if (!actual || typeof actual !== 'object' || Object.getPrototypeOf(actual) !== Object.getPrototypeOf(expected)) return false;
  const keys = Reflect.ownKeys(expected);
  if (Reflect.ownKeys(actual).length !== keys.length) return false;
  return keys.every((key) => {
    const descriptor = Object.getOwnPropertyDescriptor(actual, key);
    return descriptor && 'value' in descriptor && sameBoundaryData(descriptor.value, Reflect.get(expected, key));
  });
}

function assertBoundary(request: NativeSectionRuleActionRequest, frame: ActionFrame): void {
  const refs = dataArray(dataField(request, 'knownBoundary'), NATIVE_SECTION_PUBLICATION_LIMITS.orderedRoles).map(captureReference),
    actual = new Set(refs.map(sectionEvidenceKey)),
    expected = new Set(frame.requiredRefs.map(sectionEvidenceKey));
  requireAction(
    actual.size === refs.length && actual.size === expected.size && [...actual].every((key) => expected.has(key)),
    'the exact conditional reference boundary is missing or changed',
  );
  const sources = dataArray(dataField(request, 'knownSources'), 3);
  const sourceKeys = new Set<string>();
  for (const source of sources) {
    const id = dataField(source, 'source'),
      claim = dataField(source, 'claim'),
      required = frame.requiredSources.find((entry) => entry.source === id);
    requireAction(required && Reflect.ownKeys(source as object).length === 2, 'a conditional source dimension is foreign');
    requireAction(sameBoundaryData(claim, required.claim), 'a conditional source dimension changed');
    sourceKeys.add(stableKey(required));
  }
  requireAction(
    sourceKeys.size === sources.length && sourceKeys.size === frame.requiredSources.length,
    'the exact conditional source boundary is missing',
  );
}

const actions = new WeakMap<AuditedNativeSectionRuleAction, NativeSectionRuleActionView>();
export function presentNativeSectionRuleAction(
  request: NativeSectionRuleActionRequest,
  options: NativeSectionPublicationOptions = {},
): NativeSectionRuleActionResult {
  const meter = actionMeter(options);
  try {
    const locale = appLocale(),
      frame = deriveAction(request, meter);
    assertBoundary(request, frame);
    const selected = new Set(frame.model.order),
      renderingModel: NativeSectionRuleObligations = {
        ...frame.model,
        dependencies: new Map(
          frame.model.order.map((id) => [id, new Set([...frame.model.dependencies.get(id)!].filter((parent) => selected.has(parent)))]),
        ),
      };
    const rendered = nativeSectionRuleTaskOrder(
      renderNativeSectionRuleFrame(
        renderingModel,
        createSectionRuleFragment(frame.original.snapshot, frame.original.proof),
        frame.parentNames,
        meter,
        new Set(frame.requiredRefs.flatMap((reference) => claimPoints(frame.original.snapshot, frame.model.output(reference)))),
      ),
      frame.original.input,
    );
    const readback = readNativeSectionRuleFrame(
      {
        snapshot: frame.original.snapshot,
        proof: frame.original.proof,
        solution: { steps: [...rendered.rendered.steps], answerTex: '' },
        rendered: rendered.rendered,
        locale,
        meter,
        rulePlan: rendered.plan,
      },
      frame.model,
      { external: new Set(frame.requiredRefs.map(sectionEvidenceKey)), root: frame.selection.selectedOutput },
    );
    const allowed = new Set(frame.model.required.map(sectionEvidenceKey));
    requireAction(
      readback.coverage.missing.length === 0 &&
        readback.coverage.direct === readback.coverage.required &&
        readback.extraExplanationRefs.every((reference) => !selected.has(reference.app) || allowed.has(sectionEvidenceKey(reference))),
      'a conditional action prints an unselected output or omits an active output',
    );
    const payload = actionPayload(frame, rendered);
    meter.artifact(stableKey(payload));
    const view = Object.freeze({
      program: frame.selection.program,
      ...(frame.selection.publication ? { publication: frame.selection.publication } : {}),
      ...immutable(payload),
    });
    finalCurrent(frame, meter, locale);
    const action = Object.freeze({ profile: 'audited-native-section-rule-action-v1' }) as AuditedNativeSectionRuleAction;
    actions.set(action, view);
    return { status: 'audited', action, stats: meter.stats() };
  } catch (error) {
    return refused(error, meter);
  }
}

/** Project only addressed rows from the already independently read artifact. */
function actionPayload(frame: ActionFrame, rendering: NativeSectionRuleRendering): Omit<NativeSectionRuleActionView, 'program'> {
  const nodes = rendering.plan.blocks.flatMap((block, at) =>
    block.applications.map((node) => ({ node, step: rendering.rendered.steps[at] })),
  );
  const matched = new Set<string>();
  const rows = (predicate: (node: NativeSectionRuleFragment) => boolean) => {
    const found = nodes.filter(({ node }) => predicate(node));
    requireAction(found.length > 0, 'an audited fact has no addressed printed rows');
    found.forEach(({ node }) => matched.add(node.id));
    return {
      formulas: found.flatMap(({ node }) => node.lines),
      cues: [...new Map(found.flatMap(({ step }) => step.cues).map((cue) => [stableKey(cue), cue])).values()],
    };
  };
  const premises = frame.requiredRefs.map((reference) => ({
    reference,
    ...rows((node) => {
      const app = frame.model.archive.get(node.owner)!,
        role = /^(premise|explanation)-(\d+)$/.exec(node.role);
      const expected = role
        ? role[1] === 'premise'
          ? app.premises[Number(role[2])]
          : frame.model.explanatory.get(app.id)?.[Number(role[2])]
        : node.role === 'edge-transfer'
          ? frame.model.dimensions.get(app.id)?.equality
          : undefined;
      return !!expected && sectionEvidenceKey(expected) === sectionEvidenceKey(reference);
    }),
  }));
  const sourcePremises = frame.requiredSources.map((source) => ({
    ...source,
    ...rows(
      (node) =>
        (node.role === 'original-dimension' && frame.model.dimensions.get(node.owner)?.source === source.source) ||
        (node.role === 'output-0' &&
          (() => {
            const app = frame.model.archive.get(node.owner)!;
            return app.binding.kind === 'source.admit' && app.binding.source === source.source && !frame.model.dimensions.has(app.id);
          })()),
    ),
  }));
  const explanationRows = nodes.filter(({ node }) => !matched.has(node.id)).flatMap(({ node }) => node.lines);
  const produced = frame.selection.activeOutputs.map((reference) => ({
    reference,
    ...rows((node) => node.owner === reference.app && node.role === 'output-' + reference.output),
  }));
  requireAction(explanationRows.length > 0, 'an action has no displayed deduction');
  const steps = rendering.rendered.steps;
  return {
    applications: frame.selection.applications,
    selectedOutput: frame.selection.selectedOutput,
    activeOutputs: frame.selection.activeOutputs,
    requiredRefs: frame.requiredRefs,
    requiredSources: frame.requiredSources,
    premises,
    produced,
    sourcePremises,
    locale: appLocale(),
    language: frame.original.language,
    quantity: frame.original.quantity,
    explanation: {
      title: steps.at(-1)!.title,
      formulas: explanationRows,
      note: [...new Set(steps.map((step) => step.note))].join(' '),
      cues: [...new Map(steps.flatMap((step) => step.cues).map((cue) => [stableKey(cue), cue])).values()],
    },
  };
}

/** Only the original in-memory receipt is accepted; an observation never reuses its issuing job's deadline. */
export function nativeSectionRuleActionView(
  action: AuditedNativeSectionRuleAction,
  options: Pick<NativeSectionPublicationOptions, 'checkpoint'> = {},
): NativeSectionRuleActionView {
  const view = actions.get(action);
  if (!view) throw Error('Unknown audited native section rule action');
  assertHelpers();
  const checkpoint = checkpointOptions(options);
  readCurrent(view.program, () => {
    assertHelpers();
    if (checkpoint && !checkpoint()) throw new NativeSectionPublicationError('incomplete', 'the current action observation stopped');
    assertHelpers();
  });
  assertHelpers();
  if (view.publication) {
    const parent =
      view.publication.profile === 'checked-constructed-section-publication-v1'
        ? constructedSectionPublicationView(view.publication)
        : nativeSectionPublicationView(view.publication);
    requireAction(parent.program === view.program && parent.locale === view.locale, 'the action parent publication changed');
  }
  if (appLocale() !== view.locale) throw Error('Audited native section rule action locale changed');
  return view;
}
