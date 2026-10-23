import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { witnessCues } from '../templates/witnesses';
import { nativeSectionRuleNaming } from './nativeSectionRuleRender';
import { displayName } from '../../math/format';
import type { MeasureScale } from '../../math/dimension';
import { radFromInt } from '../../math/rad';
import { immutable, stableKey } from '../claim/identity';
import { centralBoxSectionAreaPlanner } from './centralBoxAreaStrategies';
import {
  centralBoxDeclaredSnapshot,
  centralBoxInput,
  centralBoxMetricFanRecipes,
  executeDeclaredSectionRecipe,
} from './centralBoxAreaStrategies.testSupport';
import { checkConstructedSectionProgram, constructedSectionProgramView } from './constructedSectionProgram';
import {
  constructedSectionPublicationView,
  nativeSectionPublicationView,
  publishConstructedSectionProgram,
  publishNativeSectionProgram,
  type NativeSectionPublication,
} from './finalize';
import type { CheckedSectionProgram } from './nativeSectionProgram';
import { auditNativeSectionRuleArtifact } from './nativeSectionRuleAudit';
import type { SectionArtifactInput } from './sectionPublicationTypes';
import {
  nativeSectionRuleActionRequirements,
  presentNativeSectionRuleAction,
  nativeSectionRuleActionView,
} from './nativeSectionRuleAction';
import { NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';
import { NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE } from './nativeMidpointSectionFrame';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';

afterEach(() => setAppLocale('ru'));
function fixture(fan?: number) {
  const input = { ...centralBoxInput(), method: 'synthetic' as const, scale: { kind: 'plain' as const } };
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const recipe = fan === undefined ? centralBoxSectionAreaPlanner(source)[0] : centralBoxMetricFanRecipes(input)[fan];
  const { snapshot, context } = centralBoxDeclaredSnapshot(input, recipe);
  const execution = executeDeclaredSectionRecipe(snapshot, context, recipe, { work: 200_000, applications: 256, demands: 512 });
  const task: PreparedSectionTask = immutable({
    status: 'ready',
    input,
    question: source.question,
    context,
    capability: source.capability,
    plans: [{ recipe, snapshot, limits: { goalCorners: 3, auxiliaries: 1 } }],
  });
  const checked = checkConstructedSectionProgram({
    task,
    candidate: { root: execution.proof.root, applications: execution.proof.applications.map((app) => app.id) },
    store: Object.fromEntries(execution.proof.applications.map((app) => [app.id, app])),
  });
  if (checked.status !== 'checked') throw Error(checked.reason);
  return { program: checked.program, frame: constructedSectionProgramView(checked.program), execution };
}

describe('named constructed section publication', () => {
  let carrier: ReturnType<typeof fixture>;
  beforeAll(() => {
    carrier = fixture();
  }, 30_000);
  it('publishes the actual carrier and six vertex fans in both locales through the same strict public tail', () => {
    const fixtures = [carrier, ...Array.from({ length: 6 }, (_, fan) => fixture(fan))];
    for (const [index, f] of fixtures.entries())
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const result = (() => {
          try {
            return publishConstructedSectionProgram(f.program);
          } catch (error) {
            throw Error(`${index}/${locale}: ${error instanceof Error ? error.message : String(error)}`);
          }
        })();
        if (result.status !== 'published') throw Error(`${index}/${locale}: ${result.reason}`);
        const view = constructedSectionPublicationView(result.publication);
        expect(view.program).toBe(f.program);
        expect(view.language).toBe('full-cooutput-ancestor-v1');
        expect(view.evidence.replayLanguage).toBe(view.language);
        expect(view.evidence.proof.applications).toEqual(f.frame.proof.applications);
        expect(view.evidence.proof.root).toEqual(f.frame.proof.root);
        expect(view.evidence.snapshot!.points).toEqual(f.frame.snapshot.points);
        const root = f.frame.proof.applications.find((app) => app.id === f.frame.proof.root.app)!.outputs[f.frame.proof.root.output];
        expect(root).toMatchObject({ kind: 'section-area-sq', value: radFromInt(2106) });
        expect(view.solution.answerTex).toBe('S = 9\\sqrt{26}');
        const audit = auditNativeSectionRuleArtifact({
          snapshot: f.frame.snapshot,
          proof: f.frame.proof,
          solution: view.solution,
          rendered: { names: view.evidence.names!, diagnostics: view.evidence.blocks },
          rulePlan: view.renderPlan,
          sourceContext: { sourceProfile: NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE, task: f.frame.task },
          profile: NATIVE_SECTION_RULE_PROFILE,
          locale,
        });
        expect(audit, `${index}/${locale}`).toMatchObject({ ok: true, strictComplete: true });
        if (!audit.ok) throw Error(audit.reason);
        expect(audit.coverage.direct).toBe(audit.coverage.required);
        expect(audit.derivation.gaps).toEqual([]);
        expect(Object.isFrozen(view.renderPlan)).toBe(true);
        expect(f.execution.pending).toEqual([]);
      }
  }, 60_000);
  it('retains fresh constructed source coefficients through every quantity and parent-bound conditional action', () => {
    const scales: readonly MeasureScale[] = [
      { kind: 'plain' },
      { kind: 'symbol', symbol: 'a' },
      ...(['mm', 'cm', 'dm', 'm'] as const).map((unit) => ({ kind: 'unit' as const, unit })),
    ];
    for (const scale of scales) {
      const input = { ...carrier.frame.input, scale };
      const source = prepareSectionSource(input, 'section');
      if (source.status !== 'ready') throw Error(source.reason);
      const task = immutable({
        ...carrier.frame.task,
        input,
        question: source.question,
        context: source.context,
        capability: source.capability,
      });
      const checked = checkConstructedSectionProgram({ task, candidate: carrier.frame.candidate, store: carrier.frame.store });
      if (checked.status !== 'checked') throw Error(checked.reason);
      const frame = constructedSectionProgramView(checked.program);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const result = publishConstructedSectionProgram(checked.program);
        if (result.status !== 'published') throw Error(result.reason);
        const view = constructedSectionPublicationView(result.publication);
        expect(view.evidence.proof.root).toEqual(carrier.frame.proof.root);
        const goal = frame.proof.applications.find((app) => app.id === frame.proof.root.app)!;
        const area = goal.premises.find(
          (reference) =>
            frame.proof.applications.find((app) => app.id === reference.app)!.outputs[reference.output].kind === 'polygon-area-sq',
        )!;
        const selection = {
          program: checked.program,
          publication: result.publication,
          applications: [area.app, goal.id],
          selectedOutput: frame.proof.root,
          activeOutputs: [frame.proof.root],
        };
        const requirements = nativeSectionRuleActionRequirements(selection);
        if (requirements.status !== 'supported') throw Error(requirements.reason);
        const action = presentNativeSectionRuleAction({
          ...selection,
          knownBoundary: requirements.requiredRefs,
          knownSources: requirements.requiredSources,
        });
        if (action.status !== 'audited') throw Error(action.reason);
        const selected = nativeSectionRuleActionView(action.action);
        expect(selected.publication).toBe(result.publication);
        expect(selected.quantity).toEqual(frame.quantity);
        expect(selected.language).toBe('full-cooutput-ancestor-v1');
        expect(nativeSectionRuleActionRequirements({ ...selection, publication: undefined }).status).toBe('unsupported-schema');
      }
    }
  }, 60_000);
  it('keeps native and constructed handles distinct and rejects copied publication capabilities', () => {
    expect(() => publishNativeSectionProgram(carrier.program as unknown as CheckedSectionProgram)).toThrow('Unknown checked');
    const result = publishConstructedSectionProgram(carrier.program);
    if (result.status !== 'published') throw Error(result.reason);
    expect(() => constructedSectionPublicationView({ ...result.publication })).toThrow('Unknown checked');
    expect(() => nativeSectionPublicationView(result.publication as unknown as NativeSectionPublication)).toThrow('Unknown checked');
    setAppLocale('en');
    expect(() => constructedSectionPublicationView(result.publication)).toThrow('locale changed');
  });
  it('rejects changed current names, missing introductions and a missing extreme-vertex lemma', () => {
    const result = publishConstructedSectionProgram(carrier.program);
    if (result.status !== 'published') throw Error(result.reason);
    const view = constructedSectionPublicationView(result.publication);
    const artifact: SectionArtifactInput = {
      snapshot: carrier.frame.snapshot,
      proof: carrier.frame.proof,
      solution: view.solution,
      rendered: { names: view.evidence.names!, diagnostics: view.evidence.blocks },
      rulePlan: view.renderPlan,
      sourceContext: { sourceProfile: NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE, task: carrier.frame.task },
      profile: NATIVE_SECTION_RULE_PROFILE,
      locale: 'ru' as const,
    };
    const firstAuxiliary = Object.keys(carrier.frame.snapshot.points).find(
      (id) => carrier.frame.snapshot.points[id].origin === 'auxiliary',
    )!;
    expect(
      auditNativeSectionRuleArtifact({
        ...artifact,
        rendered: { ...artifact.rendered, names: { ...artifact.rendered.names, [firstAuxiliary]: 'Z9' } },
      }).ok,
    ).toBe(false);
    const early = view.solution.steps.find((step) => !step.defines && !step.definedPoints?.length)!;
    const later = Object.keys(carrier.frame.snapshot.points).find((id) => carrier.frame.snapshot.points[id].origin === 'auxiliary')!;
    const at = carrier.frame.proof.points[later];
    const cueMutation = {
      ...artifact,
      solution: {
        ...view.solution,
        steps: view.solution.steps.map((step) =>
          step.id === early.id
            ? {
                ...step,
                cues: [...step.cues, { kind: 'point' as const, at, label: displayName(view.evidence.names![later]), color: 'a' as const }],
              }
            : step,
        ),
      },
    };
    expect(auditNativeSectionRuleArtifact(cueMutation).ok).toBe(false);
    const nativeAt = carrier.frame.proof.points.A;
    const segmentMutation = {
      ...artifact,
      solution: {
        ...view.solution,
        steps: view.solution.steps.map((step) =>
          step.id === early.id
            ? { ...step, cues: [...step.cues, { kind: 'segment' as const, from: nativeAt, to: at, color: 'a' as const }] }
            : step,
        ),
      },
    };
    expect(auditNativeSectionRuleArtifact(segmentMutation).ok).toBe(false);

    const lemma = view.renderPlan.blocks.flatMap((block) => block.applications).find((node) => node.role === 'source-noncollinear');
    expect(lemma).toBeDefined();
    const plan = {
      ...view.renderPlan,
      blocks: view.renderPlan.blocks.map((block) => ({
        ...block,
        applications: block.applications.filter((node) => node.id !== lemma!.id),
      })),
    };
    expect(stableKey(plan)).not.toBe(stableKey(view.renderPlan));
    expect(auditNativeSectionRuleArtifact({ ...artifact, rulePlan: plan }).ok).toBe(false);
    const midpoint = carrier.frame.proof.applications.find((app) => app.rule === 'parallel.midpoint-transfer')!;
    const addressed = view.renderPlan.blocks.flatMap((block) => block.applications.map((node) => ({ block, node })));
    const delayed = addressed.find(({ node }) => node.owner === midpoint.id && node.role === 'source-noncollinear')!;
    const remaining = addressed.filter((entry) => entry !== delayed);
    const after = Math.max(...remaining.flatMap(({ node }, index) => (node.owner === midpoint.id ? [index] : [])));
    remaining.splice(after + 1, 0, delayed);
    const naming = nativeSectionRuleNaming(carrier.frame.snapshot, carrier.frame.proof, view.evidence.names!);
    const ownerLast = new Map(remaining.map(({ node }) => [node.owner, node.id]));
    const splitBlocks = remaining.map(({ block, node }, index) => ({
      ...block,
      id: 'literal-mutation:' + index,
      applications: [node],
      grouped: undefined,
      defines: node.introduces[0],
      dependsOn: index ? ['literal-mutation:' + (index - 1)] : [],
    }));
    const splitSteps = splitBlocks.map((block) => {
      const node = block.applications[0];
      return {
        id: block.id,
        title: node.title,
        lines: [...node.lines],
        note: node.note,
        dependsOn: block.dependsOn,
        cues: witnessCues(carrier.frame.snapshot, naming, node.witnesses),
        ...(node.introduces.length ? { defines: displayName(view.evidence.names![node.introduces[0]]) } : {}),
      };
    });
    const delayedLemma = {
      ...artifact,
      rulePlan: { ...view.renderPlan, blocks: splitBlocks },
      solution: { ...view.solution, steps: splitSteps },
      rendered: {
        ...artifact.rendered,
        diagnostics: Object.fromEntries(
          splitBlocks.map((block) => [
            block.id,
            ownerLast.get(block.applications[0].owner) === block.applications[0].id ? [block.applications[0].owner] : [],
          ]),
        ),
      },
    };
    expect(auditNativeSectionRuleArtifact(delayedLemma)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('native-vertex noncollinearity follows its conclusion'),
    });
    const stage = view.solution.steps.find((step) => step.defines || step.definedPoints?.length)!;
    expect(stage).toBeDefined();
    expect(
      auditNativeSectionRuleArtifact({
        ...artifact,
        solution: {
          ...view.solution,
          steps: view.solution.steps.map((step) => (step.id === stage.id ? { ...step, defines: undefined, definedPoints: [] } : step)),
        },
      }).ok,
    ).toBe(false);
  });
});
