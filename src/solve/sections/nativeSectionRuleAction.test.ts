import { describe, expect, it, vi } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { application, ref } from '../claim/core.testSupport';
import { factKey, immutable, stableKey } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import type { Application, Claim, EvidenceRef, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { structuralSectionTask } from './nativeBoxSectionExplanation.testSupport';
import {
  bundledNativeWorksheet,
  congruenceNativeWorksheet,
  dimensionNativeWorksheet,
  partitionNativeWorksheet,
} from './nativeSectionRulePublication.testSupport';
import { checkNativeSectionProgram, nativeSectionProgramView, type CheckedSectionProgram } from './nativeSectionProgram';
import { inspectNativeSectionRules, NATIVE_SECTION_RULE_SCHEMAS, sectionEvidenceKey } from './nativeSectionRuleObligations';
import type { PreparedSectionTask } from './prepare';
import { SECTION_RULES } from './registry';
import * as renderingModule from './nativeSectionRuleRender';
import * as auditModule from './nativeSectionRuleAudit';
import {
  nativeSectionRuleActionRequirements,
  nativeSectionRuleActionView,
  presentNativeSectionRuleAction,
  type AuditedNativeSectionRuleAction,
  type NativeSectionRuleActionRequest,
  type NativeSectionRuleActionSelection,
} from './nativeSectionRuleAction';

/** Recheck the congruence proposal on the current native seven-plane declaration. */
function nativeCongruenceFixture() {
  const native = dimensionNativeWorksheet('12'),
    original = congruenceNativeWorksheet(),
    figure = native.snapshot.figure;
  if (figure?.kind !== 'box') throw Error('A native box is required');
  const faces = [
    figure.bottom,
    figure.top,
    ...figure.bottom.map((point, at) => [point, figure.bottom[(at + 1) % 4], figure.top[(at + 1) % 4], figure.top[at]]),
  ];
  const aliases = new Map(
    Object.entries(original.snapshot.planes).map(([id, plane]) => {
      if (Object.hasOwn(native.snapshot.planes, id)) return [id, id];
      if (!('triple' in plane)) throw Error('A point-defined face alias is required');
      const face = faces.find((face) => plane.triple.every((point) => face.includes(point)));
      const canonical = Object.entries(native.snapshot.planes).find(
        ([, candidate]) => face && 'triple' in candidate && candidate.triple.every((point) => face.includes(point)),
      );
      if (!canonical) throw Error('A historical face alias has no current native face');
      return [id, canonical[0]];
    }),
  );
  const rewritePlanes = (value: unknown): unknown => {
    if (typeof value === 'string') return aliases.get(value) ?? value;
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(rewritePlanes);
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, rewritePlanes(child)]));
  };
  const originals = new Map(original.proof.applications.map((app) => [app.id, app])),
    rebuilt = new Map<string, Application>(),
    actual = new Map<string, Application>();
  function rewriteReference(reference: EvidenceRef): EvidenceRef {
    const producer = visit(reference.app),
      expected = factKey(rewritePlanes(originals.get(reference.app)!.outputs[reference.output]) as Claim);
    const slot = producer.outputs.findIndex((claim) => factKey(claim) === expected);
    if (slot < 0) throw Error('The current stock bundle lost a required proposed port');
    return ref(producer, slot);
  }
  function visit(id: string): Application {
    const previous = rebuilt.get(id);
    if (previous) return previous;
    const proposal = originals.get(id)!,
      premises = proposal.premises.map(rewriteReference),
      binding = rewritePlanes(proposal.binding) as RuleBinding;
    const rule = SECTION_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(
      native.snapshot,
      binding,
      premises.map((reference) => actual.get(reference.app)!.outputs[reference.output]),
    );
    if (!checked) throw Error('The current native rule refused the congruence proposal: ' + binding.kind);
    const app = application(native.snapshot, binding, premises, checked.outputs, checked.introduces);
    rebuilt.set(id, app);
    actual.set(app.id, app);
    return app;
  }
  const root = rewriteReference(original.proof.root),
    applications = [...actual.values()];
  const proof: ReplayedProof = {
    ...native.proof,
    root,
    applications,
    cost: applications.reduce(
      (sum, app) =>
        sum +
        applicationCost(
          SECTION_RULES.find((rule) => rule.id === app.rule)!,
          app,
          native.proof.context,
        ),
      0,
    ),
  };
  const selected = native.task.plans[0];
  const task = immutable({
    ...native.task,
    plans: [
      {
        ...selected,
        recipe: { ...selected.recipe, ruleIds: [...new Set([...selected.recipe.ruleIds, ...applications.map((app) => app.rule)])].sort() },
      },
    ],
  });
  return { ...native, proof, task };
}

