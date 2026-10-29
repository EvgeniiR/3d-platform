import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { applicationId, factKey, freezeSnapshot, immutable, stableKey } from '../claim/identity';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { replayAncestorProgram, replay, searchLimits } from '../claim/replay';
import type { Application, Claim, RuleBinding } from '../claim/types';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSectionSource } from '../sections/prepare';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { SECTION_RULES } from '../sections/registry';
import type { SectionPlanRecipe } from '../sections/types';
import { admitDeclaredSectionInferenceRecords } from './sectionInferenceArchive';
import { createSelectedSectionProfile, selectedSectionProfileView } from './selectedSectionWitness';
import {
  auditSectionP0Bridge,
  captureSectionP0Canonical,
  materializeSectionP0Witness,
  sectionP0RawKey,
  SECTION_P0_RULE_COUNT,
  SECTION_P0_DECLARATION_COUNT,
  type SectionP0Catalogue,
  type SectionP0Wire,
  type SectionP0Witness,
} from './sectionP0Bridge.testSupport';
import { prepareSectionP0FixedWitness, type SectionP0NecessaryBound } from './sectionP0FixedWitness.testSupport';

// Only bindings and ordered roles are fixed. All outputs are recomputed on a new 3 x 4 x 5 source.
// No archive bytes, inference search, finite-support arena or optimizer enters this fixture.

