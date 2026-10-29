import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { v3int } from '../../math/vec3';
import {
  admitExplanationProfile,
  explanationProfileRequest,
  EXPLANATION_PROFILE_RULES,
  renderExplanationProfile,
  type AdmittedExplanationProfile,
} from './explanationProfile';
import { auditExplanationProfile } from './explanationProfileAudit';
import { EXPLANATION_PROFILE_SPEC } from './explanationProfileObligations';
import type { ExplanationProfileArtifact } from './explanationProfileRender';
import { stableKey } from './identity';
import { checkSchoolPresentation, prepareSchoolPresentation } from './schoolPresentation';
import { auditPublishedSolution, inspectPrintedProof, retainedEvidence } from './presentationFinalize';
import type { Solution } from '../types';
import type { CheckedSchoolPresentation, SchoolPresentation } from './schoolPresentationTypes';
import type { Application } from './types';
import { explanationProfileFixture as fixture, explanationProfileRequestFixture as requestFixture } from './explanationProfile.testSupport';
import * as replayModule from './replay';
import * as presentationModule from './schoolPresentation';
import * as graphModule from './renderGraph';
import { renderCheckedExplanationProfile } from './explanationProfileRender';

afterEach(() => setAppLocale('ru'));

const submitted = (admission: AdmittedExplanationProfile): SchoolPresentation =>
  structuredClone({
    explanationProfile: admission.profile,
    mode: admission.presentation.mode,
    expandOwners: admission.presentation.expandOwners,
    nodes: admission.presentation.nodes,
  });
const ownerStep = (printed: ExplanationProfileArtifact, app: Application) =>
  printed.steps.find((step) => printed.diagnostics[step.id].includes(app.id))!;
function mutate(
  printed: ExplanationProfileArtifact,
  change: (copy: { -readonly [K in keyof ExplanationProfileArtifact]: ExplanationProfileArtifact[K] }) => void,
) {
  const copy = structuredClone(printed);
  change(copy);
  return copy;
}

function expectImmutableData(value: unknown, seen = new Set<object>()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(value).not.toBeInstanceOf(Map);
  expect(value).not.toBeInstanceOf(Set);
  expect(Object.isFrozen(value)).toBe(true);
  Object.values(value).forEach((child) => expectImmutableData(child, seen));
}

