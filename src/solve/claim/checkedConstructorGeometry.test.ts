/** Constructor symmetries retain original geometric hypotheses, owners, ordered ports and downstream evidence. */
import { describe, expect, it } from 'vitest';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { constructionDivision } from '../rules/regularMetric';
import { constructionFootLine, distancePerpendicular, metricPythagoras } from '../rules/pilotMetric';
import { incidenceAffine, incidenceDefinition, incidenceLineInPlane } from '../rules/pilotIncidence';
import {
  constructionLineIntersection,
  constructionParallelIntersection,
  sectionDirectionContained,
  sectionNativeFace,
  sectionNoncollinear,
  sectionNonparallel,
} from '../rules/sectionIncidence';
import { PARALLEL_PROJECTION_RULES } from '../rules/parallelProjection';
import { positionNativeOutside } from '../rules/positions';
import { definitionBox } from '../rules/definitionBoxPrism';
import { angleLinePlaneDistance } from '../rules/angleProjection';
import { sourceAdmit } from '../rules/pilotSources';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { checkedConstructorProgram, constructorSnapshot } from './constructorComposition.testSupport';
import { compatibleFragmentSnapshot, createCheckedFragmentScope } from './checkedFragments.testSupport';
import { auxiliaryDefinitionMatches, auxiliaryId, canonicalLine, factKey, freezeSnapshot, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replay, searchLimits } from './replay';
import { holds } from './truth';
import { application, q, ref } from './core.testSupport';
import type { Application, Claim, EvidenceRef, LineRef, PointDefinition, ProofSnapshot, RuleBinding } from './types';