const specifications = [
  {
    binding: {
      kind: 'definition.box',
      source: 'figure',
    },
    premises: [],
  },
  {
    binding: {
      kind: 'incidence.definition',
      point: 'A',
      carrier: {
        kind: 'plane',
        plane: 'plane:["A","A1","C"]',
      },
    },
    premises: [],
  },
  {
    binding: {
      kind: 'incidence.definition',
      point: 'A1',
      carrier: {
        kind: 'plane',
        plane: 'plane:["A","A1","C"]',
      },
    },
    premises: [],
  },
  {
    binding: {
      kind: 'incidence.definition',
      point: 'C',
      carrier: {
        kind: 'plane',
        plane: 'plane:["A","A1","C"]',
      },
    },
    premises: [],
  },
  {
    binding: {
      kind: 'incidence.definition',
      point: 'A',
      carrier: {
        kind: 'plane',
        plane: 'plane:["A","B","C"]',
      },
    },
    premises: [],
  },
  {
    binding: {
      kind: 'incidence.definition',
      point: 'C',
      carrier: {
        kind: 'plane',
        plane: 'plane:["A","B","C"]',
      },
    },
    premises: [],
  },
  {
    binding: {
      kind: 'incidence.line-in-plane',
      line: ['A', 'A1'],
      plane: 'plane:["A","A1","C"]',
    },
    premises: [
      [1, 0],
      [2, 0],
    ],
  },
  {
    binding: {
      kind: 'incidence.line-in-plane',
      line: ['A', 'C'],
      plane: 'plane:["A","B","C"]',
    },
    premises: [
      [4, 0],
      [5, 0],
    ],
  },
  {
    binding: {
      kind: 'perpendicular.plane-direction',
      normal: ['A', 'A1'],
      line: ['A', 'C'],
      plane: 'plane:["A","B","C"]',
    },
    premises: [
      [0, 61],
      [7, 0],
    ],
  },
  {
    binding: {
      kind: 'position.native-outside',
      point: 'C1',
      plane: 'plane:["A","B","C"]',
      face: ['A', 'B', 'C', 'D'],
    },
    premises: [],
  },
  {
    binding: {
      kind: 'section.direction-contained',
      line: ['A', 'A1'],
      plane: 'plane:["A","A1","C"]',
    },
    premises: [[6, 0]],
  },
  {
    binding: {
      kind: 'section.parallel-membership',
      point: 'C1',
      through: 'C',
      direction: ['A', 'A1'],
      plane: 'plane:["A","A1","C"]',
    },
    premises: [
      [3, 0],
      [0, 27],
      [10, 0],
    ],
  },
  {
    binding: {
      kind: 'section.parallelogram',
      cycle: ['A', 'A1', 'C1', 'C'],
    },
    premises: [[0, 26]],
  },
  {
    binding: {
      kind: 'section.shape',
      cycle: ['A', 'A1', 'C1', 'C'],
      property: 'rectangle',
    },
    premises: [
      [12, 0],
      [12, 1],
      [8, 0],
    ],
  },
  {
    binding: {
      kind: 'source.admit',
      source: 'figure.edge.["A1","B1"]',
    },
    premises: [],
  },
  {
    binding: {
      kind: 'source.admit',
      source: 'figure.edge.["A","A1"]',
    },
    premises: [],
  },
  {
    binding: {
      kind: 'source.admit',
      source: 'figure.edge.["B1","C1"]',
    },
    premises: [],
  },
  {
    binding: {
      kind: 'incidence.noncollinear-plane',
      triangle: ['A', 'C', 'C1'],
      plane: 'plane:["A","B","C"]',
    },
    premises: [
      [4, 0],
      [5, 0],
      [9, 0],
    ],
  },
  {
    binding: {
      kind: 'section.boundary',
      plane: 'plane:["A","A1","C"]',
      cycle: ['A', 'C', 'C1', 'A1'],
      placements: [
        {
          point: 'A',
          edge: ['A', 'B'],
        },
        {
          point: 'A1',
          edge: ['A1', 'B1'],
        },
        {
          point: 'C',
          edge: ['C', 'D'],
        },
        {
          point: 'C1',
          edge: ['C1', 'D1'],
        },
      ],
      faces: [
        ['A', 'B', 'C', 'D'],
        ['B', 'C', 'C1', 'B1'],
        ['A1', 'B1', 'C1', 'D1'],
        ['A', 'B', 'B1', 'A1'],
      ],
    },
    premises: [
      [1, 0],
      [3, 0],
      [11, 0],
      [2, 0],
      [17, 0],
    ],
  },
  {
    binding: {
      kind: 'metric.pythagoras',
      at: 'B1',
      a: 'A1',
      b: 'C1',
    },
    premises: [
      [0, 51],
      [14, 0],
      [16, 0],
    ],
  },
  {
    binding: {
      kind: 'section.area-rectangle',
      cycle: ['A', 'A1', 'C1', 'C'],
    },
    premises: [
      [13, 0],
      [15, 0],
      [19, 0],
    ],
  },
  {
    binding: {
      kind: 'section.area-goal',
      plane: 'plane:["A","A1","C"]',
      cycle: ['A', 'C', 'C1', 'A1'],
    },
    premises: [
      [18, 0],
      [20, 0],
    ],
  },
] as const satisfies readonly { readonly binding: RuleBinding; readonly premises: readonly (readonly [number, number])[] }[];
const planes = {
  'plane:["A","A1","C"]': {
    triple: ['A', 'C', 'A1'],
  },
  'plane:["A","B","C"]': {
    triple: ['A', 'B', 'C'],
  },
  'plane:["A1","B1","C1"]': {
    triple: ['A1', 'B1', 'C1'],
  },
  'plane:["A","B","B1"]': {
    triple: ['A', 'B', 'B1'],
  },
  'plane:["B","C","C1"]': {
    triple: ['B', 'C', 'C1'],
  },
  'plane:["C","D","D1"]': {
    triple: ['C', 'D', 'D1'],
  },
  'plane:["A","A1","D"]': {
    triple: ['D', 'A', 'A1'],
  },
} as const;

