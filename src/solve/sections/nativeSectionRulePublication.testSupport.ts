/** Tiny direct-check worksheets. These data confer neither replay nor publication authority. */
import type { MeasureScale } from '../../math/dimension';
import { application, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, immutable } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { factShape } from '../claim/factShape';
import type { Application, Claim, EvidenceRef, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { canonicalFaces } from '../solveInputFaces';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { resolvePoint } from '../claim/truth';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { SECTION_RULES } from './registry';
import { originalCongruenceWorksheet, structuralSectionObservation, structuralSectionTask } from './nativeBoxSectionExplanation.testSupport';

function worksheet(snapshot: ProofSnapshot, context: ReplayedProof['context'], initial: readonly Application[] = []) {
  const apps = new Map(initial.map((app) => [app.id, app]));
  const read = (reference: EvidenceRef) => apps.get(reference.app)!.outputs[reference.output];
  const apply = (binding: RuleBinding, premises: readonly EvidenceRef[]) => {
    const rule = SECTION_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, premises.map(read));
    if (!checked) throw Error('Original rule rejected the direct worksheet: ' + binding.kind);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    if (app.revision !== rule.revision) throw Error('Worksheet needs the actual stock revision');
    apps.set(app.id, app);
    return app;
  };
  const select = (app: Application, claim: Claim) => {
    const output = app.outputs.findIndex((actual) => factKey(actual) === factKey(claim));
    if (output < 0) throw Error('Missing actual worksheet output ' + claim.kind);
    return ref(app, output);
  };
  const finish = (root: EvidenceRef): ReplayedProof => {
    const used = new Set<string>();
    const visit = (id: string) => {
      if (used.has(id)) return;
      used.add(id);
      apps.get(id)!.premises.forEach((premise) => visit(premise.app));
    };
    visit(root.app);
    const applications = [...apps.values()].filter((app) => used.has(app.id));
    return {
      snapshot: snapshot.id,
      context,
      root,
      applications,
      points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
      cost: applications.reduce(
        (sum, app) =>
          sum +
          applicationCost(
            SECTION_RULES.find((rule) => rule.id === app.rule)!,
            app,
            context,
          ),
        0,
      ),
    };
  };
  return { apps, read, apply, select, finish };
}

/** Replace five one-point incidence deductions by two complete stock bundles, never by a proof histogram case. */
export function bundledNativeWorksheet(boundaryConvex = true) {
  const original = structuralSectionObservation();
  // The saved snapshot predates the lifecycle of an admission; the worksheet is rebuilt on the snapshot that today's admission builds.
  const { task } = structuralSectionTask();
  const snapshot = task.plans[0].snapshot;
  const work = worksheet(snapshot, task.context);
  const plane = work.apply({ kind: 'section.plane-definition', plane: snapshot.section!.plane }, []);
  const face = work.apply({ kind: 'section.native-face', plane: 'plane:["A","B","C"]', cycle: ['A', 'B', 'C', 'D'] }, []);
  const originalApps = new Map(original.proof.applications.map((app) => [app.id, app]));
  const rewritten = new Map<string, Application>();
  const rewrite = (reference: EvidenceRef): EvidenceRef => {
    const app = visit(reference.app);
    const output = app.outputs.findIndex((claim) => factKey(claim) === reference.fact);
    if (output < 0) throw Error('A complete bundle lost an original worksheet port');
    return ref(app, output);
  };
  const visit = (id: string): Application => {
    const known = rewritten.get(id);
    if (known) return known;
    const originalApp = originalApps.get(id)!;
    let app: Application;
    if (originalApp.binding.kind === 'incidence.definition') {
      app = originalApp.binding.carrier.kind === 'plane' && originalApp.binding.carrier.plane === snapshot.section!.plane ? plane : face;
    } else {
      const premises = originalApp.premises.map(rewrite);
      if (boundaryConvex && originalApp.rule === 'section.shape') {
        const boundary = original.proof.applications.find((app) => app.rule === 'section.boundary')!;
        const actualBoundary = visit(boundary.id);
        premises[0] = ref(
          actualBoundary,
          actualBoundary.outputs.findIndex((claim) => claim.kind === 'convex-polygon'),
        );
      }
      app = work.apply(originalApp.binding, premises);
    }
    rewritten.set(id, app);
    return app;
  };
  const root = rewrite(original.proof.root);
  return { snapshot, proof: work.finish(root) };
}

