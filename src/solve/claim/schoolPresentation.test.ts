import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize } from 'node:v8';
import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { RAD_ZERO, radAdd, radEq, radFromInt, radMul, radSquare, type Rad } from '../../math/rad';
import { radToPlain } from '../../math/format';
import { rat } from '../../math/rational';
import { application, fixed, ref } from './core.testSupport';
import { canonicalSurfaceTerms, freezeSnapshot, stableKey } from './identity';
import { applicationCost } from './policy';
import { buildGraphRenderPlan } from './renderGraph';
import { resolvePoint } from './truth';
import {
  checkSchoolPresentation,
  prepareSchoolPresentation,
  schoolEvidenceKey,
  schoolPresentationGraph,
  schoolScalarKey,
} from './schoolPresentation';
import type { CheckedSchoolPresentation, SchoolPresentation, SchoolScalarReference } from './schoolPresentationTypes';
import type { Application, Claim, ProofSnapshot, ReplayedProof, RuleRegistry } from './types';
import { SOLID_RULES, composeSolidRules } from '../solids/registry';
import { SOLID_MEASURE_RULES } from '../rules/solidMeasures';
import { createFigureSnapshot } from '../rules/figureSources';
import { metricIsoscelesAltitude } from '../rules/elementaryMetric';

const context = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } as const;
const long = q('15-sqrt(2)+sqrt(3)/7+sqrt(5)-sqrt(7)/3+sqrt(11)+sqrt(13)');
const registry = composeSolidRules(SOLID_RULES, SOLID_MEASURE_RULES, [metricIsoscelesAltitude]);
function proofFor(
  snapshot: ProofSnapshot,
  apps: readonly Application[],
  rules: RuleRegistry,
  proofContext: ReplayedProof['context'] = context,
): ReplayedProof {
  return {
    snapshot: snapshot.id,
    context: proofContext,
    applications: apps,
    root: ref(apps.at(-1)!),
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: apps.reduce(
      (sum, app) =>
        sum +
        applicationCost(
          rules.find((rule) => rule.id === app.rule)!,
          app,
          proofContext,
        ),
      0,
    ),
  };
}
/** Isolated presentation boundary, not source admission or a complete geometric theorem. */
function fixture(values: readonly Rad[] = [long], surface = false) {
  const claims: Claim[] = values.map((value) => ({ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C'], value }));
  const snapshot = freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(0, 1, 0) },
    planes: {},
    sources: Object.fromEntries(
      claims.map((claim, i) => [`given${i}`, { claim, origin: { kind: 'template' as const, clause: 'isolated-display-fixture' } }]),
    ),
    reservedNames: ['q1', 'q₂', 'a', 'S', 'V'],
  });
  const apps = claims.map((claim, i) => application(snapshot, { kind: 'source.admit', source: `given${i}` }, [], [claim]));
  if (surface)
    apps.push(
      application(
        snapshot,
        { kind: 'solid.surface-sum', vertices: ['A', 'B', 'C'], faces: claims.map(() => ['A', 'B', 'C']) },
        apps.map((a) => ref(a)),
        [
          {
            kind: 'solid-surface-area',
            vertices: ['A', 'B', 'C'],
            terms: values.map((radicand, i) => ({ coefficient: rat(i + 1, i + 2), radicand })),
          },
        ],
      ),
    );
  const proof = proofFor(snapshot, apps, registry);
  return { snapshot, proof };
}
function submitted(checked: CheckedSchoolPresentation): SchoolPresentation {
  return structuredClone({ mode: checked.mode, expandOwners: checked.expandOwners, nodes: checked.nodes });
}
function assertGraph(checked: CheckedSchoolPresentation) {
  const graph = schoolPresentationGraph(checked);
  const plan = buildGraphRenderPlan(graph, { anchors: new Set(graph.order) });
  expect(plan.cost).toBe(checked.proof.cost);
  expect(plan.blocks.flatMap((block) => block.applications.map((node) => node.id)).sort()).toEqual([...graph.order].sort());
  expect(checked.completion.size).toBe(checked.proof.applications.length);
  const allRefs = [checked.root, ...checked.proof.applications.flatMap((app) => app.premises)];
  expect([...checked.coverage.keys()].sort()).toEqual([...new Set(allRefs.map(schoolEvidenceKey))].sort());
  for (const app of checked.proof.applications) {
    const first = checked.nodes.find((node) => node.owner === app.id)!;
    for (const premise of app.premises) expect(graph.dependencies.get(first.id)!.has(checked.completion.get(premise.app)!)).toBe(true);
  }
  for (const [id, meta] of checked.metadata) {
    if (meta.profile.kind === 'scalar') expect(meta.profile.summands).toBeLessThanOrEqual(2);
    for (const name of meta.symbolUses) expect(graph.ancestry.get(id)!.has(checked.symbols.get(name)!.node)).toBe(true);
  }
}
/** Evaluate only prefix/alias arithmetic independently, keeping original signs and rationals. */
function prefixValue(checked: CheckedSchoolPresentation, value: SchoolScalarReference): Rad {
  if (value.kind === 'literal') return checked.scalars.get(schoolScalarKey(value.slot))!.value;
  if (value.kind === 'term') return { terms: [checked.scalars.get(schoolScalarKey(value.slot))!.value.terms[value.index]] };
  if (value.kind !== 'symbol') throw Error('Not a scalar prefix');
  const definition = checked.symbols.get(value.symbol)!;
  if (definition.value.kind === 'scalar') return prefixValue(checked, definition.value.value);
  if (definition.value.kind === 'sum')
    return definition.value.values.reduce((sum, term) => radAdd(sum, prefixValue(checked, term)), RAD_ZERO);
  throw Error('Not a prefix definition');
}