const constructionParallelPlaneIntersection = PARALLEL_PROJECTION_RULES.find(
  (rule) => rule.id === 'construction.parallel-plane-intersection',
)!;
const RULES = [
  constructionMidpoint,
  constructionDivision,
  constructionFootLine,
  constructionLineIntersection,
  constructionParallelIntersection,
  constructionParallelPlaneIntersection,
  incidenceDefinition,
  incidenceAffine,
  incidenceLineInPlane,
  sectionNativeFace,
  sectionNoncollinear,
  sectionNonparallel,
  sectionDirectionContained,
  positionNativeOutside,
  definitionBox,
  sourceAdmit,
  metricPythagoras,
  distancePerpendicular,
  angleLinePlaneDistance,
];
const member = (point: string, plane = 'base'): Claim => ({ kind: 'in-plane', point, plane });
const contained = (line: LineRef): Claim => ({ kind: 'line-in-plane', line, plane: 'base' });
const nonparallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'not-parallel-directions', first, second });
const data = (snapshot: ProofSnapshot, apps: readonly Application[], outputs: readonly EvidenceRef[]) => {
  const store = new Map(apps.map((app) => [app.id, app])),
    used = new Set<string>();
  const visit = (id: string) => {
    if (used.has(id)) return;
    used.add(id);
    store.get(id)!.premises.forEach((input) => visit(input.app));
  };
  outputs.forEach((output) => visit(output.app));
  return { snapshot, context, outputs, applications: apps.filter((app) => used.has(app.id)) };
};
function geometryProgram(definition: PointDefinition, useFirstCarrier = false) {
  const point = auxiliaryId(definition),
    childDefinition = { kind: 'midpoint' as const, a: point, b: 'A1' },
    child = auxiliaryId(childDefinition);
  const snapshot = constructorSnapshot([definition, childDefinition]),
    p = checkedConstructorProgram(snapshot, RULES);
  const face = () => p.add({ kind: 'section.native-face', cycle: ['A', 'B', 'C', 'D'], plane: 'base' });
  const source = (predicate: (claim: Claim) => boolean) => {
    const found = Object.entries(snapshot.sources).find(([, record]) => predicate(record.claim));
    if (!found) throw Error('Missing independently admitted fixture source');
    return p.add({ kind: 'source.admit', source: found[0] });
  };
  let constructor: Application, existence: EvidenceRef;
  if (definition.kind === 'foot-line') {
    constructor = p.add({ kind: 'construction.foot-line', point: definition.point, line: definition.line, foot: point });
    existence = ref(constructor);
  } else if (definition.kind === 'line-intersection' || definition.kind === 'parallel-intersection') {
    const native = face(),
      triangle = p.add({ kind: 'section.noncollinear', cycle: ['A', 'B', 'C', 'D'], triangle: ['A', 'B', 'C'] }, [ref(native)]);
    const first: LineRef = definition.kind === 'line-intersection' ? ['A', 'B'] : ['B', 'C'],
      second: LineRef = definition.kind === 'line-intersection' ? ['A', 'C'] : ['A', 'B'];
    const apart = p.add({ kind: 'section.nonparallel', first, second, triangle: ['A', 'B', 'C'] }, [ref(triangle)]);
    const carriers = [first, second].map((line) =>
      p.add(
        { kind: 'incidence.line-in-plane', line, plane: 'base' },
        line.map((point) => p.port(native, member(point))),
      ),
    );
    const carrier = (line: LineRef) => carriers.find((app) => app.outputs.some((claim) => factKey(claim) === factKey(contained(line))))!;
    if (definition.kind === 'line-intersection') {
      constructor = p.add(
        { kind: 'construction.line-intersection', point, first: definition.first, second: definition.second, plane: 'base' },
        [ref(carrier(definition.first)), ref(carrier(definition.second)), p.port(apart, nonparallel(definition.first, definition.second))],
      );
      existence = p.port(constructor, { kind: 'on-line', point, line: useFirstCarrier ? definition.first : ['A', 'B'] });
    } else {
      const direction = p.add({ kind: 'section.direction-contained', line: ['A', 'B'], plane: 'base' }, [ref(carrier(['A', 'B']))]);
      constructor = p.add(
        {
          kind: 'construction.parallel-intersection',
          point,
          through: definition.through,
          direction: definition.direction,
          carrier: definition.carrier,
          plane: 'base',
        },
        [
          p.port(native, member(definition.through)),
          ref(direction),
          ref(carrier(definition.carrier)),
          p.port(apart, nonparallel(definition.carrier, definition.direction)),
        ],
      );
      existence = ref(constructor);
    }
  } else if (definition.kind === 'parallel-plane-intersection') {
    const native = face(),
      outside = p.add({ kind: 'position.native-outside', point: 'A1', plane: 'base', face: ['A', 'B', 'C', 'D'] });
    constructor = p.add({ kind: 'construction.parallel-plane-intersection', point, through: 'B1', direction: ['A', 'A1'], plane: 'base' }, [
      p.port(native, member('A')),
      ref(outside),
    ]);
    existence = ref(constructor);
    expect(
      constructionParallelPlaneIntersection.check(snapshot, { ...constructor.binding, direction: ['A1', 'A'] } as RuleBinding, [
        native.outputs[native.outputs.findIndex((claim) => factKey(claim) === factKey(member('A')))],
        outside.outputs[0],
      ]),
    ).toBeNull();
  } else if (definition.kind === 'foot-plane') {
    const native = face(),
      box = p.add({ kind: 'definition.box', source: 'figure' });
    const metric = (segment: LineRef) =>
      source((claim) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(segment)));
    const edge = metric(['A', 'B']),
      height = metric(['A', 'A1']);
    const distance = p.add({ kind: 'distance.perpendicular', point: 'A1', foot: 'A', plane: 'base' }, [
      p.port(native, member('A')),
      p.port(box, { kind: 'line-perp-plane', line: ['A', 'A1'], plane: 'base' }),
      ref(height),
    ]);
    const diagonal = p.add({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'A1' }, [
      p.port(box, { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'A1'] }),
      ref(edge),
      ref(height),
    ]);
    const line: LineRef = ['B', 'A1'];
    const at = p.add({ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line } }),
      far = p.add({ kind: 'incidence.definition', point: 'A1', carrier: { kind: 'line', line } });
    constructor = p.add({ kind: 'angle.line-plane-distance', line, plane: 'base', at: 'B', far: 'A1', foot: point }, [
      p.port(native, member('B')),
      ref(at),
      ref(far),
      ref(distance),
      ref(diagonal),
    ]);
    existence = ref(constructor, 1);
    const forged: Claim = { kind: 'foot-plane', point: 'B1', plane: 'base', foot: point };
    expect(constructionMidpoint.check(snapshot, { kind: 'construction.midpoint', point: child, a: point, b: 'A1' }, [forged])).toBeNull();
    expect(
      constructionMidpoint.check(snapshot, { kind: 'construction.midpoint', point: child, a: point, b: 'A1' }, [
        { ...constructor.outputs[1], foot: 'A' } as Claim,
      ]),
    ).toBeNull();
  } else throw Error('Unsupported geometry fixture');
  const consumer = p.add({ kind: 'construction.midpoint', point: child, a: point, b: 'A1' }, [existence]);
  return {
    snapshot,
    point,
    child,
    constructor,
    consumer,
    data: data(snapshot, p.applications, [ref(consumer), ...constructor.outputs.map((_, output) => ref(constructor, output))]),
  };
}