function fixture(bundles = false) {
  const selectedSpecifications: readonly { readonly binding: RuleBinding; readonly premises: readonly (readonly [number, number])[] }[] =
    bundles
      ? [
          ...specifications,
          { binding: { kind: 'section.plane-definition', plane: 'plane:["A","A1","C"]' }, premises: [] },
          { binding: { kind: 'section.native-face', plane: 'plane:["A","B","C"]', cycle: ['A', 'B', 'C', 'D'] }, premises: [] },
        ]
      : specifications;
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '5' }),
    taskKind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
  });
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const constructors = freezeConstructorCatalogue(source.base, {}, []);
  if (!constructors.ok) throw Error('Manual fixture constructor catalogue refused');
  const { id: _id, ...base } = source.base;
  const snapshot = freezeSnapshot({ ...base, planes, constructors: constructors.catalogue });
  const workspace = createInferenceWorkspace(snapshot, source.context, SECTION_RULES, SECTION_AUTHORITY);
  const applications: Application[] = [];
  for (const specification of selectedSpecifications) {
    const premises = specification.premises.map(([app, output]) => ({
      app: applications[app].id,
      output,
      fact: factKey(applications[app].outputs[output]),
    }));
    const ids = specification.premises.map(([app, output]) =>
      workspace.facts.findIndex((claim) => factKey(claim) === factKey(applications[app].outputs[output])),
    );
    const checked = workspace.intern(specification.binding, ids);
    if (!checked) throw Error('Manual native theorem refused');
    const payload = {
      snapshot: snapshot.id,
      rule: checked.edge.rule,
      revision: checked.edge.revision,
      binding: specification.binding,
      premises,
      outputs: checked.edge.conclusions,
      introduces: checked.edge.introduces,
    };
    applications.push(immutable({ ...payload, id: applicationId(payload) }));
  }
  const recipe: SectionPlanRecipe = immutable({
    id: 'p0-manual-native-box-3-4-5',
    question: source.question,
    cycle: ['A', 'C', 'C1', 'A1'],
    auxiliaries: {},
    goalCorners: [],
    planes,
    ruleIds: [...new Set(selectedSpecifications.map((specification) => specification.binding.kind))],
    demands: selectedSpecifications.map(({ binding }) => ({ binding, facts: [] })),
    traceEvents: [],
  });
  const records = admitDeclaredSectionInferenceRecords({
    input,
    recipe,
    records: {
      snapshot,
      context: source.context,
      facts: workspace.facts,
      edges: workspace.edges,
      producers: workspace.facts.map((_, fact) => ({ fact, producers: workspace.producers(fact) })),
    },
  });
  if (records.status !== 'checked-records') throw Error(records.reason);
  const admitted = createSelectedSectionProfile(records, { depth: 16 });
  if (admitted.status !== 'certified') throw Error(admitted.reason);
  return { snapshot, input, recipe, records, applications, profile: admitted.profile };
}
afterEach(() => vi.restoreAllMocks());