function authenticate(fixture: { readonly snapshot: ProofSnapshot; readonly proof: ReplayedProof; readonly task?: PreparedSectionTask }) {
  const original = structuralSectionTask().task;
  const task =
    fixture.task ??
    immutable({
      ...original,
      plans: [{ ...original.plans[0], snapshot: fixture.snapshot }],
    });
  const result = checkNativeSectionProgram({
    task,
    candidate: { root: fixture.proof.root, applications: fixture.proof.applications.map((app) => app.id) },
    store: Object.fromEntries(fixture.proof.applications.map((app) => [app.id, app])),
  });
  if (result.status !== 'checked') throw Error(result.reason);
  return { program: result.program, frame: nativeSectionProgramView(result.program) };
}
function single(program: CheckedSectionProgram, app: Application, output = 0): NativeSectionRuleActionSelection {
  const selectedOutput = ref(app, output);
  return { program, applications: [app.id], selectedOutput, activeOutputs: [selectedOutput] };
}
function request(selection: NativeSectionRuleActionSelection): NativeSectionRuleActionRequest {
  const result = nativeSectionRuleActionRequirements(selection);
  if (result.status !== 'supported') throw Error(result.reason);
  return { ...selection, knownBoundary: result.requiredRefs, knownSources: result.requiredSources };
}
function audit(selection: NativeSectionRuleActionSelection) {
  const result = presentNativeSectionRuleAction(request(selection));
  if (result.status !== 'audited') throw Error(result.reason);
  return { result, view: nativeSectionRuleActionView(result.action) };
}
function rootMacro(program: CheckedSectionProgram): NativeSectionRuleActionSelection {
  const frame = nativeSectionProgramView(program),
    root = frame.proof.applications.find((app) => app.id === frame.proof.root.app)!;
  const area = root.premises.find(
    (reference) => frame.proof.applications.find((app) => app.id === reference.app)!.outputs[reference.output].kind === 'polygon-area-sq',
  )!;
  return {
    program,
    applications: [area.app, root.id],
    selectedOutput: frame.proof.root,
    activeOutputs: [frame.proof.root],
  };
}

const inLocales = (work: (locale: 'ru' | 'en') => void) => {
  const previous = appLocale();
  try {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      work(locale);
    }
  } finally {
    setAppLocale(previous);
  }
};