/** A different, fully connected school program exercises the other seven schemas and a wide box-port subset. */
export function partitionNativeWorksheet(kind: 'fan' | 'partition') {
  const base = bundledNativeWorksheet();
  const { snapshot } = base;
  const work = worksheet(snapshot, base.proof.context, base.proof.applications);
  const box = base.proof.applications.find((app) => app.rule === 'definition.box')!;
  const boundary = base.proof.applications.find((app) => app.rule === 'section.boundary')!;
  const topDiagonal = base.proof.applications.find((app) => app.rule === 'metric.pythagoras')!;
  const source = (segment: readonly [string, string]) => {
    const source = Object.entries(snapshot.sources).find(
      ([, value]) => value.claim.kind === 'length-sq' && factKey(value.claim) === factKey({ ...value.claim, segment }),
    );
    if (!source) throw Error('Missing original edge source');
    return work.apply({ kind: 'source.admit', source: source[0] }, []);
  };
  const boxPort = (claim: Claim) => work.select(box, claim);
  const top = 'plane:["A1","B1","C1"]',
    bottom = 'plane:["A","B","C"]';
  const topFace = work.apply({ kind: 'section.native-face', plane: top, cycle: ['A1', 'B1', 'C1', 'D1'] }, []);
  const bottomFace = work.apply({ kind: 'section.native-face', plane: bottom, cycle: ['A', 'B', 'C', 'D'] }, []);
  const topLine = work.apply({ kind: 'incidence.line-in-plane', line: ['A1', 'C1'], plane: top }, [
    work.select(topFace, { kind: 'in-plane', point: 'A1', plane: top }),
    work.select(topFace, { kind: 'in-plane', point: 'C1', plane: top }),
  ]);
  const topRight = work.apply({ kind: 'perpendicular.plane-direction', normal: ['A', 'A1'], line: ['A1', 'C1'], plane: top }, [
    boxPort({ kind: 'line-perp-plane', line: ['A', 'A1'], plane: top }),
    ref(topLine),
  ]);
  const height = source(['A', 'A1']);
  const diagonal = work.apply({ kind: 'metric.pythagoras', at: 'A1', a: 'A', b: 'C1' }, [ref(topRight), ref(height), ref(topDiagonal)]);
  const recoveredLeg = work.apply({ kind: 'metric.pythagoras-leg', at: 'A1', a: 'C1', b: 'A' }, [
    ref(topRight),
    ref(topDiagonal),
    ref(diagonal),
  ]);
  const first = work.apply({ kind: 'area.heron', triangle: ['A', 'A1', 'C1'] }, [ref(recoveredLeg), ref(topDiagonal), ref(diagonal)]);
  const ab = source(['A', 'B']),
    bc = source(['B', 'C']),
    cc1 = source(['C', 'C1']);
  const ac = work.apply({ kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [
    boxPort({ kind: 'orthogonal-directions', first: ['B', 'A'], second: ['B', 'C'] }),
    ref(ab),
    ref(bc),
  ]);
  const bottomLine = work.apply({ kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: bottom }, [
    work.select(bottomFace, { kind: 'in-plane', point: 'A', plane: bottom }),
    work.select(bottomFace, { kind: 'in-plane', point: 'C', plane: bottom }),
  ]);
  const bottomRight = work.apply({ kind: 'perpendicular.plane-direction', normal: ['C', 'C1'], line: ['A', 'C'], plane: bottom }, [
    boxPort({ kind: 'line-perp-plane', line: ['C', 'C1'], plane: bottom }),
    ref(bottomLine),
  ]);
  const second = work.apply({ kind: 'area.right-triangle', triangle: ['A', 'C', 'C1'], rightVertex: 'C' }, [
    ref(bottomRight),
    ref(ac),
    ref(cc1),
  ]);
  const cycle = ['A', 'A1', 'C1', 'C'];
  const triangles = [
    ['A', 'A1', 'C1'],
    ['A', 'C1', 'C'],
  ] as const;
  const convex = ref(
    boundary,
    boundary.outputs.findIndex((claim) => claim.kind === 'convex-polygon'),
  );
  const area =
    kind === 'fan'
      ? work.apply({ kind: 'section.area-fan', cycle, triangles }, [convex, ref(first), ref(second)])
      : (() => {
          const partition = work.apply({ kind: 'section.polygon-partition', cycle, parts: triangles }, [convex]);
          return work.apply({ kind: 'section.area-partition', cycle, parts: triangles }, [ref(partition), ref(first), ref(second)]);
        })();
  const goal = work.apply({ kind: 'section.area-goal', cycle, plane: snapshot.section!.plane }, [ref(boundary), ref(area)]);
  return { snapshot, proof: work.finish(ref(goal)) };
}

/** Fresh numeric source, retaining only the proposed rule bindings and ordered port indices. */
export function dimensionNativeWorksheet(
  height: string,
  edges: readonly [string, string] = ['3', '4'],
  planeOrder: readonly string[] = ['A', 'C', 'A1'],
  scale: MeasureScale = { kind: 'plain' },
) {
  const original = structuralSectionObservation();
  const input = canonicalFaces({
    ...assembleSolveInput({
      scene: templateScene('box', { a: edges[0], b: edges[1], c: height }),
      taskKind: 'section',
      slots: { plane: [...planeOrder] },
    }),
    method: 'synthetic' as const,
    scale,
  });
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const constructors = freezeConstructorCatalogue(source.base, {}, []);
  if (!constructors.ok) throw Error(constructors.reason);
  const { id: _id, ...base } = source.base;
  const snapshot = freezeSnapshot({
    ...base,
    planes: { ...original.declaredRecipe.planes, ...base.planes },
    constructors: constructors.catalogue,
  });
  const work = worksheet(snapshot, source.context),
    rewritten = new Map<string, Application>();
  const originals = new Map(original.proof.applications.map((app) => [app.id, app]));
  const visit = (id: string): Application => {
    const known = rewritten.get(id);
    if (known) return known;
    const app = originals.get(id)!;
    const premises = app.premises.map((reference) => {
      const producer = visit(reference.app);
      const role = originals.get(reference.app)!.outputs[reference.output];
      const matches = producer.outputs.flatMap((claim, slot) => (factShape(claim) === factShape(role) ? [slot] : []));
      if (matches.length !== 1) throw Error('Fresh source changed or ambiguously repeated an actual worksheet role');
      return ref(producer, matches[0]);
    });
    const checked = work.apply(app.binding, premises);
    rewritten.set(id, checked);
    return checked;
  };
  const goal = visit(original.proof.root.app);
  const recipe = {
    ...original.declaredRecipe,
    planes: { ...original.declaredRecipe.planes, ...source.base.planes },
    question: source.question,
  };
  const task: PreparedSectionTask = immutable({
    status: 'ready',
    input,
    context: source.context,
    question: source.question,
    capability: source.capability,
    plans: [{ recipe, snapshot, limits: { goalCorners: 0, auxiliaries: 0 } }],
  });
  return { snapshot, proof: work.finish(ref(goal, original.proof.root.output)), task };
}

/** A newly declared native plane alias expands complete definition bundles without changing old source facts. */
export function nativePlaneAliasWorksheet() {
  const original = structuralSectionObservation();
  const { id: _id, ...body } = original.snapshot;
  const snapshot = freezeSnapshot({ ...body, planes: { ...body.planes, 'plane:["A","B","D"]': { triple: ['A', 'B', 'D'] } } });
  const work = worksheet(snapshot, original.proof.context),
    rewritten = new Map<string, Application>();
  const originals = new Map(original.proof.applications.map((app) => [app.id, app]));
  const rewrite = (reference: EvidenceRef): EvidenceRef => {
    const producer = visit(reference.app),
      slot = producer.outputs.findIndex((claim) => factKey(claim) === reference.fact);
    if (slot < 0) throw Error('The declared alias lost an actual original port');
    return ref(producer, slot);
  };
  const visit = (id: string): Application => {
    const known = rewritten.get(id);
    if (known) return known;
    const originalApp = originals.get(id)!;
    const actual = work.apply(originalApp.binding, originalApp.premises.map(rewrite));
    rewritten.set(id, actual);
    return actual;
  };
  return { snapshot, proof: work.finish(rewrite(original.proof.root)) };
}

/** Rebuild consumers by actual fact identity after a source-checked application replacement. */
function replaceWorksheet(
  base: { readonly snapshot: ProofSnapshot; readonly proof: ReplayedProof },
  work: ReturnType<typeof worksheet>,
  replacements: ReadonlyMap<string, Application>,
) {
  const originals = new Map(base.proof.applications.map((app) => [app.id, app]));
  const rewritten = new Map<string, Application>();
  const rewrite = (reference: EvidenceRef): EvidenceRef => {
    const actual = visit(reference.app);
    const slot = actual.outputs.findIndex((claim) => factKey(claim) === reference.fact);
    if (slot < 0) throw Error('A source-checked replacement lost an active port');
    return ref(actual, slot);
  };
  const visit = (id: string): Application => {
    const previous = replacements.get(id) ?? rewritten.get(id);
    if (previous) return previous;
    const original = originals.get(id)!;
    const actual = work.apply(original.binding, original.premises.map(rewrite));
    rewritten.set(id, actual);
    return actual;
  };
  return { snapshot: base.snapshot, proof: work.finish(rewrite(base.proof.root)) };
}

/** Stock SAS hypotheses retain deduplication when triangles, arms or measured legs coincide. */
export function congruenceNativeWorksheet(variant: 'standard' | 'triangles' | 'legs' | 'coincident' = 'standard') {
  const base = variant === 'coincident' ? structuralSectionObservation() : originalCongruenceWorksheet();
  if (variant === 'standard') return base;
  const work = worksheet(base.snapshot, base.proof.context, base.proof.applications);
  if (variant === 'coincident') {
    const measured = base.proof.applications.find((app) => app.binding.kind === 'metric.pythagoras')!;
    if (measured.binding.kind !== 'metric.pythagoras' || measured.outputs[0].kind !== 'length-sq') throw Error('Wrong worksheet metric');
    const b = measured.binding;
    const triple = [b.at, b.a, b.b] as const;
    const same = work.apply({ kind: 'metric.congruent-right-triangles', first: triple, second: triple }, measured.premises);
    const segment = measured.outputs[0].segment;
    const transferred = work.apply({ kind: 'metric.equal-segment', first: segment, second: [segment[1], segment[0]] }, [
      ref(same),
      ref(measured),
    ]);
    return replaceWorksheet(base, work, new Map([[measured.id, transferred]]));
  }
  const original = base.proof.applications.find((app) => app.binding.kind === 'metric.congruent-right-triangles')!;
  if (original.binding.kind !== 'metric.congruent-right-triangles') throw Error('Missing worksheet congruence');
  const first =
    variant === 'triangles'
      ? original.binding.second
      : ([original.binding.first[0], original.binding.first[2], original.binding.first[1]] as const);
  const second =
    variant === 'triangles'
      ? original.binding.first
      : ([original.binding.second[0], original.binding.second[2], original.binding.second[1]] as const);
  const expected: Claim[] = [
    { kind: 'orthogonal-directions', first: [first[0], first[1]], second: [first[0], first[2]] },
    { kind: 'orthogonal-directions', first: [second[0], second[1]], second: [second[0], second[2]] },
  ];
  for (const [o, a, b] of [first, second])
    for (const segment of [
      [o, a],
      [o, b],
    ] as const) {
      const actual = original.premises
        .map(work.read)
        .find((claim) => claim.kind === 'length-sq' && factKey(claim) === factKey({ ...claim, segment }));
      if (!actual) throw Error('Missing source-checked corresponding leg');
      expected.push(actual);
    }
  const premises = [
    ...new Map(
      expected.map((claim) => [factKey(claim), original.premises.find((reference) => reference.fact === factKey(claim))!]),
    ).values(),
  ];
  if (premises.some((reference) => !reference)) throw Error('Missing stock deduplicated role');
  const actual = work.apply({ kind: 'metric.congruent-right-triangles', first, second }, premises);
  return replaceWorksheet(base, work, new Map([[original.id, actual]]));
}

/** A directed box equality feeds the same stock known-length transfer without a congruence premise. */
export function directedLengthNativeWorksheet() {
  const base = structuralSectionObservation();
  const work = worksheet(base.snapshot, base.proof.context, base.proof.applications);
  const figure = base.snapshot.figure;
  if (figure?.kind !== 'box') throw Error('Missing worksheet box');
  const first = [figure.bottom[0], figure.bottom[1]] as const;
  const second = [figure.top[0], figure.top[1]] as const;
  const box = base.proof.applications.find((app) => app.rule === 'definition.box')!;
  const source = Object.entries(base.snapshot.sources).find(
    ([, value]) => value.claim.kind === 'length-sq' && factKey(value.claim) === factKey({ ...value.claim, segment: first }),
  );
  if (!source) throw Error('Missing original axis source');
  const measured = work.apply({ kind: 'source.admit', source: source[0] }, []);
  const equality = work.select(box, { kind: 'equal-directed-segments', first, second });
  const transferred = work.apply({ kind: 'metric.equal-segment', first: [first[1], first[0]], second: [second[1], second[0]] }, [
    equality,
    ref(measured),
  ]);
  const original = base.proof.applications.find(
    (app) =>
      app.rule === 'source.admit' &&
      app.outputs[0].kind === 'length-sq' &&
      factKey(app.outputs[0]) === factKey({ ...app.outputs[0], segment: second }),
  );
  if (!original) throw Error('Missing original top-edge consumer');
  return replaceWorksheet(base, work, new Map([[original.id, transferred]]));
}

/** A fixed opposite-diagonal partition, checked directly; this is not the uncaptured P6 ordinal31 certificate. */
export function taskOrderNativePartitionWorksheet(planeOrder: readonly string[], scale: MeasureScale) {
  const original = dimensionNativeWorksheet('12', ['3', '4'], planeOrder, scale);
  const { snapshot } = original;
  const work = worksheet(snapshot, original.proof.context, original.proof.applications);
  const box = original.proof.applications.find((app) => app.rule === 'definition.box')!;
  const boundary = original.proof.applications.find((app) => app.rule === 'section.boundary')!;
  const source = (segment: readonly [string, string]) => {
    const entry = Object.entries(snapshot.sources).find(
      ([, source]) => source.claim.kind === 'length-sq' && factKey(source.claim) === factKey({ ...source.claim, segment }),
    );
    if (!entry) throw Error('Missing fixed native edge source');
    return ref(work.apply({ kind: 'source.admit', source: entry[0] }, []));
  };
  const boxPort = (claim: Claim) => work.select(box, claim);
  const diagonal = (bottom: boolean) => {
    const [a, b, c, d] = bottom ? ['A', 'B', 'C', 'D'] : ['A1', 'B1', 'C1', 'D1'];
    const plane = bottom ? 'plane:["A","B","C"]' : 'plane:["A1","B1","C1"]';
    const face = work.apply({ kind: 'section.native-face', plane, cycle: [a, b, c, d] }, []);
    const line = work.apply({ kind: 'incidence.line-in-plane', line: [a, c], plane }, [
      work.select(face, { kind: 'in-plane', point: a, plane }),
      work.select(face, { kind: 'in-plane', point: c, plane }),
    ]);
    const length = work.apply({ kind: 'metric.pythagoras', at: b, a, b: c }, [
      boxPort({ kind: 'orthogonal-directions', first: [b, a], second: [b, c] }),
      source([a, b]),
      source([b, c]),
    ]);
    return { plane, line: ref(line), length: ref(length) };
  };
  const bottom = diagonal(true),
    top = diagonal(false);
  const lowerRight = work.apply({ kind: 'perpendicular.plane-direction', normal: ['A', 'A1'], line: ['A', 'C'], plane: bottom.plane }, [
    boxPort({ kind: 'line-perp-plane', line: ['A', 'A1'], plane: bottom.plane }),
    bottom.line,
  ]);
  const upperRight = work.apply({ kind: 'perpendicular.plane-direction', normal: ['C', 'C1'], line: ['A1', 'C1'], plane: top.plane }, [
    boxPort({ kind: 'line-perp-plane', line: ['C', 'C1'], plane: top.plane }),
    top.line,
  ]);
  const parts = [
    ['A', 'A1', 'C'],
    ['A1', 'C1', 'C'],
  ] as const;
  const first = work.apply({ kind: 'area.right-triangle', triangle: parts[0], rightVertex: 'A' }, [
    ref(lowerRight),
    source(['A', 'A1']),
    bottom.length,
  ]);
  const second = work.apply({ kind: 'area.right-triangle', triangle: parts[1], rightVertex: 'C1' }, [
    ref(upperRight),
    top.length,
    source(['C', 'C1']),
  ]);
  const cycle = ['A', 'A1', 'C1', 'C'];
  const convex = work.select(boundary, { kind: 'convex-polygon', cycle });
  const partition = work.apply({ kind: 'section.polygon-partition', cycle, parts }, [convex]);
  const area = work.apply({ kind: 'section.area-partition', cycle, parts }, [ref(partition), ref(first), ref(second)]);
  const root = work.apply({ kind: 'section.area-goal', cycle, plane: snapshot.section!.plane }, [ref(boundary), ref(area)]);
  const proof = work.finish(ref(root));
  const selected = original.task.plans[0];
  const task: PreparedSectionTask = immutable({
    ...original.task,
    plans: [
      {
        ...selected,
        recipe: {
          ...selected.recipe,
          id: selected.recipe.id + '.fixed-task-order-partition',
          ruleIds: [...new Set([...selected.recipe.ruleIds, ...proof.applications.map((app) => app.rule)])],
        },
      },
    ],
  });
  return { snapshot, proof, task };
}