describe('captured native geometry P0 bridge', () => {
  it('retains literal raw ports and full cooutputs and reconstructs an old-replay-valid school-rule witness', () => {
    const f = fixture(),
      result = auditSectionP0Bridge(f.profile);
    expect(result.status, result.reason).toBe('conformant');
    expect(result.expanded?.metadata).toMatchObject({
      objective: SECTION_P0_RULE_COUNT,
      language: 'captured-observed-raw-closure',
      planeDeclarationPrice: 'checked-native-face-notation-zero',
      optimization: 'not-performed',
    });
    expect(result.expanded?.metadata.declarations).toHaveLength(6);
    expect(result.stats.checkerCalls).toBe(result.stats.plannedCases);
    expect(result.stats.rawRootAliases).toBe(1);
    expect(result.stats.canonicalChecked).toBe(22);
    expect(result.stats.rawAtoms).toBeGreaterThan(result.stats.facts);
    const definition = result.canonical!.instances.find((instance) => instance.metadata.rule === 'definition.box')!;
    expect(definition.outputs).toHaveLength(90);
    expect(definition.metadata.declarations).toHaveLength(6);
    expect(definition.core).toHaveLength(1);
    expect(definition.ports.every((port) => port.length === 0)).toBe(true);
    const witness = result.witness!;
    expect(witness.candidate.applications).toHaveLength(22);
    expect(witness.ruleCount).toBe(19);
    expect(witness.declarationSensitivity).toMatchObject({ objective: SECTION_P0_DECLARATION_COUNT, cost: 25 });
    const view = selectedSectionProfileView(f.profile);
    const checked = replay(
      view.source.snapshot,
      witness.candidate,
      witness.store,
      SECTION_RULES,
      searchLimits({ applications: 32, depth: 16, auxiliaries: 0 }),
      SECTION_AUTHORITY,
      { context: view.source.context, goalPolicy: sectionGoalPolicy(view.source.snapshot, view.source.context) },
    );
    expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
    expect(result).not.toHaveProperty('optimum');
  });

  it('keeps same-valued different objects, directed orientations and literal presence distinct', () => {
    const f = fixture(),
      value = f.records.workspace.facts.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq')!.value;
    const first: Claim = { kind: 'length-sq', segment: ['A', 'B'], value },
      second: Claim = { kind: 'length-sq', segment: ['A1', 'B1'], value };
    expect(sectionP0RawKey(first)).not.toBe(sectionP0RawKey(second));
    const direction: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'A1'] };
    const reversed: Claim = { ...direction, first: ['B', 'A'] };
    expect(factKey(direction)).toBe(factKey(reversed));
    expect(sectionP0RawKey(direction)).not.toBe(sectionP0RawKey(reversed));
    expect(stableKey({ optional: undefined })).toBe(stableKey({}));
    expect(sectionP0RawKey({ optional: undefined })).not.toBe(sectionP0RawKey({}));
    expect(sectionP0RawKey(-0)).not.toBe(sectionP0RawKey(0));
  });

  it('keeps a native locally checked P0 chain diagnostic when old full-cooutput ancestry rejects it', () => {
    const f = fixture();
    const definition = f.applications.find((app) => app.rule === 'definition.box')!;
    const first = f.applications.find((app) => app.rule === 'section.parallelogram')!;
    const binding: RuleBinding = { kind: 'section.parallelogram', cycle: ['A', 'C', 'C1', 'A1'] };
    const rule = SECTION_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(f.snapshot, binding, [first.outputs[2]]);
    expect(checked).not.toBeNull();
    if (!checked) return;
    expect(sectionP0RawKey(checked.outputs[0])).not.toBe(sectionP0RawKey(first.outputs[0]));
    expect(factKey(checked.outputs[0])).toBe(factKey(first.outputs[0]));
    const payload = {
      snapshot: f.snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding,
      premises: [{ app: first.id, output: 2, fact: factKey(first.outputs[2]) }],
      ...checked,
    };
    const second = immutable({ ...payload, id: applicationId(payload) });
    const apps = [definition, first, second];
    const result = replayAncestorProgram(
      f.snapshot,
      { applications: apps.map((app) => app.id), root: { app: second.id, output: 0, fact: factKey(second.outputs[0]) } },
      Object.fromEntries(apps.map((app) => [app.id, app])),
      SECTION_RULES,
      searchLimits(),
      SECTION_AUTHORITY,
      { context: f.records.workspace.context, goalPolicy: sectionGoalPolicy(f.snapshot, f.records.workspace.context) },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Conclusion depends on itself');
  });

  it('rejects copied source handles and same-ID checker wrappers', () => {
    const f = fixture();
    expect(auditSectionP0Bridge({ ...f.profile }).status).toBe('unsupported');
    const rule = SECTION_RULES.find((rule) => rule.id === 'metric.pythagoras')!,
      original = rule.check;
    vi.spyOn(rule, 'check').mockImplementation((...args) => original(...args));
    expect(auditSectionP0Bridge(f.profile).status).toBe('unsupported');
  });

  it('retains the completed restricted catalogue when the variant grid is capped, without claiming inclusion', () => {
    const f = fixture(),
      result = auditSectionP0Bridge(f.profile, { limits: { cases: 22 } });
    expect(result.status).toBe('inconclusive');
    expect(result.reason).toBe('bridge:cases');
    expect(result.stats.plannedCases).toBeGreaterThan(22);
    expect(result.canonical?.metadata.language).toBe('canonical-input-restricted');
    expect(result.witness?.ruleCount).toBe(19);
    expect(result.expanded).toBeUndefined();
    expect(auditSectionP0Bridge(f.profile, { limits: { cases: 0 } }).canonical).toBeUndefined();
  });

  it('reauthenticates after a checkpoint mutates the live source and returns no current catalogue', () => {
    const f = fixture();
    let changed = false;
    const result = auditSectionP0Bridge(f.profile, {
      checkpoint() {
        if (changed) return;
        changed = true;
        expect(f.records.workspace.intern({ kind: 'source.admit', source: 'figure.edge.["A","D"]' }, [])?.added).toBe(true);
      },
    });
    expect(changed).toBe(true);
    expect(result.status).toBe('unsupported');
    expect(result.reason).toContain('Changed P0 source profile');
    expect(result.canonical).toBeUndefined();
    expect(result.expanded).toBeUndefined();
    expect(result.witness).toBeUndefined();
  });
});

