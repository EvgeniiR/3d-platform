import { describe, expect, it } from 'vitest';
import { displayName } from '../../math/format';
import { radFromInt, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { v3int } from '../../math/vec3';
import { setAppLocale } from '../../i18n/locale';
import { applicationId, factKey, freezeSnapshot } from './identity';
import { claimPoints, resolvePoint } from './truth';
import { buildRenderPlan, renderProof } from './render';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { fixtureAuthority } from './core.testSupport';
import type {
  Application,
  BlockTemplate,
  Claim,
  EvidenceRef,
  ProofSnapshot,
  RenderPlan,
  RenderPolicy,
  ReplayedProof,
  RuleBinding,
  RuleId,
  RuleRegistry,
  SnapshotInput,
  Triple,
} from './types';

const half = radFromRat(rat(1n, 2n));
const ref = (app: Application, output = 0): EvidenceRef => ({ app: app.id, output, fact: factKey(app.outputs[output]) });
function application(
  snapshot: ProofSnapshot,
  binding: RuleBinding,
  outputs: Claim[],
  premises: EvidenceRef[] = [],
  introduces: string[] = [],
): Application {
  const record = { snapshot: snapshot.id, rule: binding.kind, revision: 1 as const, binding, outputs, premises, introduces };
  return Object.freeze({ ...record, id: applicationId(record) });
}
function rulesFor(
  apps: readonly Application[],
  steps: readonly RuleId[] = ['construction.midpoint'],
  costs: Partial<Record<RuleId, number>> = {},
): RuleRegistry {
  return [...new Set(apps.map((app) => app.rule))].map((id) => ({
    id,
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: costs[id] ?? 0,
    print: steps.includes(id) ? 'step' : 'inline',
    *propose() {},
    check: () => null,
  }));
}
/** Isolated renderer fixtures represent the output boundary of replay, not a theorem registry. */
function proofFor(snapshot: ProofSnapshot, apps: readonly Application[], rules: RuleRegistry): ReplayedProof {
  return {
    context: PILOT_PROOF_CONTEXT,
    snapshot: snapshot.id,
    root: ref(apps.at(-1)!),
    applications: apps,
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: apps.reduce((sum, app) => sum + rules.find((rule) => rule.id === app.rule)!.cost + 2 * app.introduces.length, 0),
  };
}
function fixture(size = 2, reversed = false, renamed = false) {
  const points: SnapshotInput['points'] = {
    A: { origin: 'given', name: renamed ? 'Authored A' : 'A', definition: { kind: 'fixed', position: v3int(-size, 0, 0) } },
    B: { origin: 'given', name: 'B', definition: { kind: 'fixed', position: v3int(size, 0, 0) } },
    C: { origin: 'given', name: 'C', definition: { kind: 'fixed', position: v3int(0, size, 0) } },
    unrelated: { origin: 'given', name: 'M', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
    authored: { origin: 'given', name: 'Teacher midpoint', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
    midpoint: { origin: 'auxiliary', preferredName: 'M', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
    next: { origin: 'auxiliary', preferredName: 'H', definition: { kind: 'midpoint', a: 'midpoint', b: 'C' } },
  };
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(reversed ? Object.entries(points).reverse() : Object.entries(points)),
    planes: { base: { triple: ['A', 'B', 'C'], displayOrder: ['C', 'B', 'A'] } },
    sources: {},
    reservedNames: reversed ? ['H', 'O', 'M1'] : ['M1', 'O', 'H'],
  });
  const seed = application(snapshot, { kind: 'source.admit', source: 'side' }, [
    { kind: 'length-sq', segment: ['A', 'B'], value: radFromInt(4 * size * size) },
    { kind: 'in-plane', point: 'A', plane: 'base' },
  ]);
  const midpoint = application(
    snapshot,
    { kind: 'construction.midpoint', point: 'midpoint', a: 'A', b: 'B' },
    [{ kind: 'division', point: 'midpoint', a: 'A', b: 'B', t: half }],
    [ref(seed)],
    ['midpoint'],
  );
  const membership = application(
    snapshot,
    { kind: 'incidence.affine', point: 'midpoint', carrier: { kind: 'plane', plane: 'base' } },
    [{ kind: 'in-plane', point: 'midpoint', plane: 'base' }],
    [ref(midpoint), ref(seed, 1)],
  );
  const next = application(
    snapshot,
    { kind: 'construction.midpoint', point: 'next', a: 'midpoint', b: 'C' },
    [{ kind: 'division', point: 'next', a: 'midpoint', b: 'C', t: half }],
    [ref(membership)],
    ['next'],
  );
  const close = application(
    snapshot,
    { kind: 'distance.zero', point: 'next', plane: 'base' },
    [{ kind: 'distance-sq', point: 'next', plane: 'base', value: radFromInt(0) }],
    [ref(next)],
  );
  const applications = [seed, midpoint, membership, next, close];
  const rules = rulesFor(applications);
  const original = proofFor(snapshot, applications, rules);
  const proof = { ...original, applications: reversed ? [...applications].reverse() : applications };
  const plan = buildRenderPlan(snapshot, proof, rules);
  const template: BlockTemplate = (block, context) => {
    const uses = [...new Set(block.applications.flatMap((app) => app.outputs.flatMap((claim) => claimPoints(snapshot, claim))))];
    const points = uses.map((id) => context.point(id));
    const construction = block.applications.find((app) => app.binding.kind === 'construction.midpoint')!.binding;
    if (construction.kind !== 'construction.midpoint') throw new Error('Missing test construction');
    const name = context.point(block.defines!).name;
    const a = context.point(construction.a).name;
    const b = context.point(construction.b).name;
    return {
      title: `Construction ${name}`,
      lines: [`${a}${name} = ${name}${b} = ${a}${b}/2`],
      note: 'The midpoint divides its segment into two equal parts.',
      uses,
      cues: points.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' as const })),
    };
  };
  return { snapshot, proof, rules, plan, template, applications };
}
function changeBlock(plan: RenderPlan, index: number, patch: Partial<RenderPlan['blocks'][number]>): RenderPlan {
  return { ...plan, blocks: plan.blocks.map((block, i) => (i === index ? { ...block, ...patch } : block)) };
}

describe('proof render planning', () => {
  it('keeps related inline measurements together and splits their metric consumer with rebuilt dependencies', () => {
    const { snapshot } = fixture();
    const seed = application(snapshot, { kind: 'source.admit', source: 'edges' }, [
      { kind: 'length-sq', segment: ['A', 'B'], value: radFromInt(16) },
    ]);
    const lengths = ['A', 'B', 'C'].map((at) =>
      application(
        snapshot,
        { kind: 'metric.pythagoras', at, a: 'A', b: 'C' },
        [{ kind: 'length-sq', segment: ['A', 'C'], value: radFromInt(8) }],
        [ref(seed)],
      ),
    );
    const area = application(
      snapshot,
      { kind: 'area.heron', triangle: ['A', 'B', 'C'] },
      [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: radFromInt(16) }],
      lengths.map((app) => ref(app)),
    );
    const apps = [seed, ...lengths, area],
      rules = rulesFor(apps, ['area.heron'], { 'metric.pythagoras': 1, 'area.heron': 2 });
    const proof = proofFor(snapshot, apps, rules);
    const policy: RenderPolicy = {
      id: 'lengths-before-area',
      split(block, checked) {
        expect(checked).toBe(proof);
        const calculations = block.applications.filter((app) => app.rule !== 'area.heron').map((app) => app.id);
        return [calculations, [area.id]];
      },
    };
    expect(buildRenderPlan(snapshot, proof, rules).blocks).toHaveLength(1);
    const plan = buildRenderPlan(snapshot, proof, rules, { policy });
    expect(plan.cost).toBe(5);
    expect(plan.blocks).toHaveLength(2);
    expect(plan.blocks[0].applications.filter((app) => app.rule === 'metric.pythagoras')).toHaveLength(3);
    expect(plan.blocks[1].dependsOn).toEqual([plan.blocks[0].id]);
    expect(plan.blocks.flatMap((block) => block.applications)).toHaveLength(apps.length);
    const identity: RenderPolicy = { id: 'other-layout-role', split: (block) => [block.applications.map((app) => app.id)] };
    expect(buildRenderPlan(snapshot, proof, rules, { policy: identity })).toEqual(buildRenderPlan(snapshot, proof, rules));
  });

  it('rejects incomplete, repeated, foreign and empty presentation partitions', () => {
    const f = fixture();
    const policies: RenderPolicy['split'][] = [
      () => [],
      (block) => [[], block.applications.map((app) => app.id)],
      (block) => [block.applications.slice(1).map((app) => app.id)],
      (block) => [[block.applications[0].id], block.applications.map((app) => app.id)],
      (block) => [[...block.applications.slice(1).map((app) => app.id), 'foreign']],
      () => [f.applications.map((app) => app.id)],
    ];
    for (const split of policies)
      expect(() => buildRenderPlan(f.snapshot, f.proof, f.rules, { policy: { id: 'invalid', split } })).toThrow(/partition/);
  });

  it('rejects a nonconvex refinement even though the original block and proof are acyclic', () => {
    const { snapshot } = fixture();
    const a = application(snapshot, { kind: 'source.admit', source: 'a' }, [{ kind: 'in-plane', point: 'A', plane: 'base' }]);
    const b = application(
      snapshot,
      { kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'base' } },
      [{ kind: 'in-plane', point: 'B', plane: 'base' }],
      [ref(a)],
    );
    const c = application(
      snapshot,
      { kind: 'distance.zero', point: 'C', plane: 'base' },
      [{ kind: 'distance-sq', point: 'C', plane: 'base', value: radFromInt(0) }],
      [ref(b)],
    );
    const apps = [a, b, c],
      rules = rulesFor(apps, []),
      proof = proofFor(snapshot, apps, rules);
    expect(buildRenderPlan(snapshot, proof, rules).blocks).toHaveLength(1);
    expect(() => buildRenderPlan(snapshot, proof, rules, { policy: { id: 'nonconvex', split: () => [[a.id, c.id], [b.id]] } })).toThrow(
      /cyclic block/,
    );
  });

  it('preserves canonical partition IDs over dimension, application and partition ordering', () => {
    let expected: string[] | undefined;
    for (const size of [1, 2, 7])
      for (const reversed of [false, true]) {
        const f = fixture(size, reversed);
        const proof = f.proof;
        const policy: RenderPolicy = {
          id: 'single-application-fixture',
          split: (block) => (reversed ? [...block.applications].reverse() : block.applications).map((app) => [app.id]),
        };
        const plan = buildRenderPlan(f.snapshot, proof, reversed ? [...f.rules].reverse() : f.rules, { policy });
        const ids = plan.blocks.map((block) => block.id);
        expected ??= ids;
        expect(ids).toEqual(expected);
        expect(plan.blocks.filter((block) => block.defines).map((block) => block.defines)).toEqual(['midpoint', 'next']);
      }
  });

  it('keeps introductions before uses, one per block, and folds shared facts only once', () => {
    const f = fixture();
    expect(f.plan.blocks).toHaveLength(2);
    expect(f.plan.cost).toBe(4);
    expect(f.plan.blocks.map((block) => block.defines)).toEqual(['midpoint', 'next']);
    expect(f.plan.blocks[1].dependsOn).toEqual([f.plan.blocks[0].id]);
    expect(f.plan.blocks.flatMap((block) => block.applications)).toHaveLength(f.applications.length);
    expect(new Set(f.plan.blocks.flatMap((block) => block.applications.map((app) => app.id))).size).toBe(f.applications.length);
    expect(Object.isFrozen(f.plan.blocks)).toBe(true);
  });

  it('rejects A/C contraction of A→B→C and A→D while retaining shared A and valid citations', () => {
    const { snapshot } = fixture();
    const a = application(snapshot, { kind: 'source.admit', source: 'A' }, [{ kind: 'in-plane', point: 'A', plane: 'base' }]);
    const b = application(
      snapshot,
      { kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'base' } },
      [{ kind: 'in-plane', point: 'B', plane: 'base' }],
      [ref(a)],
    );
    const c = application(
      snapshot,
      { kind: 'distance.zero', point: 'B', plane: 'base' },
      [{ kind: 'distance-sq', point: 'B', plane: 'base', value: radFromInt(0) }],
      [ref(b)],
    );
    const d = application(
      snapshot,
      { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: 'base' },
      [{ kind: 'line-in-plane', line: ['A', 'C'], plane: 'base' }],
      [ref(a)],
    );
    const apps = [a, b, c, d];
    const rules = rulesFor(apps, ['incidence.definition', 'distance.zero', 'incidence.line-in-plane'], { 'source.admit': 4 });
    const proof = proofFor(snapshot, apps, rules);
    expect(() => buildRenderPlan(snapshot, proof, rules, { requestedGroups: [[a.id, c.id]] })).toThrow(/acyclic quotient/);
    const plan = buildRenderPlan(snapshot, proof, rules);
    expect(plan.cost).toBe(4);
    expect(plan.blocks.flatMap((block) => block.applications).filter((app) => app.id === a.id)).toHaveLength(1);
    const seen = new Set<string>();
    for (const block of plan.blocks) {
      expect(block.dependsOn.every((id) => seen.has(id))).toBe(true);
      seen.add(block.id);
    }
    const blockA = plan.blocks.find((block) => block.applications.includes(a))!;
    const blockD = plan.blocks.find((block) => block.applications.includes(d))!;
    if (blockD !== blockA) expect(blockD.dependsOn).toContain(blockA.id);
  });

  it('tries a later consuming block when the first contraction would create a cycle', () => {
    const { snapshot } = fixture();
    // A→B→C and A→D→C: after B folds into C, A must fold into D, not B/C.
    // Vary semantic signatures so either direct consumer can occur first in the stable order.
    for (let variant = 0; variant < 16; variant++) {
      const a = application(snapshot, { kind: 'source.admit', source: `shared-${variant}` }, [
        { kind: 'in-plane', point: 'A', plane: 'base' },
      ]);
      const b = application(
        snapshot,
        { kind: 'incidence.definition', point: 'B', carrier: { kind: 'plane', plane: 'base' } },
        [{ kind: 'in-plane', point: 'B', plane: 'base' }],
        [ref(a)],
      );
      const d = application(
        snapshot,
        { kind: 'distance.zero', point: 'A', plane: 'base' },
        [{ kind: 'distance-sq', point: 'A', plane: 'base', value: radFromInt(0) }],
        [ref(a)],
      );
      const c = application(
        snapshot,
        { kind: 'distance.perpendicular', point: 'B', foot: 'A', plane: 'base' },
        [{ kind: 'distance-sq', point: 'B', plane: 'base', value: radFromInt(0) }],
        [ref(b), ref(d)],
      );
      const apps = [a, b, d, c];
      const rules = rulesFor(apps, ['distance.zero', 'distance.perpendicular'], { 'source.admit': 4 });
      const proof = proofFor(snapshot, apps, rules);
      const plan = buildRenderPlan(snapshot, proof, rules);
      expect(plan.blocks).toHaveLength(2);
      expect(plan.blocks[0].applications).toEqual([a, d]);
      expect(plan.blocks[1].applications).toEqual([b, c]);
      expect(plan.blocks[1].dependsOn).toEqual([plan.blocks[0].id]);
      expect(plan.cost).toBe(4);
      const shuffled = buildRenderPlan(snapshot, { ...proof, applications: [...apps].reverse() }, [...rules].reverse());
      expect(shuffled).toEqual(plan);
    }
  });

  it('rejects merging two introductions, repeated applications and mismatched costs', () => {
    const f = fixture();
    expect(() =>
      buildRenderPlan(f.snapshot, f.proof, f.rules, { requestedGroups: [[f.applications[1].id, f.applications[3].id]] }),
    ).toThrow(/introduction boundary/);
    expect(() => buildRenderPlan(f.snapshot, { ...f.proof, applications: [...f.proof.applications, f.applications[0]] }, f.rules)).toThrow(
      /unique/,
    );
    expect(() => buildRenderPlan(f.snapshot, { ...f.proof, cost: 8 }, f.rules)).toThrow(/cost mismatch/);
  });

  it('does not repair a point introduced only in an unrelated sibling', () => {
    const f = fixture();
    const wrong = application(f.snapshot, f.applications[4].binding, [...f.applications[4].outputs], [ref(f.applications[0])]);
    const proof = { ...f.proof, applications: [...f.applications.slice(0, 4), wrong], root: ref(wrong) };
    expect(() => buildRenderPlan(f.snapshot, proof, f.rules)).toThrow(/outside premise ancestry/);
  });

  it('gives an inline root without any printed consumer its own closing block', () => {
    const f = fixture();
    const apps = [f.applications[0]];
    const proof = proofFor(f.snapshot, apps, f.rules);
    const plan = buildRenderPlan(f.snapshot, proof, f.rules);
    expect(plan.blocks).toHaveLength(1);
    expect(plan.blocks[0].defines).toBeUndefined();
  });

  it('inlines an authored definition while retaining the anchor of a newly introduced point', () => {
    const f = fixture();
    const authored = application(f.snapshot, { kind: 'construction.midpoint', point: 'authored', a: 'A', b: 'B' }, [
      { kind: 'division', point: 'authored', a: 'A', b: 'B', t: half },
    ]);
    const consumer = application(
      f.snapshot,
      { kind: 'distance.zero', point: 'midpoint', plane: 'base' },
      [{ kind: 'distance-sq', point: 'midpoint', plane: 'base', value: radFromInt(0) }],
      [ref(authored), ref(f.applications[1])],
    );
    const apps = [f.applications[0], authored, f.applications[1], consumer];
    const rules = rulesFor(apps, ['construction.midpoint', 'distance.zero']);
    const plan = buildRenderPlan(f.snapshot, proofFor(f.snapshot, apps, rules), rules);
    expect(plan.blocks).toHaveLength(2);
    const declaration = plan.blocks.find((block) => block.applications.includes(authored))!;
    expect(declaration.applications).toContain(consumer);
    expect(declaration.defines).toBeUndefined();
    expect(plan.blocks.find((block) => block.applications.includes(f.applications[1]))!.defines).toBe('midpoint');
  });

  it('makes IDs and order independent of locale, dimensions, authored names and collection order', () => {
    const original = fixture();
    for (const locale of ['ru', 'en'] as const)
      for (const size of [1, 2, 3, 6, 11])
        for (const reverse of [false, true]) {
          setAppLocale(locale);
          const f = fixture(size, reverse, true);
          expect(f.plan.blocks.map((block) => block.id)).toEqual(original.plan.blocks.map((block) => block.id));
          expect(f.plan.blocks.map((block) => block.dependsOn)).toEqual(original.plan.blocks.map((block) => block.dependsOn));
          expect(renderProof(f.snapshot, f.proof, f.plan, f.template).names.A).toBe('Authored A');
        }
  });

  it('changes semantic IDs when the selected reasoning branch changes', () => {
    const f = fixture();
    const changed = application(f.snapshot, { kind: 'source.admit', source: 'other-authority' }, [...f.applications[0].outputs]);
    const rewrite = new Map([[f.applications[0].id, changed]]);
    for (const app of f.applications.slice(1))
      rewrite.set(
        app.id,
        application(
          f.snapshot,
          app.binding,
          [...app.outputs],
          app.premises.map((p) => ref(rewrite.get(p.app)!, p.output)),
          [...app.introduces],
        ),
      );
    const proof = proofFor(f.snapshot, [...rewrite.values()], f.rules);
    expect(buildRenderPlan(f.snapshot, proof, f.rules).blocks.map((block) => block.id)).not.toEqual(f.plan.blocks.map((block) => block.id));
  });
});

