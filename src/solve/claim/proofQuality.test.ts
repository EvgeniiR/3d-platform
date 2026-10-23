import { describe, expect, it, vi } from 'vitest';
import * as arithmetic from './arithmeticWork';
import { v3int } from '../../math/vec3';
import { application, candidate, fixtureAuthority, GOAL, graphRule, q, R, ref, source, world, X, Y } from './core.testSupport';
import { auxiliaryId, freezeSnapshot, immutable, stableKey } from './identity';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { constructionTranslation } from '../rules/translation';
import { perpendicularOffsetLength } from '../rules/perpendicularOffsetLength';
import { sectionDivisionScale } from '../rules/sectionRatios';
import { metricFootLineLengths } from '../rules/elementaryMetric';
import { angleCosine } from '../rules/angleMetric';
import { metricPythagorasLeg } from '../rules/pilotMetric';
import { holds } from './truth';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { checkedProofQuality, proofSemanticSignature } from './proofQuality';
import { replay } from './replay';
import { buildRenderPlan } from './render';
import { compareProofRank } from './ranking';
import type { Application, Claim, ProofSnapshot, RuleBinding, RuleRegistry } from './types';

const metric: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const answer: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
function quality(snapshot: ProofSnapshot, applications: readonly Application[], rules: RuleRegistry, root = ref(applications.at(-1)!)) {
  return checkedProofQuality(snapshot, { applications, root, context }, rules);
}
const calculation = (binding: RuleBinding, inputs: readonly Claim[], outputs: readonly Claim[], cost = 1) => ({
  ...graphRule(binding, inputs, outputs, cost),
  family: 'planimetry' as const,
});