function wireFor(catalogue: SectionP0Catalogue, witness: SectionP0Witness): SectionP0Wire {
  const nodes: { instance: string; premises: { node: number; output: number }[] }[] = [],
    indexes = new Map<string, number>();
  const visit = (id: string): number => {
    const found = indexes.get(id);
    if (found !== undefined) return found;
    const app = witness.store[id];
    const inputs = app.premises.map((ref) => sectionP0RawKey(witness.store[ref.app].outputs[ref.output]));
    const matches = catalogue.instances.filter(
      (entry) =>
        entry.metadata.rule === app.rule &&
        entry.binding === sectionP0RawKey(app.binding) &&
        JSON.stringify(entry.hypotheses) === JSON.stringify(inputs) &&
        JSON.stringify(entry.outputs) === JSON.stringify(app.outputs.map((claim) => sectionP0RawKey(claim))),
    );
    expect(matches).toHaveLength(1);
    const premises = app.premises.map((ref) => ({ node: visit(ref.app), output: ref.output }));
    const node = nodes.length;
    nodes.push({ instance: matches[0].id, premises });
    indexes.set(id, node);
    return node;
  };
  const root = { node: visit(witness.candidate.root.app), output: witness.candidate.root.output };
  return { nodes, root };
}

describe('canonical source capture and fixed native wires', () => {
  it('shares the exact native builder with the default raw-grid path without rechecking canonical rules', () => {
    const f = fixture(),
      audit = auditSectionP0Bridge(f.profile),
      capture = captureSectionP0Canonical(f.profile);
    expect(audit.status).toBe('conformant');
    expect(capture.status).toBe('canonical-captured');
    if (capture.status !== 'canonical-captured' || !audit.witness) return;
    expect(capture.capturedCanonical).toBe(22);
    expect(capture.stats).toMatchObject({ checkerCalls: 0, canonicalChecked: 0, accepted: 0 });
    expect(capture.canonical).toEqual(audit.canonical);
    expect(capture).not.toHaveProperty('expanded');
    const result = materializeSectionP0Witness(f.profile, capture.canonical, wireFor(capture.canonical, audit.witness));
    expect(result.status).toBe('materialized');
    if (result.status === 'materialized') expect(result.witness).toEqual(audit.witness);
    expect(
      materializeSectionP0Witness(f.profile, structuredClone(capture.canonical), wireFor(capture.canonical, audit.witness)).status,
    ).toBe('unsupported');
    expect(materializeSectionP0Witness(fixture().profile, capture.canonical, wireFor(capture.canonical, audit.witness)).status).toBe(
      'unsupported',
    );
  });

  it('rejects altered literal ports, duplicate instances, disconnected rows and tighter shape budgets', () => {
    const f = fixture(true),
      audit = auditSectionP0Bridge(f.profile),
      capture = captureSectionP0Canonical(f.profile);
    if (capture.status !== 'canonical-captured' || !audit.witness) throw Error('Fixture capture failed');
    const wire = wireFor(capture.canonical, audit.witness);
    const wrong = structuredClone(wire) as {
      nodes: { instance: string; premises: { node: number; output: number }[] }[];
      root: { node: number; output: number };
    };
    const byId = new Map(capture.canonical.instances.map((entry) => [entry.id, entry]));
    const changed = wrong.nodes.flatMap((row) => row.premises).find((ref) => byId.get(wrong.nodes[ref.node].instance)!.outputs.length > 1)!;
    changed.output = (changed.output + 1) % byId.get(wrong.nodes[changed.node].instance)!.outputs.length;
    expect(materializeSectionP0Witness(f.profile, capture.canonical, wrong)).toMatchObject({
      status: 'unsupported',
      reason: 'Substituted raw premise',
    });
    const duplicate = structuredClone(wire) as typeof wrong;
    duplicate.nodes[1].instance = duplicate.nodes[0].instance;
    expect(materializeSectionP0Witness(f.profile, capture.canonical, duplicate).status).toBe('unsupported');
    const unused = capture.canonical.instances.find((entry) => entry.metadata.rule === 'section.plane-definition')!;
    const disconnected = { nodes: [...wire.nodes, { instance: unused.id, premises: [] }], root: wire.root };
    expect(materializeSectionP0Witness(f.profile, capture.canonical, disconnected)).toMatchObject({
      status: 'unsupported',
      reason: 'Unreachable P0 application',
    });
    expect(materializeSectionP0Witness(f.profile, capture.canonical, wire, { nodes: 0 })).toMatchObject({
      status: 'inconclusive',
      reason: 'materialize:nodes',
    });
    expect(materializeSectionP0Witness(f.profile, capture.canonical, wire, { references: 0 })).toMatchObject({
      status: 'inconclusive',
      reason: 'materialize:references',
    });
    expect(materializeSectionP0Witness(f.profile, capture.canonical, wire, { work: 0 })).toMatchObject({
      status: 'inconclusive',
      reason: 'materialize:work',
    });
    const shallow = createSelectedSectionProfile(f.records, { depth: 5 });
    if (shallow.status !== 'certified') throw Error(shallow.reason);
    const shallowCapture = captureSectionP0Canonical(shallow.profile);
    if (shallowCapture.status !== 'canonical-captured') throw Error(shallowCapture.reason);
    expect(materializeSectionP0Witness(shallow.profile, shallowCapture.canonical, wire)).toMatchObject({
      status: 'unsupported',
      reason: 'P0 witness exceeds declared depth',
    });
  });

  it('binds a fixed candidate and its complete-producer lower certificate to the live canonical descriptors', () => {
    const f = fixture(),
      audit = auditSectionP0Bridge(f.profile),
      capture = captureSectionP0Canonical(f.profile);
    if (capture.status !== 'canonical-captured' || !audit.witness) throw Error('Fixture capture failed');
    const wire = wireFor(capture.canonical, audit.witness),
      goal = capture.canonical.roots[0];
    const producers = capture.canonical.instances.filter((entry) => entry.outputs.includes(goal));
    expect(producers).toHaveLength(1);
    const only = producers[0];
    const bound: SectionP0NecessaryBound = {
      lowerBound: 1,
      necessityTrace: [
        { requiredRawFact: goal, completeProducers: [only.id], forcedInstance: only.id, newRequiredPremises: only.hypotheses },
      ],
      disjointCuts: [{ requiredRawFact: goal, producers: [only.id], resources: only.core }],
    };
    expect(prepareSectionP0FixedWitness(f.profile, capture.canonical, wire, bound)).toMatchObject({
      status: 'candidate-ready',
      lowerBound: 1,
      upperBound: 19,
      capturedCanonical: 22,
      canonicalCheckerCalls: 0,
    });
    const changed = { ...capture.canonical, depth_limit: capture.canonical.depth_limit + 1 };
    expect(prepareSectionP0FixedWitness(f.profile, changed, wire, bound)).toMatchObject({
      status: 'unsupported',
      reason: 'Changed complete canonical catalogue',
    });
    const rule = SECTION_RULES.find((entry) => entry.id === 'metric.pythagoras')!,
      original = rule.check;
    vi.spyOn(rule, 'check').mockImplementation((...args) => original(...args));
    expect(materializeSectionP0Witness(f.profile, capture.canonical, wire).status).toBe('unsupported');
    expect(captureSectionP0Canonical(f.profile).status).toBe('unsupported');
  });
});