describe('conditional native section rule actions', () => {
  it('independently audits one public output of every admitted schema in both locales', () => {
    const representatives = new Map<string, { program: CheckedSectionProgram; app: Application }>();
    for (const fixture of [
      dimensionNativeWorksheet('12'),
      bundledNativeWorksheet(),
      partitionNativeWorksheet('fan'),
      partitionNativeWorksheet('partition'),
      nativeCongruenceFixture(),
    ]) {
      const { program, frame } = authenticate(fixture);
      for (const app of frame.proof.applications) if (!representatives.has(app.rule)) representatives.set(app.rule, { program, app });
    }
    expect([...representatives.keys()].sort()).toEqual([...NATIVE_SECTION_RULE_SCHEMAS].sort());
    inLocales((locale) => {
      for (const [rule, { program, app }] of representatives) {
        const { result, view } = audit(single(program, app));
        expect(view.locale, rule).toBe(locale);
        expect(view.program).toBe(program);
        expect(view.produced.map((entry) => entry.reference)).toEqual([ref(app)]);
        expect(view.explanation.formulas.length, rule).toBeGreaterThan(0);
        expect(view.explanation.note.length, rule).toBeGreaterThan(0);
        expect(view.explanation.cues.length, rule).toBeGreaterThan(0);
        expect(view.premises.map((entry) => entry.reference)).toEqual(view.requiredRefs);
        expect(view.premises.every((entry) => entry.formulas.length > 0 && entry.cues.length > 0)).toBe(true);
        expect(view.produced.every((entry) => entry.formulas.length > 0 && entry.cues.length > 0)).toBe(true);
        expect(result.stats.ruleChecks).toBeGreaterThan(0);
        expect(result.stats.displayFragments).toBeGreaterThan(0);
        expect(result.stats.artifactBytes).toBeGreaterThan(new TextEncoder().encode(stableKey(view.explanation)).byteLength);
        expect(Object.isFrozen(view)).toBe(true);
        expect(Object.isFrozen(view.produced)).toBe(true);
        expect('solution' in view || 'prefix' in view || 'publication' in view).toBe(false);
      }
    });
  });

  it('keeps rectangle, fan and partition area support internal to their actual area-goal macros', () => {
    for (const fixture of [bundledNativeWorksheet(), partitionNativeWorksheet('fan'), partitionNativeWorksheet('partition')]) {
      const { program, frame } = authenticate(fixture),
        selection = rootMacro(program);
      inLocales(() => {
        const { view } = audit(selection);
        expect(view.applications).toEqual(selection.applications);
        expect(view.activeOutputs).toEqual([frame.proof.root]);
        expect(view.produced.map((entry) => entry.reference)).toEqual([frame.proof.root]);
        expect(view.requiredRefs.every((reference) => !selection.applications.includes(reference.app))).toBe(true);
        expect(view.explanation.formulas.some((line) => line.includes('S_{'))).toBe(true);
        expect(view.requiredSources).toEqual([]);
      });
    }
  });

  it('derives canonical source dimensions, retained box equalities and independent noncollinearity as assumptions', () => {
    const { program, frame } = authenticate(dimensionNativeWorksheet('5')),
      obligations = inspectNativeSectionRules(frame.snapshot, frame.proof);
    const dimension = [...obligations.dimensions.values()].find((entry) => entry.equality)!;
    expect(dimension).toBeDefined();
    const source = frame.proof.applications.find((app) => app.id === dimension.owner)!,
      selection = single(program, source),
      sourceRequest = request(selection),
      { view } = audit(selection);
    expect(view.requiredRefs).toEqual([dimension.equality]);
    expect(view.requiredSources).toEqual([{ source: dimension.source, claim: dimension.axis }]);
    expect(view.sourcePremises[0].formulas).toHaveLength(1);
    expect(presentNativeSectionRuleAction({ ...sourceRequest, knownSources: [] }).status).toBe('unsupported-schema');
    expect(presentNativeSectionRuleAction({ ...sourceRequest, knownBoundary: [] }).status).toBe('unsupported-schema');
    const parallelogram = frame.proof.applications.find((app) => app.rule === 'section.parallelogram' && app.premises.length === 1)!,
      required = request(single(program, parallelogram));
    expect(required.knownBoundary.map(sectionEvidenceKey)).toEqual(
      [...parallelogram.premises, ...obligations.explanatory.get(parallelogram.id)!].map(sectionEvidenceKey),
    );
    expect(presentNativeSectionRuleAction({ ...required, knownBoundary: parallelogram.premises }).status).toBe('unsupported-schema');
  });

  it('can explain an explicitly selected unused native cooutput without disclosing its siblings', () => {
    const { program, frame } = authenticate(bundledNativeWorksheet()),
      box = frame.proof.applications.find((app) => app.rule === 'definition.box')!;
    const used = new Set(
      frame.proof.applications.flatMap((app) =>
        app.premises.filter((reference) => reference.app === box.id).map((reference) => reference.output),
      ),
    );
    const slot = box.outputs.findIndex((claim, at) => claim.kind === 'parallel-directions' && !used.has(at));
    expect(slot).toBeGreaterThanOrEqual(0);
    const { view } = audit(single(program, box, slot));
    expect(view.produced.map((entry) => entry.reference)).toEqual([ref(box, slot)]);
    expect(view.explanation.formulas).toHaveLength(1);
    expect(view.explanation.formulas).toEqual(view.produced[0].formulas);
    expect(view.requiredRefs).toEqual([]);
    expect(view.requiredSources).toEqual([]);
  });

  it('refuses copied programs, foreign ports, broadened outputs, unrelated pairs and changed assumption boundaries', () => {
    const { program, frame } = authenticate(bundledNativeWorksheet()),
      app = frame.proof.applications.find((entry) => entry.rule === 'metric.pythagoras')!,
      selection = single(program, app),
      original = request(selection),
      box = frame.proof.applications.find((entry) => entry.rule === 'definition.box')!;
    const changed: NativeSectionRuleActionSelection[] = [
      { ...selection, program: { ...program } },
      { ...selection, applications: ['foreign'] },
      { ...selection, selectedOutput: { ...selection.selectedOutput, fact: 'foreign' } },
      { ...selection, selectedOutput: { ...selection.selectedOutput, output: app.outputs.length } },
      { ...selection, activeOutputs: [selection.selectedOutput, ref(box)] },
      { ...selection, applications: [box.id, app.id] },
      { ...rootMacro(program), applications: [...rootMacro(program).applications].reverse() },
    ];
    for (const candidate of changed) expect(nativeSectionRuleActionRequirements(candidate).status).toBe('unsupported-schema');
    for (const knownBoundary of [[], [...original.knownBoundary, frame.proof.root], [...original.knownBoundary, original.knownBoundary[0]]])
      expect(presentNativeSectionRuleAction({ ...original, knownBoundary }).status).toBe('unsupported-schema');
    const missing = presentNativeSectionRuleAction({ ...original, knownBoundary: [] });
    expect(missing.stats.ruleChecks).toBeGreaterThan(0);
  });

  it('charges failed attempts, obeys tighter shared capacities and forgets the issuing deadline', () => {
    const { program, frame } = authenticate(dimensionNativeWorksheet('5')),
      app = frame.proof.applications.find((entry) => entry.rule === 'metric.pythagoras')!,
      original = request(single(program, app));
    for (const limits of [{ applications: 0 }, { displayFragments: 0 }, { artifactBytes: 0 }]) {
      const result = presentNativeSectionRuleAction(original, { limits });
      expect(result.status).toBe('incomplete');
      if ('displayFragments' in limits) expect(result.stats.ruleChecks).toBeGreaterThan(0);
    }
    const cancelled = presentNativeSectionRuleAction(original, { checkpoint: () => false });
    expect(cancelled.status).toBe('incomplete');
    let expired = false;
    const result = presentNativeSectionRuleAction(original, { checkpoint: () => !expired });
    if (result.status !== 'audited') throw Error(result.reason);
    expired = true;
    expect(nativeSectionRuleActionView(result.action).program).toBe(program);
    expect(() => nativeSectionRuleActionView(result.action, { checkpoint: () => false })).toThrow('observation stopped');
  });

  it('owns selected application identities and authenticates helpers across observation callbacks', () => {
    const { program, frame } = authenticate(dimensionNativeWorksheet('5')),
      app = frame.proof.applications.find((entry) => entry.rule === 'metric.pythagoras')!,
      original = request(single(program, app));
    const root = frame.proof.applications.find((entry) => entry.id === frame.proof.root.app)!,
      rootRequest = request(single(program, root)),
      otherIds = frame.proof.applications
        .filter((entry) => entry.id !== root.id)
        .slice(0, 2)
        .map((entry) => entry.id);
    for (const operation of ['requirements', 'present'] as const) {
      const applications = [root.id];
      let callbacks = 0;
      const options = {
        checkpoint() {
          if (++callbacks === 2) applications.push(...otherIds);
          return true;
        },
      };
      const selected = { ...rootRequest, applications };
      const result =
        operation === 'requirements'
          ? nativeSectionRuleActionRequirements(selected, options)
          : presentNativeSectionRuleAction(selected, options);
      expect(applications).toHaveLength(3);
      if (result.status === 'supported') expect(result.applications).toEqual([root.id]);
      else if (result.status === 'audited') expect(nativeSectionRuleActionView(result.action).applications).toEqual([root.id]);
      else throw Error(result.reason);
    }
    let calls = 0;
    const baseline = presentNativeSectionRuleAction(original, {
      checkpoint: () => {
        calls++;
        return true;
      },
    });
    if (baseline.status !== 'audited') throw Error(baseline.reason);
    for (const replace of [
      () => vi.spyOn(renderingModule, 'renderNativeSectionRuleFrame'),
      () => vi.spyOn(renderingModule, 'nativeSectionRuleTaskOrder'),
      () => vi.spyOn(auditModule, 'readNativeSectionRuleFrame'),
    ]) {
      let current = 0;
      try {
        const result = presentNativeSectionRuleAction(original, {
          checkpoint() {
            if (++current === calls - 1) replace();
            return true;
          },
        });
        expect(result.status).toBe('unsupported-schema');
      } finally {
        vi.restoreAllMocks();
      }
    }
    try {
      expect(() =>
        nativeSectionRuleActionView(baseline.action, {
          checkpoint: () => {
            vi.spyOn(auditModule, 'readNativeSectionRuleFrame');
            return true;
          },
        }),
      ).toThrow('changed');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('rejects accessor data and transported receipts without invoking untrusted fields', () => {
    const { program, frame } = authenticate(dimensionNativeWorksheet('5')),
      app = frame.proof.applications.find((entry) => entry.rule === 'metric.pythagoras')!,
      original = request(single(program, app));
    let reads = 0;
    const bad = Object.defineProperty({ ...original }, 'knownBoundary', {
      get() {
        reads++;
        return original.knownBoundary;
      },
    });
    expect(presentNativeSectionRuleAction(bad).status).toBe('unsupported-schema');
    const output = Object.defineProperty({ ...original.selectedOutput }, 'fact', {
      get() {
        reads++;
        return original.selectedOutput.fact;
      },
    });
    expect(nativeSectionRuleActionRequirements({ ...original, selectedOutput: output }).status).toBe('unsupported-schema');
    expect(reads).toBe(0);
    const { result } = audit(single(program, app));
    expect(() => nativeSectionRuleActionView({ ...result.action })).toThrow('Unknown audited');
    expect(() =>
      nativeSectionRuleActionView({ profile: 'audited-native-section-rule-action-v1' } as AuditedNativeSectionRuleAction),
    ).toThrow('Unknown audited');
    const previous = appLocale();
    try {
      setAppLocale(previous === 'en' ? 'ru' : 'en');
      expect(() => nativeSectionRuleActionView(result.action)).toThrow('locale changed');
    } finally {
      setAppLocale(previous);
    }
  });
});