describe('checked DAG proof quality', () => {
  it('keeps quantity inventories within the exact owned snapshot and refuses shallow-freeze reuse', () => {
    const first = world();
    const { id: _id, ...data } = first;
    const second = freezeSnapshot({ ...data, points: { ...first.points, C: first.points.B } });
    const shared = immutable(X);
    const rules = [calculation(metric, [], [shared])];
    const compute = (snapshot: ProofSnapshot, claim: Claim) => {
      const app = application(snapshot, metric, [], [claim]);
      return checkedProofQuality(snapshot, { applications: [app], root: ref(app), context }, rules, false).computations;
    };
    expect(compute(first, shared)).toBe(1);
    // The very same claim now names the geometric quantity already given as AB.
    expect(compute(second, shared)).toBe(0);
    expect(compute(first, shared)).toBe(1);
    const segment: [string, string] = ['A', 'C'];
    const shallow = Object.freeze({ kind: 'length-sq' as const, segment, value: q('1') });
    expect(compute(first, shallow)).toBe(1);
    segment[1] = 'B';
    expect(compute(first, shallow)).toBe(0);
  });

  it('visits consumed cooutputs without rescanning a wide application for every root', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      points: {
        ...base.points,
        ...Object.fromEntries(
          Array.from({ length: 90 }, (_, i) => [`P${i}`, { origin: 'given', definition: { kind: 'fixed', position: v3int(i + 1, 0, 0) } }]),
        ),
      },
      planes: base.planes,
      sources: base.sources,
      reservedNames: [],
    });
    let reads = 0;
    const claims: Claim[] = Array.from({ length: 90 }, (_, i) => ({
      kind: 'length-sq',
      segment: ['A', `P${i}`],
      value: q(String((i + 1) ** 2)),
    }));
    const outputs = new Proxy(claims, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver);
      },
    });
    const app = application(snapshot, metric, [], outputs);
    const root = ref(app, 48);
    reads = 0;
    const result = checkedProofQuality(snapshot, { applications: [app], root, context }, [calculation(metric, [], claims)], false);
    expect(result).toMatchObject({ computations: 1, theoremCost: 1, auxiliaryLines: 0 });
    expect(reads).toBeLessThanOrEqual(3);
  });

  it('publishes immutable accounting through independent replay while preserving legacy cost', () => {
    const snapshot = world(),
      admitted = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const computed = application(snapshot, metric, [ref(admitted)], [X]);
    const payload = candidate([admitted, computed]);
    const result = replay(snapshot, payload.candidate, payload.store, [source(), calculation(metric, [R], [X])], {}, fixtureAuthority, {
      context,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.proof.cost).toBe(1);
    expect(result.proof.quality).toMatchObject({
      theoremCost: 1,
      computations: 1,
      auxiliaryPoints: 0,
      auxiliaryLines: 0,
      auxiliaryPlanes: 0,
      cost: 2,
    });
    expect(Object.isFrozen(result.proof.quality)).toBe(true);
  });

  it('keeps checked mathematics valid when optional arithmetic auditing fails', () => {
    const snapshot = world();
    const admitted = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const computed = application(snapshot, metric, [ref(admitted)], [X]);
    const payload = candidate([admitted, computed]);
    const audit = vi.spyOn(arithmetic, 'checkedArithmeticWork').mockImplementation(() => {
      throw Error('unsupported audit shape');
    });
    try {
      const result = replay(snapshot, payload.candidate, payload.store, [source(), calculation(metric, [R], [X])], {}, fixtureAuthority, {
        context,
      });
      expect(result.ok).toBe(true);
      if (result.ok)
        expect(result.proof.quality?.arithmetic).toMatchObject({
          unknown: ['arithmetic-audit-failed'],
          failure: 'unsupported audit shape',
        });
    } finally {
      audit.mockRestore();
    }
  });

  it('counts actual introduced points once and ignores unused declared auxiliaries', () => {
    const base = world(),
      definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      unused = { kind: 'midpoint' as const, a: 'B', b: 'C' };
    const point = auxiliaryId(definition);
    const snapshot = freezeSnapshot({
      ...base,
      points: {
        ...base.points,
        [point]: { origin: 'auxiliary', definition },
        [auxiliaryId(unused)]: { origin: 'auxiliary', definition: unused },
      },
    });
    const binding: RuleBinding = { kind: 'construction.midpoint', point, a: 'A', b: 'B' };
    const constructed = application(snapshot, binding, [], [{ kind: 'division', point, a: 'A', b: 'B', t: q('1/2') }], [point]);
    const payload = candidate([constructed]);
    const result = replay(snapshot, payload.candidate, payload.store, [constructionMidpoint], {}, fixtureAuthority, { context });
    if (!result.ok) throw Error(result.error);
    expect(result.proof.quality).toMatchObject({ auxiliaryPoints: 1, computations: 0, drawingComplexity: 2 });
  });

  it('charges shared scalar computations once and excludes unused cooutputs', () => {
    const snapshot = world();
    const measured = application(snapshot, metric, [], [X, Y]);
    const finished = application(snapshot, answer, [ref(measured), ref(measured)], [GOAL]);
    const rules = [calculation(metric, [], [X, Y]), graphRule(answer, [X, X], [GOAL])];
    expect(quality(snapshot, [measured, finished], rules).computations).toBe(1);
    expect(quality(snapshot, [measured], rules, ref(measured, 1)).computations).toBe(1);
    // Reading a certified distance is a definition, without a second scalar evaluation.
    expect(quality(snapshot, [measured, finished], rules).theoremCost).toBe(1);
  });

  it('identifies area adapters as one quantity and charges compound addition by its terms', () => {
    const snapshot = world();
    const triangle = ['A', 'B', 'C'] as const;
    const area: Claim = { kind: 'triangle-area-sq', triangle, value: q('1/4') };
    const polygon: Claim = { kind: 'polygon-area-sq', cycle: triangle, value: q('1/4') };
    const section: Claim = { kind: 'section-area-sq', plane: 'base', cycle: triangle, value: q('1/4') };
    const bindings: RuleBinding[] = [
      { kind: 'area.right-triangle', triangle, rightVertex: 'A' },
      { kind: 'area.triangle-polygon', cycle: triangle },
      { kind: 'section.area-goal', plane: 'base', cycle: triangle },
    ];
    const a = application(snapshot, bindings[0], [], [area]);
    const b = application(snapshot, bindings[1], [ref(a)], [polygon]);
    const c = application(snapshot, bindings[2], [ref(b)], [section]);
    const rules = bindings.map((binding, index) =>
      calculation(binding, index ? [index === 1 ? area : polygon] : [], [index === 0 ? area : index === 1 ? polygon : section]),
    );
    expect(quality(snapshot, [a, b, c], rules).computations).toBe(1);
    for (let count = 2; count <= 8; count++) {
      const binding: RuleBinding = { kind: 'section.area-fan', cycle: triangle, triangles: Array.from({ length: count }, () => triangle) };
      const app = application(snapshot, binding, [], [polygon]);
      expect(quality(snapshot, [app], [calculation(binding, [], [polygon])]).computations).toBe(count - 1);
    }
  });

  it('counts only additional supporting lines, with exact collinear reuse and irrelevant geometry excluded', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      points: {
        ...base.points,
        M: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
        E: { origin: 'given', definition: { kind: 'fixed', position: v3int(3, 2, 1) } },
      },
    });
    const first: Claim = { kind: 'on-line', point: 'M', line: ['B', 'M'] };
    const second: Claim = { kind: 'length-sq', segment: ['C', 'D'], value: q('2') };
    const binding: RuleBinding = { kind: 'parallel.on-line', first: ['A', 'B'], second: ['B', 'M'] };
    const a = application(snapshot, binding, [], [first]);
    const b = application(snapshot, metric, [ref(a)], [second]);
    const c = application(snapshot, answer, [ref(b)], [GOAL]);
    const rules = [graphRule(binding, [], [first]), calculation(metric, [first], [second]), graphRule(answer, [second], [GOAL])];
    expect(quality(snapshot, [a], rules).auxiliaryLines).toBe(0);
    // A cooutput may be a requested carrier in one candidate and additional work
    // in the next. Warming its immutable inventory cannot promote it to a given.
    quality(snapshot, immutable([a, b]), rules);
    expect(quality(snapshot, [a, b, c], rules).auxiliaryLines).toBe(2); // CD and the perpendicular AD.
    expect(quality(snapshot, immutable([a, b, c]), rules).auxiliaryLines).toBe(2);
    const mutable = { ...a, binding: { ...binding } };
    quality(snapshot, [mutable], rules);
    mutable.binding.second = ['C', 'D'];
    expect(quality(snapshot, [mutable], rules).auxiliaryLines).toBe(1);
  });

  it('charges introduced construction carriers while an edge midpoint reuses its given line', () => {
    const base = world();
    const edgeDef = { kind: 'midpoint' as const, a: 'A', b: 'B' };
    const helperDef = { kind: 'midpoint' as const, a: 'C', b: 'D' };
    const edge = auxiliaryId(edgeDef),
      helper = auxiliaryId(helperDef);
    const snapshot = freezeSnapshot({
      ...base,
      points: {
        ...base.points,
        [edge]: { origin: 'auxiliary', definition: edgeDef },
        [helper]: { origin: 'auxiliary', definition: helperDef },
      },
    });
    const make = (point: string, a: string, b: string) =>
      application(snapshot, { kind: 'construction.midpoint', point, a, b }, [], [{ kind: 'division', point, a, b, t: q('1/2') }], [point]);
    const a = make(edge, 'A', 'B'),
      b = make(helper, 'C', 'D');
    const root = application(snapshot, answer, [ref(a), ref(b)], [GOAL]);
    const rules = [constructionMidpoint, graphRule(answer, [...a.outputs, ...b.outputs], [GOAL])];
    expect(quality(snapshot, [a, b, root], rules)).toMatchObject({ auxiliaryPoints: 2, auxiliaryLines: 2 }); // CD and AD.
  });

  it('normalizes a rectangle-offset macro to the same exact primitive work and virtual construction', () => {
    const fixed = (x: number, y: number) => ({
      origin: 'given' as const,
      definition: { kind: 'fixed' as const, position: v3int(x, y, 0) },
    });
    const points = { A: fixed(0, 0), B: fixed(6, 0), C: fixed(0, 4), U: fixed(2, 0), V: fixed(0, 3), N: fixed(2, 1) };
    const facts: Claim[] = [
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
      { kind: 'foot-line', point: 'N', line: ['A', 'B'], foot: 'U' },
      { kind: 'division', point: 'V', a: 'A', b: 'C', t: q('3/4') },
      { kind: 'directed-scale', first: ['U', 'N'], second: ['A', 'C'], scale: q('1/4') },
      { kind: 'length-sq', segment: ['A', 'U'], value: q('4') },
      { kind: 'length-sq', segment: ['A', 'V'], value: q('9') },
      { kind: 'length-sq', segment: ['U', 'N'], value: q('1') },
    ];
    const sources = Object.fromEntries(
      facts.map((claim, i) => [`source-${i}`, { claim, origin: { kind: 'template' as const, clause: 'fixture' } }]),
    );
    const base = freezeSnapshot({ points, sources, planes: {}, reservedNames: [] });
    const definition = { kind: 'translation' as const, origin: 'A', from: 'U', to: 'N' },
      h = auxiliaryId(definition);
    const expanded = freezeSnapshot({ ...base, points: { ...base.points, [h]: { origin: 'auxiliary', definition } } });
    const binding: RuleBinding = {
      kind: 'metric.perpendicular-offset-length',
      corner: 'A',
      firstEnd: 'B',
      secondEnd: 'C',
      first: 'U',
      second: 'V',
      point: 'N',
    };
    const output = perpendicularOffsetLength.check(base, binding, facts)!;
    expect(output).not.toBeNull();
    const target = output.outputs[0];
    const copyBinding: RuleBinding = { kind: 'metric.equal-segment', first: ['A', 'U'], second: ['N', h] };
    const differenceBinding: RuleBinding = { kind: 'metric.division-pair', first: h, second: 'V', a: 'A', b: 'C' };
    const pythagoras: RuleBinding = { kind: 'metric.pythagoras', at: h, a: 'N', b: 'V' };
    const horizontal: Claim = { kind: 'length-sq', segment: ['N', h], value: q('4') };
    const vertical: Claim = { kind: 'length-sq', segment: [h, 'V'], value: q('4') };
    const constructed = constructionTranslation.check(
      expanded,
      { kind: 'construction.translation', point: h, origin: 'A', from: 'U', to: 'N' },
      [],
    )!;
    // Injected primitive rule checks isolate accounting; exact truth independently checks every output.
    const primitiveInputs = [...facts, ...constructed.outputs];
    const registry = [
      source(),
      constructionTranslation,
      { ...perpendicularOffsetLength, cost: 99 },
      graphRule(copyBinding, primitiveInputs, [horizontal]),
      calculation(differenceBinding, primitiveInputs, [vertical]),
      calculation(pythagoras, [horizontal, vertical], [target]),
    ];
    const admissions = (snapshot: ProofSnapshot) =>
      facts.map((claim, i) => application(snapshot, { kind: 'source.admit', source: `source-${i}` }, [], [claim]));
    const admitted = admissions(base),
      macro = application(
        base,
        binding,
        admitted.map((app) => ref(app)),
        output.outputs,
      );
    const given = admissions(expanded);
    const build = application(
      expanded,
      { kind: 'construction.translation', point: h, origin: 'A', from: 'U', to: 'N' },
      [],
      constructed.outputs,
      [h],
    );
    const references = [...given.map((app) => ref(app)), ref(build)];
    const copy = application(expanded, copyBinding, references, [horizontal]);
    const difference = application(expanded, differenceBinding, references, [vertical]);
    const finish = application(expanded, pythagoras, [ref(copy), ref(difference)], [target]);
    const macroQuality = quality(base, [...admitted, macro], registry);
    const expandedQuality = quality(expanded, [...given, build, copy, difference, finish], registry);
    for (const app of [macro, build, copy, difference, finish])
      for (const claim of app.outputs) expect(holds(app === macro ? base : expanded, claim)).toBe(true);
    // Mathematical selection remains packaging-independent; arithmetic coverage is reported separately.
    expect({ ...macroQuality, arithmetic: undefined }).toEqual({ ...expandedQuality, arithmetic: undefined });
    expect(macroQuality.arithmetic.unknown).toContain('metric.perpendicular-offset-length');
    expect(macroQuality).toMatchObject({ theoremCost: 2, computations: 2, auxiliaryPoints: 1, auxiliaryLines: 1 });
    // A cheap foundation-labelled macro cannot smuggle its planimetry primitives into an explicit restricted curriculum.
    const restricted = { ...context, curriculum: { provenance: 'explicit' as const, chapters: ['foundations' as const] } };
    const registryWithFoundationMacro = registry.map((rule) =>
      rule.id === macro.rule
        ? { ...rule, chapter: 'foundations' as const }
        : rule.id === 'metric.division-pair' || rule.id === 'metric.pythagoras'
          ? { ...rule, chapter: 'planimetry' as const }
          : rule.id === 'source.admit'
            ? {
                ...rule,
                check: (snapshot: ProofSnapshot, binding: RuleBinding) =>
                  binding.kind === 'source.admit' && snapshot.sources[binding.source]
                    ? { outputs: [snapshot.sources[binding.source].claim], introduces: [] }
                    : null,
              }
            : rule,
    );
    const graph = candidate([...admitted, macro]);
    expect(
      replay(base, graph.candidate, graph.store, registryWithFoundationMacro, {}, { validate: () => true }, { context: restricted }),
    ).toMatchObject({
      ok: false,
      error: 'Rule outside explicit curriculum',
    });
  });

  it('retains the cosine and projection needed inside a general foot-length macro', () => {
    const fixed = (x: number, y: number) => ({
      origin: 'given' as const,
      definition: { kind: 'fixed' as const, position: v3int(x, y, 0) },
    });
    const facts: Claim[] = [
      { kind: 'foot-line', point: 'P', line: ['A', 'B'], foot: 'H' },
      { kind: 'length-sq', segment: ['A', 'B'], value: q('16') },
      { kind: 'length-sq', segment: ['P', 'A'], value: q('5') },
      { kind: 'length-sq', segment: ['P', 'B'], value: q('13') },
    ];
    const snapshot = freezeSnapshot({
      points: { A: fixed(0, 0), B: fixed(4, 0), P: fixed(1, 2), H: fixed(1, 0) },
      planes: {},
      reservedNames: [],
      sources: Object.fromEntries(
        facts.map((claim, i) => [`source-${i}`, { claim, origin: { kind: 'template' as const, clause: 'fixture' } }]),
      ),
    });
    const binding: RuleBinding = { kind: 'metric.foot-line-lengths', point: 'P', a: 'A', b: 'B', foot: 'H' };
    const checked = metricFootLineLengths.check(snapshot, binding, facts)!;
    const given = facts.map((claim, i) => application(snapshot, { kind: 'source.admit', source: `source-${i}` }, [], [claim]));
    const macro = application(
      snapshot,
      binding,
      given.map((app) => ref(app)),
      checked.outputs,
    );
    const rules = [source(), metricFootLineLengths, angleCosine, metricPythagorasLeg];
    const height = checked.outputs.findIndex((claim) => claim.kind === 'length-sq');
    expect(quality(snapshot, [...given, macro], rules, ref(macro, height))).toMatchObject({ theoremCost: 2, computations: 3 });
    expect(quality(snapshot, [...given, macro], rules, ref(macro, 0))).toMatchObject({ theoremCost: 1, computations: 2 });
    for (const claim of checked.outputs) expect(holds(snapshot, claim)).toBe(true);
  });

  it('does not count a directed-share conversion as another scalar computation', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      points: { ...base.points, M: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const binding: RuleBinding = { kind: 'section.division-scale', division: { point: 'M', a: 'A', b: 'B' } };
    const result = sectionDivisionScale.check(snapshot, binding, [division])!;
    const admitted = application(snapshot, { kind: 'source.admit', source: 'division' }, [], [division]);
    const converted = application(snapshot, binding, [ref(admitted)], result.outputs);
    expect(quality(snapshot, [admitted, converted], [source(), sectionDivisionScale]).computations).toBe(0);
    for (const claim of result.outputs) expect(holds(snapshot, claim)).toBe(true);
  });

  it('charges helper planes once and does not charge a native face or the requested plane', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      planes: { ...base.planes, helper: { triple: ['A', 'B', 'D'] }, alias: { triple: ['B', 'A', 'D'] } },
    });
    const first: Claim = { kind: 'in-plane', point: 'A', plane: 'helper' };
    const second: Claim = { kind: 'in-plane', point: 'D', plane: 'alias' };
    const aBinding: RuleBinding = { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: 'helper' } };
    const bBinding: RuleBinding = { kind: 'incidence.affine', point: 'D', carrier: { kind: 'plane', plane: 'alias' } };
    const a = application(snapshot, aBinding, [], [first]);
    const b = application(snapshot, bBinding, [ref(a)], [second]);
    const c = application(snapshot, answer, [ref(b)], [GOAL]);
    const rules = [graphRule(aBinding, [], [first]), graphRule(bBinding, [first], [second]), graphRule(answer, [second], [GOAL])];
    expect(quality(snapshot, [a, b, c], rules).auxiliaryPlanes).toBe(1);
    expect(quality(snapshot, [a, b, c], rules).auxiliaryPoints).toBe(0);
  });

  it('canonicalizes actual checked wiring across unrelated snapshot content and opaque provenance re-identification', () => {
    const base = world(),
      { id: _id, ...data } = base;
    const extra = { kind: 'midpoint' as const, a: 'A', b: 'D' };
    const modified = freezeSnapshot({
      ...data,
      points: {
        ...Object.fromEntries(Object.entries(base.points).reverse()),
        [auxiliaryId(extra)]: { origin: 'auxiliary', definition: extra },
      },
      reservedNames: ['unused-name'],
    });
    expect(modified.id).not.toBe(base.id);
    const checked = [base, modified].map((snapshot) => {
      const admitted = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
      const computed = application(snapshot, metric, [ref(admitted)], [X]);
      const finished = application(snapshot, answer, [ref(computed)], [GOAL]);
      const graph = candidate([admitted, computed, finished]);
      const result = replay(
        snapshot,
        graph.candidate,
        graph.store,
        [source(), calculation(metric, [R], [X]), graphRule(answer, [X], [GOAL])],
        {},
        fixtureAuthority,
        { context },
      );
      if (!result.ok) throw Error(result.error);
      return result.proof;
    });
    expect(checked[0].quality).toEqual(checked[1].quality);
    const signature = proofSemanticSignature(checked[0]);
    expect(proofSemanticSignature(checked[1])).toBe(signature);
    expect(signature).not.toContain(base.id);
    checked[0].applications.forEach((app) => expect(signature).not.toContain(app.id));
    // The canonicalization itself is independent of opaque identity spelling, while
    // independent replay above remains responsible for validating actual provenance.
    const identities = new Map(checked[0].applications.map((app, index) => [app.id, `opaque-${index}`]));
    const renamed = {
      root: { ...checked[0].root, app: identities.get(checked[0].root.app)! },
      applications: checked[0].applications
        .map((app) => ({
          ...app,
          id: identities.get(app.id)!,
          snapshot: 'another-snapshot-id',
          premises: app.premises.map((premise) => ({ ...premise, app: identities.get(premise.app)! })),
        }))
        .reverse(),
    };
    expect(proofSemanticSignature(renamed)).toBe(signature);
  });

  it('preserves DAG sharing and stays linear when many premise paths share the same ancestors', () => {
    const snapshot = world(),
      leaf = application(snapshot, metric, [], [X]);
    // Isolated graph-shape checks deliberately rename copies, rather than presenting
    // these topology fixtures as independently admitted mathematical proofs.
    const twin = { ...leaf, id: 'another-node-with-the-same-label' };
    const sharedRoot = application(snapshot, answer, [ref(leaf), ref(leaf)], [GOAL]);
    const copiedRoot = application(snapshot, answer, [ref(leaf), ref(twin)], [GOAL]);
    expect(proofSemanticSignature({ applications: [leaf, sharedRoot], root: ref(sharedRoot) })).not.toBe(
      proofSemanticSignature({ applications: [leaf, twin, copiedRoot], root: ref(copiedRoot) }),
    );
    const nodes = [leaf];
    for (let index = 1; index <= 40; index++)
      nodes.push({ ...application(snapshot, metric, [ref(nodes.at(-1)!), ref(nodes.at(-1)!)], [X]), id: `shared-level-${index}` });
    const signature = proofSemanticSignature({ applications: nodes, root: ref(nodes.at(-1)!) });
    expect(signature.split('["metric.pythagoras",1,').length - 1).toBe(nodes.length);
    expect(signature.length).toBeLessThan(1000 * nodes.length);
    expect(proofSemanticSignature({ applications: [...nodes].reverse(), root: ref(nodes.at(-1)!) })).toBe(signature);
  });

  it('keeps quality and semantic tie signatures independent of screen grouping and metadata print flags', () => {
    const snapshot = world();
    const admitted = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const computed = application(snapshot, metric, [ref(admitted)], [X]);
    const finished = application(snapshot, answer, [ref(computed)], [GOAL]);
    const apps = [admitted, computed, finished],
      rules = [source(), calculation(metric, [R], [X]), graphRule(answer, [X], [GOAL])];
    const payload = candidate(apps),
      result = replay(snapshot, payload.candidate, payload.store, rules, {}, fixtureAuthority, { context });
    if (!result.ok) throw Error(result.error);
    const whole = buildRenderPlan(snapshot, result.proof, rules);
    const split = buildRenderPlan(snapshot, result.proof, rules, {
      policy: { id: 'split', split: (block) => block.applications.map((app) => [app.id]) },
    });
    expect(whole.blocks.length).toBeLessThan(split.blocks.length);
    const signature = proofSemanticSignature(result.proof);
    expect(proofSemanticSignature({ ...result.proof, applications: [...apps].reverse() })).toBe(signature);
    expect(
      compareProofRank(
        { cost: result.proof.quality!.cost, blocks: 1, signature },
        { cost: result.proof.quality!.cost, blocks: 99, signature },
      ),
    ).toBe(0);
    expect(
      quality(
        snapshot,
        apps,
        rules.map((rule) => ({ ...rule, print: 'step' })),
      ),
    ).toEqual(result.proof.quality);
    expect(stableKey(result.proof.quality)).not.toContain('blocks');
  });
});