describe('proof templates and semantic naming', () => {
  it('allocates auxiliary labels from canonical application order even when partitioning changes introduction block order', () => {
    let reordered = false;
    for (let variant = 0; variant < 12; variant++) {
      const snapshot = freezeSnapshot({
        points: {
          A: { origin: 'given', name: 'A', definition: { kind: 'fixed', position: v3int(-1, 0, 0) } },
          B: { origin: 'given', name: 'B', definition: { kind: 'fixed', position: v3int(1, 0, 0) } },
          C: { origin: 'given', name: 'C', definition: { kind: 'fixed', position: v3int(0, 2, 0) } },
          D: { origin: 'given', name: 'D', definition: { kind: 'fixed', position: v3int(0, 4, 0) } },
          first: { origin: 'auxiliary', preferredName: 'M', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
          second: { origin: 'auxiliary', preferredName: 'M', definition: { kind: 'midpoint', a: 'C', b: 'D' } },
        },
        planes: { base: { triple: ['A', 'B', 'C'] } },
        sources: {},
        reservedNames: [],
      });
      const seed = application(snapshot, { kind: 'source.admit', source: `variant-${variant}` }, [
        { kind: 'in-plane', point: 'A', plane: 'base' },
      ]);
      const first = application(
        snapshot,
        { kind: 'construction.midpoint', point: 'first', a: 'A', b: 'B' },
        [{ kind: 'division', point: 'first', a: 'A', b: 'B', t: half }],
        [ref(seed)],
        ['first'],
      );
      const second = application(
        snapshot,
        { kind: 'construction.midpoint', point: 'second', a: 'C', b: 'D' },
        [{ kind: 'division', point: 'second', a: 'C', b: 'D', t: half }],
        [],
        ['second'],
      );
      const membership = application(
        snapshot,
        { kind: 'incidence.affine', point: 'first', carrier: { kind: 'plane', plane: 'base' } },
        [{ kind: 'in-plane', point: 'first', plane: 'base' }],
        [ref(first)],
      );
      const last = application(
        snapshot,
        { kind: 'metric.equal-segment', first: ['A', 'first'], second: ['C', 'second'] },
        [{ kind: 'length-sq', segment: ['A', 'first'], value: radFromInt(1) }],
        [ref(membership), ref(second)],
      );
      const apps = [seed, first, second, membership, last],
        rules = rulesFor(apps, ['construction.midpoint', 'metric.equal-segment']),
        proof = proofFor(snapshot, apps, rules);
      const original = buildRenderPlan(snapshot, proof, rules);
      const split = buildRenderPlan(snapshot, proof, rules, {
        policy: { id: 'naming-split', split: (block) => block.applications.map((app) => [app.id]) },
      });
      reordered ||=
        original.blocks
          .filter((block) => block.defines)
          .map((block) => block.defines)
          .join() !==
        split.blocks
          .filter((block) => block.defines)
          .map((block) => block.defines)
          .join();
      const template: BlockTemplate = (block, context) => {
        const uses = [...new Set(block.applications.flatMap((app) => app.outputs.flatMap((claim) => claimPoints(snapshot, claim))))];
        const points = uses.map(context.point);
        return {
          title: 'Established points',
          lines: [points.map((point) => point.name).join(',')],
          note: 'Use the established construction and its premises.',
          uses,
          cues: points.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
        };
      };
      expect(renderProof(snapshot, proof, split, template).names).toEqual(renderProof(snapshot, proof, original, template).names);
    }
    expect(reordered).toBe(true);
  });

  it('renders independently replayed construction records and rejects substituted plan records', () => {
    const snapshot = freezeSnapshot({
      points: {
        A: { origin: 'given', name: 'A', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
        B: { origin: 'given', name: 'B', definition: { kind: 'fixed', position: v3int(1, 0, 0) } },
        M: { origin: 'auxiliary', preferredName: 'M', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const app = application(
      snapshot,
      { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' },
      [{ kind: 'division', point: 'M', a: 'A', b: 'B', t: half }],
      [],
      ['M'],
    );
    const rules: RuleRegistry = [
      {
        id: 'construction.midpoint',
        revision: 1,
        family: 'definition',
        chapter: 'foundations',
        cost: 0,
        print: 'step',
        *propose() {},
        check: (input, binding, premises) => {
          if (binding.kind !== 'construction.midpoint' || premises.length) return null;
          const definition = input.points[binding.point]?.definition;
          if (definition?.kind !== 'midpoint' || definition.a !== binding.a || definition.b !== binding.b) return null;
          return {
            outputs: [{ kind: 'division', point: binding.point, a: binding.a, b: binding.b, t: half }],
            introduces: [binding.point],
          };
        },
      },
    ];
    const result = replay(snapshot, { root: ref(app), applications: [app.id] }, { [app.id]: app }, rules, undefined, fixtureAuthority, {
      context: PILOT_PROOF_CONTEXT,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const plan = buildRenderPlan(snapshot, result.proof, rules);
    const template: BlockTemplate = (_, context) => {
      const midpoint = context.point('M');
      return {
        title: 'Midpoint M',
        lines: ['AM=MB'],
        note: 'M divides segment AB into two equal parts.',
        uses: ['M'],
        cues: [{ kind: 'point', at: midpoint.position, label: midpoint.name, color: 'aux' }],
      };
    };
    expect(renderProof(snapshot, result.proof, plan, template).steps[0].defines).toBe('M');
    const substituted = {
      ...result.proof.applications[0],
      outputs: [{ kind: 'length-sq' as const, segment: ['A', 'B'] as const, value: radFromInt(99) }],
    };
    expect(() => renderProof(snapshot, result.proof, changeBlock(plan, 0, { applications: [substituted] }), template)).toThrow(/foreign/);
    expect(() =>
      renderProof(snapshot, result.proof, plan, (_, context) => ({
        ...template(plan.blocks[0], context),
        cues: [{ kind: 'point', at: v3int(99, 0, 0), label: 'M', color: 'aux' }],
      })),
    ).toThrow(/position/);
  });

  it('preserves authored labels, reserved names and unrelated coincident points without coordinate deduplication', () => {
    const f = fixture();
    const rendered = renderProof(f.snapshot, f.proof, f.plan, (block, context) => {
      const text = f.template(block, context);
      const coincident = context.point('unrelated');
      const authored = context.point('authored');
      return {
        ...text,
        uses: [...text.uses, 'unrelated', 'authored'],
        cues: [
          ...text.cues,
          { kind: 'point', at: coincident.position, label: coincident.name, color: 'a' },
          { kind: 'point', at: authored.position, label: authored.name, color: 'b' },
        ],
      };
    });
    expect(rendered.names).toMatchObject({ midpoint: 'M2', next: 'H1', unrelated: 'M', authored: 'Teacher midpoint' });
    expect(rendered.steps.map((step) => step.defines)).toEqual(['M₂', 'H₁']);
    expect(rendered.steps[0].cues.filter((cue) => cue.kind === 'point').map((cue) => cue.label)).toEqual(
      expect.arrayContaining(['M', 'M₂', 'Teacher midpoint']),
    );
    expect(Object.values(rendered.diagnostics).flat()).toHaveLength(f.applications.length);
  });

  it('rejects substituted or repeated plane display points before planning or invoking a template', () => {
    const f = fixture();
    // The substituted point exists and is established; only its carrier identity is wrong.
    const orders: Triple[] = [
      ['unrelated', 'A', 'B'],
      ['A', 'A', 'B'],
    ];
    for (const displayOrder of orders) {
      const snapshot = freezeSnapshot({
        points: f.snapshot.points,
        sources: f.snapshot.sources,
        reservedNames: f.snapshot.reservedNames,
        planes: { base: { triple: ['A', 'B', 'C'], displayOrder } },
      });
      const rebuilt = new Map<string, Application>();
      for (const app of f.applications) {
        rebuilt.set(
          app.id,
          application(
            snapshot,
            app.binding,
            [...app.outputs],
            app.premises.map((premise) => ref(rebuilt.get(premise.app)!, premise.output)),
            [...app.introduces],
          ),
        );
      }
      const proof = proofFor(snapshot, [...rebuilt.values()], f.rules);
      let invoked = false;
      expect(() => buildRenderPlan(snapshot, proof, f.rules)).toThrow(/display order must be a permutation/);
      expect(() =>
        renderProof(snapshot, proof, f.plan, (block, context) => {
          invoked = true;
          return f.template(block, context);
        }),
      ).toThrow(/display order must be a permutation/);
      expect(invoked).toBe(false);
    }
  });

  it('preserves task plane spelling and explicitly labels each used auxiliary point', () => {
    const f = fixture();
    const rendered = renderProof(f.snapshot, f.proof, f.plan, (block, context) => {
      const text = f.template(block, context);
      expect(context.plane('base').map((point) => point.name)).toEqual(['C', 'B', 'A']);
      return {
        ...text,
        uses: [...text.uses, 'A', 'B', 'C'],
        cues: [{ kind: 'segment', from: context.point('A').position, to: context.point('B').position, color: 'a' }],
      };
    });
    expect(rendered.steps[0].cues).toContainEqual({ kind: 'point', at: f.proof.points.midpoint, label: 'M₂', color: 'aux' });
    expect(rendered.steps[1].cues).toContainEqual({ kind: 'point', at: f.proof.points.next, label: 'H₁', color: 'aux' });
  });

  it('rejects missing, dangling, self and future dependencies and late application order', () => {
    const f = fixture();
    for (const dependsOn of [[], ['missing'], [f.plan.blocks[1].id]]) {
      expect(() => renderProof(f.snapshot, f.proof, changeBlock(f.plan, 1, { dependsOn }), f.template)).toThrow(/dependency/);
    }
    expect(() => renderProof(f.snapshot, f.proof, { ...f.plan, blocks: [...f.plan.blocks].reverse() }, f.template)).toThrow(/dependency/);
    const block = f.plan.blocks[0];
    expect(() =>
      renderProof(f.snapshot, f.proof, changeBlock(f.plan, 0, { applications: [...block.applications].reverse() }), f.template),
    ).toThrow(/before/);
    expect(() => renderProof(f.snapshot, f.proof, changeBlock(f.plan, 1, { id: f.plan.blocks[0].id }), f.template)).toThrow(/duplicate/);
  });

  it('rejects unknown/later uses and undeclared accesses through point or plane', () => {
    const f = fixture();
    for (const id of ['missing', 'next']) {
      expect(() => renderProof(f.snapshot, f.proof, f.plan, (block, context) => ({ ...f.template(block, context), uses: [id] }))).toThrow(
        /uses|point/,
      );
    }
    expect(() =>
      renderProof(f.snapshot, f.proof, f.plan, (block, context) => {
        const text = f.template(block, context);
        context.point('unrelated');
        return text;
      }),
    ).toThrow(/omits a point/);
    expect(() =>
      renderProof(f.snapshot, f.proof, f.plan, (block, context) => {
        const text = f.template(block, context);
        context.plane('base');
        return { ...text, uses: [] };
      }),
    ).toThrow(/omits a point/);
  });

  it('tracks semantic names accessed directly, including future point names', () => {
    const f = fixture();
    expect(() =>
      renderProof(f.snapshot, f.proof, f.plan, (block, context) => {
        const text = f.template(block, context);
        return { ...text, note: context.names.next };
      }),
    ).toThrow(/later point/);
    expect(() =>
      renderProof(f.snapshot, f.proof, f.plan, (block, context) => {
        const text = f.template(block, context);
        return { ...text, note: context.names.unrelated };
      }),
    ).toThrow(/omits a point/);
  });

  it('allows a checked verbal conclusion without inventing a formula row', () => {
    const f = fixture();
    const rendered = renderProof(f.snapshot, f.proof, f.plan, (block, context) => ({ ...f.template(block, context), lines: [] }));
    expect(rendered.steps.every((step) => step.lines.length === 0 && step.note!.trim().length > 0)).toBe(true);
  });

  it('rejects empty/oversized mathematical text, empty cues and inaccurate semantic labels', () => {
    const f = fixture();
    for (const patch of [{ note: '' }, { note: 'x'.repeat(341) }, { cues: [] }, { title: '' }, { lines: [' '] }]) {
      expect(() => renderProof(f.snapshot, f.proof, f.plan, (block, context) => ({ ...f.template(block, context), ...patch }))).toThrow();
    }
    for (const at of [v3int(0, 0, 0), v3int(99, 0, 0)]) {
      expect(() =>
        renderProof(f.snapshot, f.proof, f.plan, (block, context) => ({
          ...f.template(block, context),
          cues: [{ kind: 'point', at, label: 'unallocated label', color: 'a' }],
        })),
      ).toThrow(/semantic naming/);
    }
  });

  it('requires an introduction citation even for extra points named only by a template', () => {
    const f = fixture();
    const independent = application(f.snapshot, { kind: 'distance.zero', point: 'A', plane: 'base' }, [
      { kind: 'distance-sq', point: 'A', plane: 'base', value: radFromInt(0) },
    ]);
    const proof = { ...f.proof, applications: [...f.proof.applications, independent] };
    const block = { id: 'independent', applications: [independent], dependsOn: [] };
    const plan = { ...f.plan, blocks: [...f.plan.blocks, block] };
    expect(() =>
      renderProof(f.snapshot, proof, plan, (current, context) => {
        if (current.id !== 'independent') return f.template(current, context);
        const p = context.point('midpoint');
        return {
          title: 'Extra use',
          lines: ['x=0'],
          note: 'A point is in the plane.',
          uses: ['midpoint'],
          cues: [{ kind: 'point', at: p.position, label: displayName(p.name), color: 'a' }],
        };
      }),
    ).toThrow(/introduction dependency/);
  });
});