it('materializes the fixed bundled-incidence replacement with 16 paid instances through unchanged native replay', () => {
  const f = fixture(true),
    audit = auditSectionP0Bridge(f.profile),
    capture = captureSectionP0Canonical(f.profile);
  if (capture.status !== 'canonical-captured' || !audit.witness) throw Error('Fixture capture failed');
  const original = wireFor(capture.canonical, audit.witness),
    byId = new Map(capture.canonical.instances.map((entry) => [entry.id, entry]));
  const nodes: { instance: string; premises: { node: number; output: number }[] }[] = [],
    seen = new Map<string, number>();
  const visit = (index: number): number => {
    const row = original.nodes[index],
      before = byId.get(row.instance)!;
    const replacement =
      before.metadata.rule === 'incidence.definition'
        ? capture.canonical.instances.find(
            (entry) =>
              (entry.metadata.rule === 'section.plane-definition' || entry.metadata.rule === 'section.native-face') &&
              entry.outputs.includes(before.outputs[0]),
          )!
        : before;
    expect(replacement).toBeDefined();
    const previous = seen.get(replacement.id);
    if (previous !== undefined) return previous;
    const premises =
      replacement !== before
        ? []
        : row.premises.map((ref) => {
            const raw = byId.get(original.nodes[ref.node].instance)!.outputs[ref.output],
              node = visit(ref.node);
            const output = byId.get(nodes[node].instance)!.outputs.indexOf(raw);
            expect(output).toBeGreaterThanOrEqual(0);
            return { node, output };
          });
    const node = nodes.length;
    nodes.push({ instance: replacement.id, premises });
    seen.set(replacement.id, node);
    return node;
  };
  const root = { node: visit(original.root.node), output: original.root.output };
  const result = materializeSectionP0Witness(f.profile, capture.canonical, { nodes, root }, { nodes: 19, references: 30, outputs: 119 });
  expect(result.status).toBe('materialized');
  if (result.status !== 'materialized') return;
  expect(result.witness.ruleCount).toBe(16);
  expect(result.witness.height).toBe(6);
  const applications = Object.values(result.witness.store);
  expect(applications).toHaveLength(19);
  expect(applications.reduce((sum, app) => sum + app.outputs.length, 0)).toBe(119);
  expect(applications.reduce((sum, app) => sum + app.premises.length, 0)).toBe(30);
  const view = selectedSectionProfileView(f.profile);
  const checked = replay(
    view.source.snapshot,
    result.witness.candidate,
    result.witness.store,
    SECTION_RULES,
    searchLimits({ applications: 32, depth: 16, auxiliaries: 0 }),
    SECTION_AUTHORITY,
    { context: view.source.context, goalPolicy: sectionGoalPolicy(view.source.snapshot, view.source.context) },
  );
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
});