describe('bounded opt-in explanation profile', () => {
  it('keeps existing scalar presentation and product policy opt-in', () => {
    const f = fixture({ mode: 'scalar' });
    const ordinary = prepareSchoolPresentation(f.request.snapshot, f.admission.presentation.proof, EXPLANATION_PROFILE_RULES);
    expect(ordinary.explanationProfile).toBeUndefined();
    expect(ordinary.nodes.every((node) => !node.explanation)).toBe(true);
    expect(f.admission.publication).toBe('independent-final-artifact-check-required');
    expect(EXPLANATION_PROFILE_SPEC.totality).toBe('not-claimed');
    expect(() => renderExplanationProfile({ ...f.admission })).toThrow('admission has not been checked');
  });

  it('owns its checked frame despite public map corruption and never rebuilds it while rendering', () => {
    for (const mode of ['scalar', 'distance'] as const) {
      const f = fixture({ mode });
      const view = f.admission.presentation;
      expect(view.kind).toBe('explanation-profile-diagnostics');
      const maps = Object.entries(view).filter(([, value]) => value instanceof Map) as [string, Map<string, unknown>][];
      expect(maps.map(([key]) => key).sort()).toEqual([
        'aliases',
        'completion',
        'coverage',
        'introductions',
        'metadata',
        'owners',
        'results',
        'scalars',
        'signatures',
        'symbols',
      ]);
      for (const value of [view.root, view.proof, view.nodes, view.expandOwners, explanationProfileRequest(f.admission)])
        expectImmutableData(value);
      for (const [, map] of maps) for (const value of map.values()) expectImmutableData(value);
      expect(Object.isFrozen(view)).toBe(true);
      expect(Reflect.set(view, 'rootCompletion', 'foreign')).toBe(false);
      expect(Reflect.set(view.proof.applications[0].binding, 'kind', 'foreign')).toBe(false);
      const result = [...view.results.values()][0];
      expect(result).toBeDefined();
      expect(Reflect.set(result, 'quantity', 'scalar')).toBe(false);
      const metadata = [...view.metadata.values()][0];
      expect(() => (metadata.dependencies as string[]).push('foreign')).toThrow();
      const untrusted = view as unknown as CheckedSchoolPresentation;
      const forgedChecker = { ...view, kind: 'checked-school-presentation' } as CheckedSchoolPresentation;
      for (const unchecked of [untrusted, forgedChecker])
        expect(() => presentationModule.schoolPresentationGraph(unchecked)).toThrow('presentation has not been checked');
      expect(() => renderCheckedExplanationProfile(f.request.snapshot, untrusted, null as never, null as never)).toThrow(
        'presentation has not been checked',
      );
      const baseline = new Map(
        (['ru', 'en'] as const).map((locale) => {
          setAppLocale(locale);
          const artifact = renderExplanationProfile(f.admission);
          expectImmutableData(artifact);
          return [locale, artifact] as const;
        }),
      );
      for (const [, map] of maps) {
        Map.prototype.clear.call(map);
        Map.prototype.set.call(map, 'foreign', { untrusted: true });
        expect(map.size).toBe(1);
      }
      const replay = vi.spyOn(replayModule, 'replay');
      const prepare = vi.spyOn(presentationModule, 'prepareSchoolPresentation');
      const build = vi.spyOn(graphModule, 'buildGraphRenderPlan');
      try {
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          for (let repeat = 0; repeat < 2; repeat++) expect(renderExplanationProfile(f.admission)).toEqual(baseline.get(locale));
        }
        expect(replay).not.toHaveBeenCalled();
        expect(prepare).not.toHaveBeenCalled();
        expect(build).not.toHaveBeenCalled();
      } finally {
        replay.mockRestore();
        prepare.mockRestore();
        build.mockRestore();
      }
      for (const locale of ['ru', 'en'] as const)
        expect(auditExplanationProfile(f.request, baseline.get(locale)!)).toMatchObject({ ok: true });
      for (const foreign of [{ ...f.admission }, Object.freeze({ ...f.admission, presentation: { ...view } })]) {
        expect(() => renderExplanationProfile(foreign)).toThrow('admission has not been checked');
        expect(() => explanationProfileRequest(foreign)).toThrow('admission has not been checked');
      }
    }
  });

  it('rejects render-plan failures during admission and retains a validated frozen singleton plan', () => {
    const f = requestFixture({ mode: 'scalar' });
    const build = vi.spyOn(graphModule, 'buildGraphRenderPlan');
    try {
      build.mockImplementationOnce(() => {
        throw Error('Proof renderer: duplicate semantic block ID');
      });
      expect(admitExplanationProfile(f.request)).toMatchObject({
        ok: false,
        status: 'not-admitted',
        stage: 'profile',
        reason: 'Proof renderer: duplicate semantic block ID',
      });
      const admitted = admitExplanationProfile(f.request);
      expect(admitted.ok).toBe(true);
      const plan = build.mock.results[1].value;
      expectImmutableData(plan);
      expect(plan.blocks).toHaveLength(4);
      const graph = build.mock.calls[1][0];
      expect(() => graphModule.validateGraphRenderPlan(graph, plan)).not.toThrow();
      if (!admitted.ok) throw Error(admitted.reason);
      expect(() => renderExplanationProfile(admitted)).not.toThrow();
      expect(build).toHaveBeenCalledTimes(2);
    } finally {
      build.mockRestore();
    }
  });

  it('renders and independently audits both declared compositions in both languages', () => {
    for (const mode of ['scalar', 'distance'] as const) {
      const f = fixture({ mode });
      const before = stableKey(f.request);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const printed = renderExplanationProfile(f.admission);
        const audit = auditExplanationProfile(f.request, structuredClone(printed));
        expect(audit, audit.ok ? '' : audit.reason).toMatchObject({ ok: true, publication: 'checked-artifact-only' });
        if (!audit.ok) throw Error(audit.reason);
        expect(audit.coverage.conclusions.checked).toBe(audit.coverage.conclusions.required);
        expect(audit.coverage.qualitative.checked).toBe(audit.coverage.qualitative.required);
        expect(audit.coverage.witnesses.checked).toBe(audit.coverage.witnesses.required);
        expect(audit.coverage.equations.unread).toBe(0);
        expect(printed.answerTex).toBe(mode === 'scalar' ? '5' : '12');
        expect(audit.derivation.gaps).toEqual([]);
        expect(printed.steps.every((step) => step.lines.length <= 9)).toBe(true);
      }
      expect(stableKey(f.request)).toBe(before);
    }
  });

  it('sweeps native endpoint orientation, criterion order, authored names and distinct integer dimensions', () => {
    for (const [a, b, c] of [
      [2, 3, 4],
      [3, 3, 3],
      [3, 4, 12],
    ])
      for (const reverse of [false, true])
        for (const swap of [false, true]) {
          const f = fixture({ a, b, c, reverse, swap, rename: reverse });
          for (const locale of ['ru', 'en'] as const) {
            setAppLocale(locale);
            const audit = auditExplanationProfile(f.request, renderExplanationProfile(f.admission));
            expect(audit, audit.ok ? '' : audit.reason).toMatchObject({ ok: true });
          }
        }
  });

  it('rejects used plane labels duplicated anywhere in the original registry without banning geometric aliases', () => {
    for (const reverse of [false, true]) {
      const duplicate = requestFixture({
        reverse,
        planes: {
          alias: {
            triple: reverse ? ['A', 'B', 'C'] : ['C', 'B', 'A'],
            displayOrder: reverse ? ['C', 'B', 'A'] : ['A', 'B', 'C'],
          },
        },
      });
      expect(admitExplanationProfile(duplicate.request)).toMatchObject({
        ok: false,
        status: 'not-admitted',
        stage: 'profile',
        reason: 'Explanation profile: ambiguous printed plane label',
      });
      const distinct = fixture({
        reverse,
        planes: { alias: { triple: ['A', 'B', 'C'], displayOrder: reverse ? ['A', 'B', 'C'] : ['C', 'B', 'A'] } },
      });
      const unused = fixture({ mode: 'scalar', reverse, planes: { alias: { triple: ['A', 'B', 'C'] } } });
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        for (const admitted of [distinct, unused])
          expect(auditExplanationProfile(admitted.request, renderExplanationProfile(admitted.admission))).toMatchObject({ ok: true });
      }
    }
    expect(EXPLANATION_PROFILE_SPEC.totality).toBe('not-claimed');
  });

  it('derives all consumed definition co-output and ordered premise identities from replay', () => {
    const f = fixture();
    const checked = f.admission.presentation;
    const scalar = fixture({ mode: 'scalar' });
    const box = scalar.admission.presentation.nodes.find((node) => node.explanation?.roles.kind === 'definition.box')!;
    expect(box.explanation!.conclusions).toHaveLength(1);
    expect(scalar.admission.presentation.owners.get(box.owner)!.outputs.length).toBeGreaterThan(1);
    const criterion = checked.nodes.find((node) => node.explanation?.roles.kind === 'perpendicular.two-directions')!;
    expect(criterion.explanation!.premises).toHaveLength(6);
    for (const change of ['carrier', 'premise', 'definition', 'output', 'slot'] as const) {
      const data = submitted(f.admission);
      const index = data.nodes.findIndex((node) => node.id === criterion.id);
      const current = data.nodes[index];
      const explanation = current.explanation!;
      const altered =
        change === 'carrier'
          ? { ...explanation, roles: { ...explanation.roles, plane: 'top' } }
          : change === 'premise'
            ? { ...explanation, premises: [...explanation.premises].reverse() }
            : change === 'definition'
              ? { ...explanation, definitions: explanation.definitions.slice(1) }
              : change === 'output'
                ? { ...explanation, conclusions: box.explanation!.conclusions }
                : { ...explanation, scalars: [{ kind: 'claim-scalar', ref: checked.root, field: 'value' }] };
      const nodes = data.nodes.map((node, i) => (i === index ? { ...node, explanation: altered } : node));
      expect(
        () =>
          checkSchoolPresentation(f.request.snapshot, checked.proof, EXPLANATION_PROFILE_RULES, { ...data, nodes } as SchoolPresentation),
        change,
      ).toThrow();
    }
  });

  it('rejects final-output mutations at an independent boundary, including equal-valued wrong objects', () => {
    const f = fixture({ a: 3, b: 3, c: 3 });
    const criterion = f.apps.find((app) => app.rule === 'perpendicular.two-directions')!;
    const pythagoras = f.apps.find((app) => app.rule === 'metric.pythagoras-converse')!;
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const printed = renderExplanationProfile(f.admission);
      const changes: Record<string, (copy: any) => void> = {
        answer_text: (copy) => {
          copy.answerText = 'An unrelated answer';
        },
        question: (copy) => {
          copy.question = 'An unrelated problem';
        },
        carrier: (copy) => {
          const step = ownerStep(copy, criterion);
          const i = step.lines.findIndex((line: string) => line.includes('(ABC)'));
          step.lines[i] = step.lines[i].replace('(ABC)', '(ABD)');
        },
        prerequisite: (copy) => {
          ownerStep(copy, criterion).dependsOn = [];
        },
        qualitative: (copy) => {
          ownerStep(copy, criterion).lines.pop();
        },
        view: (copy) => {
          ownerStep(copy, criterion).view = { direction: v3int(1, 0, 0), trueShape: false, along: 'an unrelated plane' };
        },
        group: (copy) => {
          ownerStep(copy, criterion).group = { code: 'unrelated', plural: 'An unrelated claim' };
        },
        folded: (copy) => {
          ownerStep(copy, criterion).folded = [{ id: 'unrelated', line: 'AB=AC', sentence: 'An unrelated claim' }];
        },
        cue_role: (copy) => {
          ownerStep(copy, criterion).cues[0].color = 'result';
        },
        cue_field: (copy) => {
          const cue = ownerStep(copy, criterion).cues.find((cue) => cue.kind === 'segment')!;
          cue.dashed = true;
        },
        introduction: (copy) => {
          ownerStep(copy, criterion).defines = 'H';
        },
        point: (copy) => {
          const cue = ownerStep(copy, criterion).cues.find((cue: any) => cue.kind === 'point') as any;
          cue.at = v3int(99, 99, 99);
        },
        segment: (copy) => {
          ownerStep(copy, criterion).cues = ownerStep(copy, criterion).cues.filter((cue: any) => cue.kind !== 'segment');
        },
        plane_label: (copy) => {
          const cue = ownerStep(copy, criterion).cues.find((cue: any) => cue.kind === 'plane') as any;
          cue.label = 'ABD';
        },
        plane_outline: (copy) => {
          const cue = ownerStep(copy, criterion).cues.find((cue: any) => cue.kind === 'plane') as any;
          cue.outline = [v3int(0, 0, 0)];
        },
        plane: (copy) => {
          ownerStep(copy, criterion).cues = ownerStep(copy, criterion).cues.filter((cue: any) => cue.kind !== 'plane');
        },
        operand: (copy) => {
          const step = ownerStep(copy, pythagoras);
          const i = step.lines.findIndex((line: string) => line.includes('+'));
          step.lines[i] = step.lines[i].replace('AB^{2}', 'AD^{2}');
        },
        value: (copy) => {
          const step = ownerStep(copy, pythagoras);
          const i = step.lines.findIndex((line: string) => line.includes('=18='));
          step.lines[i] = step.lines[i].replace('=18=', '=19=');
        },
        localized: (copy) => {
          ownerStep(copy, criterion).note = locale === 'en' ? 'The line is parallel to the plane.' : 'Прямая параллельна плоскости.';
        },
        answer: (copy) => {
          copy.answerTex = '4';
        },
        name: (copy) => {
          copy.names.C = 'B';
        },
        output: (copy) => {
          ownerStep(copy, f.root).lines = ownerStep(copy, f.root).lines.map((line: string) => line.replace('d(D', 'd(C'));
        },
      };
      for (const [name, change] of Object.entries(changes)) {
        const audit = auditExplanationProfile(f.request, mutate(printed, change));
        expect(audit, `${locale}:${name}`).toMatchObject({ ok: false, stage: 'artifact' });
      }
    }
  });

  it('checks exact artifact fields independently of supplementary string observations and the ordinary semantic boundary', () => {
    const f = fixture();
    setAppLocale('en');
    const printed = renderExplanationProfile(f.admission);
    const solution: Solution = {
      question: 'Distance from D to plane ABC',
      method: 'synthetic',
      argument: 'school',
      steps: structuredClone([...printed.steps]),
      answerTex: printed.answerTex,
      cues: [...printed.steps.at(-1)!.cues],
      warnings: [],
    };
    const diagnostics = retainedEvidence(f.admission.presentation.proof, printed, f.request.snapshot);
    expect(inspectPrintedProof(f.admission.presentation.proof, { solution, rendered: printed }, f.request.snapshot).gaps).toEqual([]);
    expect(() => auditPublishedSolution(solution, diagnostics)).toThrow(/lacks its checked semantic explanation/);
    expect(auditExplanationProfile(f.request, { ...printed, steps: solution.steps, answerTex: solution.answerTex })).toMatchObject({
      ok: true,
    });
    const criterion = f.apps.find((app) => app.rule === 'perpendicular.two-directions')!;
    ownerStep({ ...printed, steps: solution.steps }, criterion).note = 'The line is parallel to the plane.';
    expect(inspectPrintedProof(f.admission.presentation.proof, { solution, rendered: printed }, f.request.snapshot).gaps).toEqual([]);
    expect(() => auditPublishedSolution(solution, diagnostics)).toThrow(/lacks its checked semantic explanation/);
    expect(auditExplanationProfile(f.request, { ...printed, steps: solution.steps, answerTex: solution.answerTex })).toMatchObject({
      ok: false,
      status: 'not-publishable',
      stage: 'artifact',
    });
  });

  it('keeps unsupported names, original extra points and larger scalars outside the finite profile', () => {
    expect(() => fixture({ name: 'Alpha' })).toThrow('finite naming grammar');
    expect(() => fixture({ name: 'B' })).toThrow('ambiguous authored name');
    expect(() => fixture({ extraGiven: true })).toThrow('non-native given or constructed points');
    expect(() => fixture({ c: 100 })).toThrow('positive integer-square envelope');
  });

  it('reports a replay cap as inconclusive, never exhausted or an empty admissible domain', () => {
    const f = fixture();
    const limited = {
      ...f.request,
      candidate: {
        ...f.request.candidate,
        applications: Array.from({ length: 33 }, (_, i) => f.request.candidate.applications[i % f.request.candidate.applications.length]),
      },
    };
    expect(admitExplanationProfile(limited)).toMatchObject({
      ok: false,
      status: 'inconclusive',
      stage: 'replay',
      reason: 'Replay input budget',
    });
    expect(auditExplanationProfile(limited, renderExplanationProfile(f.admission))).toMatchObject({
      ok: false,
      status: 'inconclusive',
      stage: 'replay',
    });
  });

  it('preserves original goal, source authority, method and explicit curriculum gates', () => {
    const f = fixture();
    expect(admitExplanationProfile({ ...f.request, goal: { kind: 'distance-sq', point: 'A1', plane: 'base' } })).toMatchObject({
      ok: false,
      stage: 'profile',
    });
    expect(admitExplanationProfile({ ...f.request, context: { ...f.request.context, method: 'volume' } })).toMatchObject({
      ok: false,
      stage: 'replay',
    });
    expect(
      admitExplanationProfile({
        ...f.request,
        context: { ...f.request.context, curriculum: { provenance: 'explicit', chapters: ['foundations', 'planimetry'] } },
      }),
    ).toMatchObject({ ok: false, stage: 'replay' });
    const original = f.request.store[f.root.id];
    const stale = { ...original, introduces: ['H'] };
    expect(admitExplanationProfile({ ...f.request, store: { ...f.request.store, [stale.id]: stale } })).toMatchObject({
      ok: false,
      stage: 'replay',
    });
    const changed = { ...f.request.snapshot, sources: {} };
    expect(admitExplanationProfile({ ...f.request, snapshot: changed })).toMatchObject({ ok: false, stage: 'replay' });
  });
});