describe('original constructor symmetries and geometric continuation', () => {
  const pairs: readonly (readonly [PointDefinition, PointDefinition])[] = [
    [
      { kind: 'foot-line', point: 'C', line: ['A', 'B'] },
      { kind: 'foot-line', point: 'C', line: ['B', 'A'] },
    ],
    [
      { kind: 'line-intersection', first: ['A', 'B'], second: ['A', 'C'] },
      { kind: 'line-intersection', first: ['C', 'A'], second: ['B', 'A'] },
    ],
    [
      { kind: 'parallel-intersection', through: 'D', direction: ['A', 'B'], carrier: ['B', 'C'] },
      { kind: 'parallel-intersection', through: 'D', direction: ['B', 'A'], carrier: ['C', 'B'] },
    ],
    [
      { kind: 'parallel-plane-intersection', through: 'B1', direction: ['A1', 'A'], plane: ['A', 'B', 'C'] },
      { kind: 'parallel-plane-intersection', through: 'B1', direction: ['A', 'A1'], plane: ['C', 'B', 'A'] },
    ],
    [
      { kind: 'foot-plane', point: 'A1', plane: ['A', 'B', 'C'] },
      { kind: 'foot-plane', point: 'A1', plane: ['C', 'A', 'B'] },
    ],
  ];
  for (const [recipient, donor] of pairs)
    it(`replays and coalesces ${recipient.kind} owners with their actual downstream consumer`, () => {
      const left = geometryProgram(recipient),
        right = geometryProgram(donor);
      expect(left.point).toBe(right.point);
      expect(compatibleFragmentSnapshot(left.snapshot, right.snapshot)).toBe(true);
      const scope = createCheckedFragmentScope({ snapshot: left.snapshot, context, rules: RULES, authority: FIGURE_AUTHORITY });
      const a = scope.check(left.data),
        b = scope.check(right.data);
      expect(a.ok, a.ok ? '' : a.error).toBe(true);
      expect(b.ok, b.ok ? '' : b.error).toBe(true);
      if (!a.ok || !b.ok) return;
      const combined = scope.compose([a.fragment, b.fragment]);
      expect(combined.ok, combined.ok ? '' : combined.error).toBe(true);
      if (!combined.ok) return;
      const view = scope.inspect(combined.fragment),
        root = view.outputs[0].ref,
        concrete = data(view.snapshot, view.applications, [root]);
      expect(view.constructions.filter((owner) => owner.point === left.point)).toHaveLength(1);
      expect(view.constructions.filter((owner) => owner.point === left.child)).toHaveLength(1);
      expect(
        replay(
          view.snapshot,
          { root, applications: concrete.applications.map((app) => app.id) },
          Object.fromEntries(concrete.applications.map((app) => [app.id, app])),
          RULES,
          searchLimits(),
          FIGURE_AUTHORITY,
          { context },
        ).ok,
      ).toBe(true);
      if (donor.kind === 'line-intersection') {
        const alternateEvidence = geometryProgram(donor, true),
          alternate = scope.check(alternateEvidence.data);
        expect(alternate.ok, alternate.ok ? '' : alternate.error).toBe(true);
        if (alternate.ok)
          expect(scope.compose([a.fragment, alternate.fragment])).toMatchObject({ ok: false, error: 'Conflicting construction ownership' });
      }
    });

  it('retains reversed affine membership input roles and refuses missing, repeated, foreign and wrong-producer ports', () => {
    const original: PointDefinition = { kind: 'division', a: 'A', b: 'C', t: q('1/4') },
      reversed: PointDefinition = { kind: 'division', a: 'C', b: 'A', t: q('3/4') };
    const other: PointDefinition = { kind: 'division', a: 'A', b: 'B', t: q('1/4') },
      point = auxiliaryId(original);
    const recipient = constructorSnapshot([original, other]),
      donor = constructorSnapshot([reversed, other]);
    const p = checkedConstructorProgram(donor, RULES),
      native = p.add({ kind: 'section.native-face', cycle: ['A', 'B', 'C', 'D'], plane: 'base' });
    const division = p.add({ kind: 'construction.division', point, a: 'C', b: 'A', t: q('3/4') });
    const binding: RuleBinding = { kind: 'incidence.affine', point, carrier: { kind: 'plane', plane: 'base' } };
    const consumer = p.add(binding, [ref(division), p.port(native, member('C')), p.port(native, member('A'))]);
    const scope = createCheckedFragmentScope({ snapshot: recipient, context, rules: RULES, authority: FIGURE_AUTHORITY }),
      checked = scope.check(data(donor, p.applications, [ref(consumer)]));
    expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
    if (!checked.ok) return;
    const view = scope.inspect(checked.fragment),
      actual = view.applications.find((app) => app.rule === 'incidence.affine')!,
      store = new Map(view.applications.map((app) => [app.id, app]));
    expect(actual.premises.slice(1).map((input) => store.get(input.app)!.outputs[input.output])).toEqual([member('C'), member('A')]);
    const canonicalDivision: Claim = { kind: 'division', point, a: 'A', b: 'C', t: q('1/4') };
    expect(incidenceAffine.check(recipient, binding, [canonicalDivision, member('C'), member('A')])).not.toBeNull();
    const { id: _id, ...source } = recipient,
      foreign = freezeSnapshot({ ...source, planes: { ...recipient.planes, side: { triple: ['A', 'C', 'A1'] } } });
    expect(holds(foreign, member('C', 'side'))).toBe(true);
    const wrongProducer: Claim = { kind: 'division', point: auxiliaryId(other), a: 'A', b: 'B', t: q('1/4') };
    for (const inputs of [
      [canonicalDivision, member('A')],
      [canonicalDivision, member('A'), member('A')],
      [canonicalDivision, member('C'), member('C')],
      [canonicalDivision, member('C', 'side'), member('A')],
      [canonicalDivision, member('B'), member('A')],
      [wrongProducer, member('C'), member('A')],
    ])
      expect(incidenceAffine.check(foreign, binding, inputs)).toBeNull();
    const plain = data(view.snapshot, view.applications, [view.outputs[0].ref]);
    expect(
      replay(
        view.snapshot,
        { root: plain.outputs[0], applications: plain.applications.map((app) => app.id) },
        Object.fromEntries(plain.applications.map((app) => [app.id, app])),
        RULES,
        searchLimits(),
        FIGURE_AUTHORITY,
        { context },
      ).ok,
    ).toBe(true);
  });

  it('never treats coordinate aliases, malformed births or directed translations as constructor spelling', () => {
    const midpoint: PointDefinition = { kind: 'midpoint', a: 'A', b: 'C' },
      point = auxiliaryId(midpoint);
    expect(auxiliaryDefinitionMatches(point, midpoint, { kind: 'division', a: 'A', b: 'C', t: q('1/2') })).toBe(false);
    expect(auxiliaryDefinitionMatches('aux:forged', midpoint, { kind: 'midpoint', a: 'C', b: 'A' })).toBe(false);
    const translation: PointDefinition = { kind: 'translation', origin: 'A', from: 'B', to: 'C' };
    expect(auxiliaryDefinitionMatches(auxiliaryId(translation), translation, { ...translation, from: 'C', to: 'B' })).toBe(false);
    const snapshot = constructorSnapshot([midpoint]),
      invalid = application(
        snapshot,
        { kind: 'construction.midpoint', point: 'aux:forged', a: 'A', b: 'C' },
        [],
        [{ kind: 'division', point: 'aux:forged', a: 'A', b: 'C', t: q('1/2') }],
        ['aux:forged'],
      );
    const scope = createCheckedFragmentScope({ snapshot, context, rules: RULES, authority: FIGURE_AUTHORITY });
    expect(scope.check(data(snapshot, [invalid], [ref(invalid)])).ok).toBe(false);
  });
});