it('rejects accessor and oversized transport wires before evaluating or copying their payloads', () => {
  const f = fixture(),
    audit = auditSectionP0Bridge(f.profile),
    capture = captureSectionP0Canonical(f.profile);
  if (capture.status !== 'canonical-captured' || !audit.witness) throw Error('Fixture capture failed');
  const wire = wireFor(capture.canonical, audit.witness);
  let calls = 0;
  const accessor = {
    root: wire.root,
    get nodes() {
      calls++;
      return wire.nodes;
    },
  };
  expect(materializeSectionP0Witness(f.profile, capture.canonical, accessor)).toMatchObject({
    status: 'unsupported',
    reason: 'Raw accessor',
  });
  expect(calls).toBe(0);
  expect(materializeSectionP0Witness(f.profile, capture.canonical, { ...wire, extra: 'x'.repeat(257) } as SectionP0Wire)).toMatchObject({
    status: 'unsupported',
    reason: 'Raw transport string limit',
  });
  expect(materializeSectionP0Witness(f.profile, capture.canonical, { ...wire, extra: 0 } as SectionP0Wire)).toMatchObject({
    status: 'unsupported',
    reason: 'Unknown P0 wire field',
  });
  expect(materializeSectionP0Witness(f.profile, capture.canonical, wire, { bytes: 0 })).toMatchObject({
    status: 'inconclusive',
    reason: 'materialize:bytes',
  });
});