describe('checked school scalar presentation', () => {
  it('covers signed rational terms exactly, without a term admission cap or extra mathematical cost', () => {
    const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
    for (const size of [3, 6, 12]) {
      const value = q(
        `100+${primes
          .slice(0, size)
          .map((p, i) => `${i % 2 ? '-' : ''}sqrt(${p})/${i + 1}`)
          .join('+')
          .replaceAll('+-', '-')}`,
      );
      const f = fixture([value]);
      const checked = prepareSchoolPresentation(f.snapshot, f.proof, registry);
      assertGraph(checked);
      const slot = [...checked.scalars.values()][0].slot,
        alias = checked.aliases.get(schoolScalarKey(slot))!;
      expect(radEq(prefixValue(checked, alias), value)).toBe(true);
      expect(checked.cost).toBe(0);
      expect(checked.nodes.filter((n) => n.payload.kind === 'scalar-prefix')).toHaveLength(value.terms.length - 1);
      expect(checked.symbols.has('q_{1}')).toBe(false);
      expect(checked.symbols.has('q_{2}')).toBe(false);
      expect(checkSchoolPresentation(f.snapshot, f.proof, registry, submitted(checked)).nodes).toEqual(checked.nodes);
    }
  });

  it('keeps zero, rational, cancellation and two-term values in whole applications', () => {
    for (const value of [RAD_ZERO, q('7/13'), q('sqrt(2)-sqrt(2)'), q('3-sqrt(2)')]) {
      const f = fixture([value]),
        checked = prepareSchoolPresentation(f.snapshot, f.proof, registry);
      expect(checked.nodes).toHaveLength(1);
      expect(checked.nodes[0].payload).toEqual({ kind: 'operation', phase: 'whole' });
      assertGraph(checked);
    }
  });

  it('supports explicit template overflow without changing the automatic small branch', () => {
    const f = fixture([q('7/13')]);
    const normal = prepareSchoolPresentation(f.snapshot, f.proof, registry);
    const expanded = prepareSchoolPresentation(f.snapshot, f.proof, registry, 'canonical', [f.proof.root.app]);
    expect(normal.nodes).toHaveLength(1);
    expect(expanded.nodes.map((n) => n.payload.kind)).toEqual(['operation', 'result']);
    expect(expanded.cost).toBe(normal.cost);
    assertGraph(expanded);
    expect(checkSchoolPresentation(f.snapshot, f.proof, registry, submitted(expanded)).nodes).toEqual(expanded.nodes);
    expect(() => prepareSchoolPresentation(f.snapshot, f.proof, registry, 'canonical', ['foreign'])).toThrow();
  });

  it('covers every nonextractable root, coefficient, sum term and complete owner', () => {
    const f = fixture([long, q('20-sqrt(2)+sqrt(7)'), q('7/3')], true);
    const checked = prepareSchoolPresentation(f.snapshot, f.proof, registry);
    assertGraph(checked);
    const root = f.proof.root;
    const terms = checked.nodes.filter((n) => n.owner === root.app && n.payload.kind === 'surface-term');
    expect(terms).toHaveLength(3);
    expect(terms.map((n) => checked.metadata.get(n.id)!.value)).toMatchObject([
      { kind: 'weighted-root', coefficient: rat(1, 2) },
      { kind: 'weighted-root', coefficient: rat(2, 3) },
      { kind: 'weighted-root', coefficient: rat(3, 4) },
    ]);
    expect(checked.nodes.filter((n) => n.payload.kind === 'surface-prefix')).toHaveLength(2);
    expect(checked.nodes.at(-1)!.id).toBe(checked.rootCompletion);
    expect(checked.coverage.get(schoolEvidenceKey(root))).toBe(checked.rootCompletion);
    expect(schoolPresentationGraph(checked).ancestry.get(checked.rootCompletion)!.size).toBe(checked.nodes.length - 1);
  });

  it('keeps numerically equal face values separate without retained congruence transfers', () => {
    const f = fixture([long, long], true),
      old = f.proof.applications.at(-1)!;
    const output = old.outputs[0];
    if (output.kind !== 'solid-surface-area') throw Error('surface');
    const root = application(f.snapshot, old.binding, old.premises, [
      { ...output, terms: canonicalSurfaceTerms([{ coefficient: rat(2), radicand: long }])! },
    ]);
    const proof = proofFor(f.snapshot, [...f.proof.applications.slice(0, -1), root], registry);
    const checked = prepareSchoolPresentation(f.snapshot, proof, registry, 'operands');
    const groups = checked.nodes.filter((node) => node.payload.kind === 'surface-face-group');
    expect(groups).toHaveLength(2);
    expect(groups.map((node) => checked.metadata.get(node.id)!.value)).toMatchObject([
      { kind: 'multiple', coefficient: rat(1) },
      { kind: 'multiple', coefficient: rat(1) },
    ]);
    assertGraph(checked);
  });

  it('rejects skipped/repeated ranges, forward aliases, injected metadata and forged owners or phases', () => {
    const f = fixture([long, radAdd(long, radFromInt(1))], true);
    const checked = prepareSchoolPresentation(f.snapshot, f.proof, registry);
    const change = (mutate: (data: { mode: string; nodes: Record<string, unknown>[] }) => void) => {
      const data = structuredClone(submitted(checked)) as unknown as { mode: string; nodes: Record<string, unknown>[] };
      mutate(data);
      expect(() => checkSchoolPresentation(f.snapshot, f.proof, registry, data as unknown as SchoolPresentation)).toThrow();
    };
    change((data) => {
      data.nodes.splice(2, 1);
    });
    change((data) => {
      data.nodes.push(data.nodes[2]);
    });
    change((data) => {
      data.nodes[1].owner = 'foreign';
    });
    change((data) => {
      data.nodes[1].introduces = ['A'];
    });
    change((data) => {
      data.nodes[1].coverage = undefined;
    });
    change((data) => {
      data.nodes[0].payload = { kind: 'operation', phase: 'invented-theorem' };
    });
    for (const field of ['prefixEnd', 'previous', 'slot'])
      change((data) => {
        const node = data.nodes.find((n) => (n.payload as { kind: string }).kind === 'scalar-prefix')!;
        node.payload = { ...(node.payload as object), [field]: field === 'prefixEnd' ? 99 : 'foreign' };
      });
    change((data) => {
      const node = data.nodes.find((n) => (n.payload as { kind: string }).kind === 'scalar-alias')!;
      node.payload = { ...(node.payload as object), prefix: data.nodes.at(-1)!.id };
    });
    change((data) => {
      const node = data.nodes.find((n) => (n.payload as { kind: string }).kind === 'surface-term')!;
      node.payload = { ...(node.payload as object), coefficient: rat(42) };
    });
    expect(() => schoolPresentationGraph({ ...checked })).toThrow('has not been checked');
  });

  it('rejects stale proof/source identity, wrong evidence and altered cost before projecting', () => {
    const f = fixture();
    expect(() => prepareSchoolPresentation(f.snapshot, { ...f.proof, cost: f.proof.cost + 1 }, registry)).toThrow('cost');
    expect(() => prepareSchoolPresentation(f.snapshot, { ...f.proof, root: { ...f.proof.root, output: 99 } }, registry)).toThrow('fact');
    expect(() => prepareSchoolPresentation(f.snapshot, { ...f.proof, root: { ...f.proof.root, fact: 'foreign' } }, registry)).toThrow(
      'fact',
    );
    expect(() => prepareSchoolPresentation({ ...f.snapshot, reservedNames: ['tampered'] }, f.proof, registry)).toThrow('snapshot');
    const sourceApp = f.proof.applications[0];
    const forged = application(
      f.snapshot,
      sourceApp.binding,
      [],
      [{ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C'], value: radAdd(long, radFromInt(1)) }],
    );
    expect(() => prepareSchoolPresentation(f.snapshot, proofFor(f.snapshot, [forged], registry), registry)).toThrow('source origin');
  });

  it('derives introductions once and refuses coincident/free auxiliary use or multi-introduction grouping', () => {
    const snapshot = freezeSnapshot({
      points: {
        A: fixed(0, 0, 0),
        B: fixed(2, 0, 0),
        C: fixed(0, 2, 0),
        M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
        N: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'M', b: 'C' } },
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const m = application(
      snapshot,
      { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' },
      [],
      [{ kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') }],
      ['M'],
    );
    const n = application(
      snapshot,
      { kind: 'construction.midpoint', point: 'N', a: 'M', b: 'C' },
      [ref(m)],
      [{ kind: 'division', point: 'N', a: 'M', b: 'C', t: q('1/2') }],
      ['N'],
    );
    const checked = prepareSchoolPresentation(snapshot, proofFor(snapshot, [m, n], registry), registry);
    const expanded = prepareSchoolPresentation(snapshot, proofFor(snapshot, [m, n], registry), registry, 'canonical', [m.id, n.id]);
    expect(expanded.nodes.filter((node) => node.introduces.length)).toHaveLength(2);
    expect(expanded.nodes.filter((node) => node.payload.kind === 'result').every((node) => node.introduces.length === 0)).toBe(true);
    assertGraph(expanded);
    expect([...checked.introductions.keys()].sort()).toEqual(['M', 'N']);
    const graph = schoolPresentationGraph(checked);
    expect(() => graph.checkIntroductions(graph.order, true)).toThrow('requires a section');
    expect(() => graph.checkIntroductions([graph.order[0]], true)).not.toThrow();
    const free = application(snapshot, n.binding, [], n.outputs, n.introduces);
    expect(() => prepareSchoolPresentation(snapshot, proofFor(snapshot, [free], registry), registry)).toThrow('introduction outside');
    const missing = application(snapshot, n.binding, [ref(m)], n.outputs, []);
    expect(() => prepareSchoolPresentation(snapshot, proofFor(snapshot, [m, missing], registry), registry)).toThrow('introduction outside');
  });

  it('keeps semantic signatures independent of display names and scalar symbol allocation', () => {
    const f = fixture(),
      original = prepareSchoolPresentation(f.snapshot, f.proof, registry);
    const { id: _id, ...fields } = f.snapshot;
    const snapshot = freezeSnapshot({
      ...fields,
      reservedNames: [],
      points: Object.fromEntries(Object.entries(fields.points).map(([id, point]) => [id, { ...point, name: `Teacher ${id}` }])),
    });
    const old = f.proof.applications[0],
      app = application(snapshot, old.binding, [], old.outputs);
    const renamed = prepareSchoolPresentation(snapshot, proofFor(snapshot, [app], registry), registry);
    expect([...renamed.signatures.values()]).toEqual([...original.signatures.values()]);
    expect([...renamed.symbols.keys()]).not.toEqual([...original.symbols.keys()]);
    const blocks = (checked: CheckedSchoolPresentation) => {
      const graph = schoolPresentationGraph(checked);
      return buildGraphRenderPlan(graph, { anchors: new Set(graph.order) }).blocks.map((block) => block.id);
    };
    expect(blocks(renamed)).toEqual(blocks(original));
  });

  it('does not mutate input proofs or let submitted completion replace reconstruction', () => {
    const f = fixture(),
      before = stableKey(f);
    const checked = prepareSchoolPresentation(f.snapshot, f.proof, registry);
    const bad = { ...submitted(checked), completion: new Map([[f.proof.root.app, checked.nodes[0].id]]) };
    expect(() => checkSchoolPresentation(f.snapshot, f.proof, registry, bad)).toThrow();
    expect(stableKey(f)).toBe(before);
    const graph = schoolPresentationGraph(checked);
    (checked.completion as Map<string, string>).clear();
    expect(graph.order.at(-1)).toBe(checked.rootCompletion);
  });
});

// Opt-in, fixed retained certificates only: no solver, enumeration, replay or corpus run.
const cacheDir = process.env.SCHOOL_PRESENTATION_CACHE_DIR;
type Cached = { outcome: { snapshot: ProofSnapshot; proof: ReplayedProof; renderPlan: unknown } };
function cached(name: string): Cached['outcome'] {
  return (deserialize(readFileSync(join(cacheDir!, `${name}.bin`))) as Cached).outcome;
}
describe.skipIf(!cacheDir)('six retained S1 certificates', () => {
  it.each(['cube-surface', 'box-surface', 'prism6-surface-area', 'pyramid3-surface', 'tetra-surface', 'school-octahedron-surface-area'])(
    'preserves %s owner/cost/ancestry and every cached legacy byte',
    (name) => {
      const saved = cached(name),
        before = stableKey(saved);
      for (const mode of ['canonical', 'operands'] as const) {
        const checked = prepareSchoolPresentation(saved.snapshot, saved.proof, registry, mode);
        assertGraph(checked);
        expect(checked.cost).toBe(saved.proof.cost);
        expect(checkSchoolPresentation(saved.snapshot, saved.proof, registry, submitted(checked)).rootCompletion).toBe(
          checked.rootCompletion,
        );
        const reversed = prepareSchoolPresentation(
          saved.snapshot,
          { ...saved.proof, applications: [...saved.proof.applications].reverse() },
          registry,
          mode,
        );
        expect(reversed.nodes).toEqual(checked.nodes);
      }
      expect(stableKey(saved)).toBe(before);
    },
  );

  it('uses the cube certificate with the original 57-term face square, not a whole-surface square', () => {
    const saved = cached('cube-surface'),
      edge = '2*(1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)+sqrt(13))';
    const scene = templateScene('cube', { a: edge });
    const snapshot = createFigureSnapshot(scene, saved.snapshot.admission!.selected, saved.snapshot.planes, {})!;
    expect(snapshot).not.toBeNull();
    const apps: Application[] = [],
      replacements = new Map<string, Application>();
    // Re-evaluate only the fixed retained applications' explicit primitive checks at the new scale.
    for (const old of saved.proof.applications) {
      const premises = old.premises.map((p) => ref(replacements.get(p.app)!, p.output));
      const claims = premises.map((p) => apps.find((a) => a.id === p.app)!.outputs[p.output]);
      const result = registry.find((rule) => rule.id === old.rule)!.check(snapshot, old.binding, claims);
      expect(result, old.rule).not.toBeNull();
      const app = application(snapshot, old.binding, premises, result!.outputs, result!.introduces);
      apps.push(app);
      replacements.set(old.id, app);
    }
    const proof = proofFor(snapshot, apps, registry, saved.proof.context),
      root = apps.at(-1)!.outputs[proof.root.output];
    expect(root.kind).toBe('solid-surface-area');
    if (root.kind !== 'solid-surface-area') throw Error('surface');
    const areaSquare = radSquare(radSquare(q(edge)));
    expect(areaSquare.terms).toHaveLength(57);
    expect(root.terms).toEqual([{ coefficient: rat(6), radicand: areaSquare }]);
    expect(radEq(root.terms[0].radicand, radMul(q('36'), areaSquare))).toBe(false);
    const artifact = JSON.parse(readFileSync(join(cacheDir!, '..', 'solid-measures-overflow.json'), 'utf8')) as { areaSquared: string };
    expect(radToPlain(areaSquare)).toBe(artifact.areaSquared);
    const canonical = prepareSchoolPresentation(snapshot, proof, registry, 'canonical');
    const operands = prepareSchoolPresentation(snapshot, proof, registry, 'operands');
    for (const checked of [canonical, operands]) {
      assertGraph(checked);
      expect(checked.cost).toBe(saved.proof.cost);
    }
    expect(operands.nodes.length).toBeLessThan(canonical.nodes.length);
    expect(operands.nodes.some((n) => n.payload.kind === 'result' && n.payload.form === 'rectangle-product')).toBe(true);
    const groups = operands.nodes.filter((n) => n.payload.kind === 'surface-face-group');
    expect(groups).toHaveLength(1);
    expect(operands.metadata.get(groups[0].id)!.value).toMatchObject({ kind: 'multiple', coefficient: rat(6) });
    expect(operands.nodes.some((n) => n.owner === proof.root.app && n.payload.kind === 'scalar-prefix')).toBe(false);
    const data = submitted(operands),
      source = data.nodes.find((n) => n.payload.kind === 'scalar-prefix' && n.payload.slot.kind === 'source-length')!;
    expect(source).toBeDefined();
    if (
      source.payload.kind !== 'scalar-prefix' ||
      source.payload.slot.kind !== 'source-length' ||
      source.payload.slot.selector.kind !== 'box-edge'
    )
      throw Error('box source');
    const wrongAxis = (source.payload.slot.selector.axis + 1) % 3;
    const altered = data.nodes.map((n) =>
      n === source
        ? {
            ...n,
            payload: {
              ...n.payload,
              slot: { ...(n.payload.kind === 'scalar-prefix' ? n.payload.slot : {}), selector: { kind: 'box-edge', axis: wrongAxis } },
            },
          }
        : n,
    );
    expect(() => checkSchoolPresentation(snapshot, proof, registry, { ...data, nodes: altered } as SchoolPresentation)).toThrow();
  });
});
