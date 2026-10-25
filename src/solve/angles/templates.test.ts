import { afterEach, describe, expect, it } from 'vitest';
import { equalIsoscelesCalculations, equalIsoscelesProfile } from '../templates/equalIsosceles';
import { checkedEqualSideCosine, equalSideCosineProfile } from '../templates/equalSideCosine';
import { createConciseCosineTemplate } from '../templates/cosineCalculation';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, planeId, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, LineRef, NamingContext, ProofSnapshot, RuleBinding } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from './registry';
import { equalPythagoreanCalculations, orthogonalMedianReuse } from './renderPolicy';
import { renderAngleSolution } from './templates';

const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
function fixture(snapshot: ProofSnapshot) {
  const apps: Application[] = [];
  const add = (binding: RuleBinding, parents: readonly EvidenceRef[] = []) => {
    const rule = ANGLE_RULES.find((rule) => rule.id === binding.kind)!;
    const inputs = parents.map((parent) => apps.find((app) => app.id === parent.app)!.outputs[parent.output]);
    const result = rule.check(snapshot, binding, inputs);
    if (!result) throw Error(`Rejected fixture application ${binding.kind}`);
    const app = application(snapshot, binding, parents, result.outputs, result.introduces);
    apps.push(app);
    return app;
  };
  const evidence = (claim: Claim) => {
    for (const app of apps) {
      const slot = app.outputs.findIndex((output) => factKey(output) === factKey(claim));
      if (slot >= 0) return ref(app, slot);
    }
    throw Error(`Missing fixture evidence ${claim.kind}`);
  };
  const length = (segment: LineRef) => {
    for (const app of apps) {
      const slot = app.outputs.findIndex((claim) => claim.kind === 'length-sq' && segment.every((point) => claim.segment.includes(point)));
      if (slot >= 0) return ref(app, slot);
    }
    const source = Object.entries(snapshot.sources).find(
      ([, { claim }]) => claim.kind === 'length-sq' && segment.every((point) => claim.segment.includes(point)),
    );
    if (!source) throw Error('No independently admitted fixture edge');
    return ref(add({ kind: 'source.admit', source: source[0] }));
  };
  const finish = () => {
    const graph = candidate(apps);
    const checked = replay(snapshot, graph.candidate, graph.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context });
    if (!checked.ok) throw Error(checked.error);
    return checked.proof;
  };
  return { apps, add, evidence, length, finish };
}
function faceProof(dimensions: string | Record<string, string>) {
  const scene = typeof dimensions === 'string' ? templateScene('cube', { a: dimensions }) : templateScene('box', dimensions);
  const snapshot = createFigureSnapshot(scene, ['A', 'B1', 'B', 'C1'], {}, {})!;
  const f = fixture(snapshot);
  f.add({ kind: 'definition.box', source: 'figure' });
  f.add({ kind: 'section.parallelogram', cycle: ['A', 'B', 'C1', 'D1'] }, [
    f.evidence({ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D1', 'C1'] }),
  ]);
  for (const [at, a, b] of [
    ['D', 'A', 'D1'],
    ['A1', 'B1', 'D1'],
    ['B', 'A', 'B1'],
  ]) {
    const first = f.length([at, a]),
      second = f.length([at, b]);
    f.add({ kind: 'metric.pythagoras', at, a, b }, [
      f.evidence({ kind: 'orthogonal-directions', first: [at, a], second: [at, b] }),
      first,
      second,
    ]);
  }
  const cosine = f.add({ kind: 'angle.cosine', at: 'A', a: 'B1', b: 'D1' }, [
    f.length(['A', 'B1']),
    f.length(['A', 'D1']),
    f.length(['B1', 'D1']),
  ]);
  f.add({ kind: 'angle.lines', first: ['A', 'B1'], second: ['B', 'C1'], at: 'A', a: 'B1', b: 'D1' }, [
    f.evidence({ kind: 'equal-directed-segments', first: ['A', 'D1'], second: ['B', 'C1'] }),
    ref(cosine),
  ]);
  return {
    snapshot,
    proof: f.finish(),
    question: {
      kind: 'angle-lines' as const,
      target: { kind: 'lines' as const, first: ['A', 'B1'] as const, second: ['B', 'C1'] as const },
    },
  };
}
function diameterProof() {
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'D' },
    centre = auxiliaryId(definition);
  const snapshot = createFigureSnapshot(
    templateScene('prism', { n: '6', a: '2', h: '3' }),
    ['A', 'D', 'B', 'E'],
    {},
    {
      [centre]: { origin: 'auxiliary', definition, preferredName: 'O' },
    },
  )!;
  const f = fixture(snapshot),
    cycle = snapshot.figure!.kind === 'regular-prism' ? snapshot.figure!.bottom : [];
  const regular = f.add({ kind: 'definition.regular-base', cycle, source: 'figure' });
  const middle = f.add({ kind: 'construction.midpoint', point: centre, a: 'A', b: 'D' });
  const established = f.add({ kind: 'regular.centre', cycle, centre }, [ref(regular), ref(middle)]);
  f.add({ kind: 'regular.diameter-incidence', cycle, centre, diameter: ['B', 'E'] }, [ref(regular), ref(established)]);
  const angle = f.add({ kind: 'regular.central-angle', cycle, centre, first: 'A', second: 'B' }, [ref(regular), ref(established)]);
  // The defining diameter also needs typed incidence in the angle application's ancestry.
  const endpointA = f.add({ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'D'] } });
  const endpointD = f.add({ kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['A', 'D'] } });
  f.add({ kind: 'incidence.affine', point: centre, carrier: { kind: 'line', line: ['A', 'D'] } }, [
    ref(middle),
    ref(endpointA),
    ref(endpointD),
  ]);
  f.add({ kind: 'angle.lines', first: ['A', 'D'], second: ['B', 'E'], at: centre, a: 'A', b: 'B' }, [
    f.evidence({ kind: 'on-line', point: centre, line: ['A', 'D'] }),
    ref(endpointA),
    f.evidence({ kind: 'on-line', point: centre, line: ['B', 'E'] }),
    ref(f.add({ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['B', 'E'] } })),
    ref(angle),
  ]);
  return {
    snapshot,
    proof: f.finish(),
    centre,
    question: { kind: 'angle-lines' as const, target: { kind: 'lines' as const, first: ['A', 'D'] as const, second: ['B', 'E'] as const } },
  };
}
function parallelDistanceProof() {
  const plane = 'plane:["A","B","C"]';
  const snapshot = createFigureSnapshot(
    templateScene('cube', { a: '2' }),
    ['A1', 'B1', 'A', 'B', 'C'],
    { [plane]: { triple: ['A', 'B', 'C'] } },
    {},
  )!;
  const f = fixture(snapshot);
  f.add({ kind: 'definition.box', source: 'figure' });
  const member = (point: string) => ref(f.add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } }));
  const at = member('A'),
    far = member('B');
  const zero = f.add({ kind: 'distance.zero', point: 'B', plane }, [far]);
  f.add({ kind: 'angle.line-plane-distance', line: ['A1', 'B1'], plane, at: 'A', far: 'B' }, [
    at,
    f.evidence({
      kind: 'parallel-directions',
      first: ['A', 'B'],
      second: ['A1', 'B1'],
    }),
    ref(zero),
    f.length(['A', 'B']),
  ]);
  return {
    snapshot,
    proof: f.finish(),
    question: { kind: 'angle-line-plane' as const, target: { kind: 'line-plane' as const, line: ['A1', 'B1'] as const, plane } },
  };
}
function pyramidProof() {
  const cycle = ['A', 'B', 'C', 'D'] as const,
    plane = 'plane:["A","B","C"]';
  const side = { kind: 'midpoint' as const, a: 'A', b: 'B' },
    diagonal = { kind: 'midpoint' as const, a: 'B', b: 'D' };
  const H = auxiliaryId(side),
    O = auxiliaryId(diagonal);
  const snapshot = createFigureSnapshot(
    templateScene('pyramid', { n: '4', a: '2', h: 'sqrt(3)' }),
    ['A', 'B', 'D', 'S'],
    {},
    {
      [H]: { origin: 'auxiliary', definition: side, preferredName: 'H' },
      [O]: { origin: 'auxiliary', definition: diagonal, preferredName: 'O' },
    },
  )!;
  const f = fixture(snapshot);
  const endpoint = (point: string) => ref(f.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'B'] } }));
  const A = endpoint('A');
  f.add({ kind: 'definition.regular-base', source: 'figure', cycle });
  const firstFoot = f.add({ kind: 'projection.foot-line', point: 'D', foot: 'A', line: ['A', 'B'] }, [
    A,
    f.evidence({ kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'B'] }),
  ]);
  const h = f.add({ kind: 'construction.midpoint', point: H, a: 'A', b: 'B' });
  const square = f.add({ kind: 'source.admit', source: 'template.square' });
  const length = f.length(['A', 'B']);
  const o = f.add({ kind: 'construction.midpoint', point: O, a: 'B', b: 'D' });
  const centre = f.add({ kind: 'square.centre', square: cycle, centre: O }, [ref(square), ref(o)]);
  const radius = f.add({ kind: 'square.midpoint-radius', square: cycle, centre: O, midpoint: H }, [
    ref(square),
    ref(centre),
    ref(h),
    length,
  ]);
  f.add({ kind: 'section.native-face', cycle, plane });
  const member = (point: string) => f.evidence({ kind: 'in-plane', point, plane });
  for (const [point, a, b, division] of [
    [H, 'A', 'B', h],
    [O, 'B', 'D', o],
  ] as const)
    f.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane } }, [ref(division), member(a), member(b)]);
  const contained = (line: LineRef) => ref(f.add({ kind: 'incidence.line-in-plane', line, plane }, line.map(member)));
  const OH = contained([H, O]);
  const normal = f.add({ kind: 'pyramid.height-direction', apex: 'S', centre: O, base: plane }, [ref(centre)]);
  const right = f.add({ kind: 'perpendicular.plane-direction', normal: ['S', O], line: [H, O], plane }, [ref(normal), OH]);
  const height = f.add({ kind: 'pyramid.stated-height', apex: 'S', centre: O, base: plane }, [ref(centre)]);
  const radiusLength = ref(
    radius,
    radius.outputs.findIndex((c) => c.kind === 'length-sq'),
  );
  const angle = f.add({ kind: 'angle.right-ratio', at: H, a: 'S', b: O, right: O }, [ref(right), ref(height), radiusLength]);
  const B = endpoint('B');
  const onEdge = f.add({ kind: 'incidence.affine', point: H, carrier: { kind: 'line', line: ['A', 'B'] } }, [ref(h), A, B]);
  const foot = f.add({ kind: 'projection.foot-line', point: O, foot: H, line: ['A', 'B'] }, [
    ref(onEdge),
    f.evidence({ kind: 'orthogonal-directions', first: [H, O], second: ['A', 'B'] }),
  ]);
  const projection = f.add({ kind: 'projection.foot-plane', point: 'S', foot: O, plane }, [member(O), ref(normal)]);
  const edge = contained(['A', 'B']);
  const secondFoot = f.add({ kind: 'perpendicular.three', point: 'S', projection: O, foot: H, plane, line: ['A', 'B'] }, [
    ref(projection),
    member(O),
    edge,
    ref(foot),
  ]);
  const noncollinear = f.add({ kind: 'section.noncollinear', cycle, triangle: ['A', 'B', 'D'] }, [
    f.evidence({ kind: 'convex-polygon', cycle }),
  ]);
  const transport = f.add({ kind: 'section.thales-converse', apex: 'B', first: ['A', 'D'], second: [H, O] }, [
    ref(noncollinear),
    ref(h),
    ref(o),
  ]);
  f.add(
    {
      kind: 'angle.dihedral-realization',
      edge: ['A', 'B'],
      first: 'D',
      second: 'S',
      firstFoot: 'A',
      secondFoot: H,
      at: H,
      firstRay: O,
      secondRay: 'S',
    },
    [ref(firstFoot), ref(secondFoot), ref(onEdge), ref(transport, 2), ref(angle)],
  );
  return {
    snapshot,
    proof: f.finish(),
    question: { kind: 'dihedral-edge' as const, target: { kind: 'dihedral' as const, edge: ['A', 'B'] as const, first: 'D', second: 'S' } },
  };
}
function tetrahedronProof(authored: boolean) {
  const scene = templateScene('tetrahedron', { a: '6' }),
    definition = { kind: 'midpoint' as const, a: 'A', b: 'B' };
  const middle = authored ? 'teacher-middle' : auxiliaryId(definition);
  if (authored) scene.points.push({ id: middle, name: 'K', role: 'aux', def: definition });
  const plane = planeId(['C', middle, 'D']);
  const snapshot = createFigureSnapshot(
    scene,
    ['A', 'B', 'C', 'D', ...(authored ? [middle] : [])],
    { [plane]: { triple: ['C', middle, 'D'] } },
    authored ? {} : { [middle]: { origin: 'auxiliary', definition, preferredName: 'H' } },
  )!;
  const f = fixture(snapshot);
  const source = Object.entries(snapshot.sources).find(([, record]) => record.claim.kind === 'division' && record.claim.point === middle);
  const midpoint = authored
    ? f.add({ kind: 'source.admit', source: source![0] })
    : f.add({ kind: 'construction.midpoint', point: middle, a: 'A', b: 'B' });
  const base = f.length(['A', 'B']);
  const medians = ['C', 'D'].map((vertex) =>
    f.add({ kind: 'metric.isosceles-altitude', vertex, a: 'A', b: 'B', midpoint: middle }, [
      ref(midpoint),
      f.length([vertex, 'A']),
      f.length([vertex, 'B']),
      base,
    ]),
  );
  const incidence = (point: string, carrier: Extract<RuleBinding, { kind: 'incidence.definition' }>['carrier']) =>
    ref(f.add({ kind: 'incidence.definition', point, carrier }, authored ? [] : [ref(midpoint)]));
  const c = incidence('C', { kind: 'plane', plane }),
    m = incidence(middle, { kind: 'plane', plane }),
    d = incidence('D', { kind: 'plane', plane });
  const first: LineRef = ['C', middle],
    second: LineRef = ['D', middle];
  const contained = (line: LineRef, parents: EvidenceRef[]) => ref(f.add({ kind: 'incidence.line-in-plane', line, plane }, parents));
  const cm = contained(first, [c, m]),
    dm = contained(second, [d, m]);
  const onFirst = incidence(middle, { kind: 'line', line: first }),
    onSecond = incidence(middle, { kind: 'line', line: second });
  const normal = f.add({ kind: 'perpendicular.two-directions', line: ['A', 'B'], first, second, plane, intersection: middle }, [
    ref(medians[0]),
    ref(medians[1]),
    cm,
    dm,
    onFirst,
    onSecond,
  ]);
  const cd = contained(['C', 'D'], [c, d]);
  const orthogonal = f.add({ kind: 'perpendicular.plane-direction', normal: ['A', 'B'], line: ['C', 'D'], plane }, [ref(normal), cd]);
  f.add({ kind: 'angle.lines-directions', first: ['A', 'B'], second: ['C', 'D'] }, [ref(orthogonal)]);
  return {
    snapshot,
    proof: f.finish(),
    question: { kind: 'angle-lines' as const, target: { kind: 'lines' as const, first: ['A', 'B'] as const, second: ['C', 'D'] as const } },
    middle,
  };
}
function equalAltitudeDihedral(octahedron: boolean) {
  const scene = templateScene(octahedron ? 'octahedron' : 'tetrahedron', { a: '4' }),
    definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
    middle = auxiliaryId(definition);
  const snapshot = createFigureSnapshot(
    scene,
    ['A', 'B', ...(octahedron ? ['S', 'S1'] : ['C', 'D'])],
    {},
    { [middle]: { origin: 'auxiliary', definition, preferredName: 'H' } },
  )!;
  const f = fixture(snapshot),
    midpoint = f.add({ kind: 'construction.midpoint', point: middle, a: 'A', b: 'B' }),
    base = f.length(['A', 'B']);
  const [first, second] = octahedron ? ['S', 'S1'] : ['C', 'D'];
  const altitudes = [first, second].map((vertex) =>
    f.add({ kind: 'metric.isosceles-altitude', vertex, a: 'A', b: 'B', midpoint: middle }, [
      ref(midpoint),
      f.length([vertex, 'A']),
      f.length([vertex, 'B']),
      base,
    ]),
  );
  let opposite: EvidenceRef;
  if (octahedron) {
    f.add({ kind: 'definition.octahedron', source: 'figure' });
    opposite = ref(
      f.add({ kind: 'metric.pythagoras', at: 'A', a: first, b: second }, [
        f.evidence({ kind: 'orthogonal-directions', first: ['A', first], second: ['A', second] }),
        f.length(['A', first]),
        f.length(['A', second]),
      ]),
    );
  } else opposite = f.length([first, second]);
  const angle = f.add({ kind: 'angle.cosine', at: middle, a: first, b: second }, [ref(altitudes[0], 1), ref(altitudes[1], 1), opposite]);
  const endpoints = ['A', 'B'].map((point) =>
    ref(f.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'B'] } })),
  );
  const on = f.add({ kind: 'incidence.affine', point: middle, carrier: { kind: 'line', line: ['A', 'B'] } }, [ref(midpoint), ...endpoints]);
  f.add({ kind: 'angle.linear-dihedral', edge: ['A', 'B'], first, second, firstFoot: middle, secondFoot: middle, translated: second }, [
    ref(on),
    ref(altitudes[0]),
    ref(on),
    ref(altitudes[1]),
    ref(angle),
  ]);
  return {
    snapshot,
    proof: f.finish(),
    question: { kind: 'dihedral-edge' as const, target: { kind: 'dihedral' as const, edge: ['A', 'B'] as const, first, second } },
  };
}
function nativeSignedCube() {
  const plane = planeId(['B', 'C', 'C1']),
    snapshot = createFigureSnapshot(
      templateScene('cube', { a: '4' }),
      ['A', 'B', 'D', 'C1'],
      { [plane]: { triple: ['B', 'C', 'C1'] } },
      {},
    )!;
  const f = fixture(snapshot);
  f.add({ kind: 'definition.box', source: 'figure' });
  const incidence = (point: string, carrier: Extract<RuleBinding, { kind: 'incidence.definition' }>['carrier']) =>
    ref(f.add({ kind: 'incidence.definition', point, carrier }));
  const b = incidence('B', { kind: 'plane', plane }),
    c1 = incidence('C1', { kind: 'plane', plane }),
    contained = f.add({ kind: 'incidence.line-in-plane', line: ['B', 'C1'], plane }, [b, c1]);
  const orthogonal = f.add({ kind: 'perpendicular.plane-direction', normal: ['A', 'B'], line: ['B', 'C1'], plane }, [
    f.evidence({ kind: 'line-perp-plane', line: ['A', 'B'], plane }),
    ref(contained),
  ]);
  const onB = incidence('B', { kind: 'line', line: ['A', 'B'] }),
    onA = incidence('A', { kind: 'line', line: ['A', 'B'] });
  const secondFoot = f.add({ kind: 'projection.foot-line', point: 'C1', foot: 'B', line: ['A', 'B'] }, [onB, ref(orthogonal)]);
  const firstFoot = f.add({ kind: 'projection.foot-line', point: 'D', foot: 'A', line: ['A', 'B'] }, [
    onA,
    f.evidence({ kind: 'orthogonal-directions', first: ['A', 'D'], second: ['A', 'B'] }),
  ]);
  const measured = f.add({ kind: 'angle.right-ratio', at: 'B', a: 'C', b: 'C1', right: 'C' }, [
    f.evidence({ kind: 'orthogonal-directions', first: ['C', 'B'], second: ['C', 'C1'] }),
    f.length(['B', 'C']),
    f.length(['C', 'C1']),
  ]);
  f.add(
    {
      kind: 'angle.dihedral-realization',
      edge: ['A', 'B'],
      first: 'D',
      second: 'C1',
      firstFoot: 'A',
      secondFoot: 'B',
      at: 'B',
      firstRay: 'C',
      secondRay: 'C1',
    },
    [
      ref(firstFoot),
      ref(secondFoot),
      onB,
      f.evidence({ kind: 'equal-directed-segments', first: ['B', 'C'], second: ['A', 'D'] }),
      ref(measured),
    ],
  );
  return {
    snapshot,
    proof: f.finish(),
    question: {
      kind: 'dihedral-edge' as const,
      target: { kind: 'dihedral' as const, edge: ['A', 'B'] as const, first: 'D', second: 'C1' },
    },
  };
}
function projectedLineAngle() {
  const plane = planeId(['A', 'B', 'C']);
  const snapshot = createFigureSnapshot(
    templateScene('box', { a: '3', b: '4', c: '12' }),
    ['A', 'C1', 'C', 'B'],
    { [plane]: { triple: ['A', 'B', 'C'], displayOrder: ['C', 'B', 'A'] } },
    {},
  )!;
  const f = fixture(snapshot);
  f.add({ kind: 'definition.box', source: 'figure' });
  const member = (point: string) => ref(f.add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } }));
  const a = member('A'),
    c = member('C');
  const contained = f.add({ kind: 'incidence.line-in-plane', line: ['A', 'C'], plane }, [a, c]);
  const normal = f.evidence({ kind: 'line-perp-plane', line: ['C', 'C1'], plane });
  const right = f.add({ kind: 'perpendicular.plane-direction', normal: ['C', 'C1'], line: ['A', 'C'], plane }, [normal, ref(contained)]);
  const diagonal = f.add({ kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [
    f.evidence({ kind: 'orthogonal-directions', first: ['B', 'A'], second: ['B', 'C'] }),
    f.length(['A', 'B']),
    f.length(['B', 'C']),
  ]);
  const angle = f.add({ kind: 'angle.right-ratio', at: 'A', a: 'C1', b: 'C', right: 'C' }, [
    ref(right),
    ref(diagonal),
    f.length(['C', 'C1']),
  ]);
  const foot = f.add({ kind: 'projection.foot-plane', point: 'C1', foot: 'C', plane }, [c, normal]);
  const on = (point: string) => ref(f.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'C1'] } }));
  f.add({ kind: 'angle.line-plane-projection', line: ['A', 'C1'], plane, at: 'A', far: 'C1', foot: 'C' }, [
    a,
    on('A'),
    on('C1'),
    ref(foot),
    ref(angle),
  ]);
  return {
    snapshot,
    proof: f.finish(),
    question: { kind: 'angle-line-plane' as const, target: { kind: 'line-plane' as const, line: ['A', 'C1'] as const, plane } },
  };
}
function cubePlaneAngle() {
  const first = planeId(['A', 'B', 'C']),
    second = planeId(['B', 'D', 'C1']);
  const definition = { kind: 'midpoint' as const, a: 'B', b: 'D' },
    middle = auxiliaryId(definition);
  const snapshot = createFigureSnapshot(
    templateScene('cube', { a: '4' }),
    ['A', 'B', 'C', 'D', 'C1'],
    { [first]: { triple: ['A', 'B', 'C'] }, [second]: { triple: ['B', 'D', 'C1'] } },
    { [middle]: { origin: 'auxiliary', definition, preferredName: 'H' } },
  )!;
  const f = fixture(snapshot),
    midpoint = f.add({ kind: 'construction.midpoint', point: middle, a: 'B', b: 'D' });
  f.add({ kind: 'definition.box', source: 'figure' });
  for (const [a, b] of [
    ['D', 'B'],
    ['B', 'C1'],
    ['D', 'C1'],
  ])
    f.add({ kind: 'metric.pythagoras', at: 'C', a, b }, [
      f.evidence({ kind: 'orthogonal-directions', first: ['C', a], second: ['C', b] }),
      f.length(['C', a]),
      f.length(['C', b]),
    ]);
  const altitudes = ['C', 'C1'].map((vertex) =>
    f.add({ kind: 'metric.isosceles-altitude', vertex, a: 'B', b: 'D', midpoint: middle }, [
      ref(midpoint),
      f.length([vertex, 'B']),
      f.length([vertex, 'D']),
      f.length(['B', 'D']),
    ]),
  );
  const member = (point: string, plane = first) => {
    const claim: Claim = { kind: 'in-plane', point, plane };
    return f.apps.some((app) => app.outputs.some((output) => factKey(output) === factKey(claim)))
      ? f.evidence(claim)
      : ref(f.add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } }));
  };
  const inH = f.add({ kind: 'incidence.affine', point: middle, carrier: { kind: 'plane', plane: first } }, [
    ref(midpoint),
    member('B'),
    member('D'),
  ]);
  const contained = f.add({ kind: 'incidence.line-in-plane', line: ['C', middle], plane: first }, [member('C'), ref(inH)]);
  const right = f.add({ kind: 'perpendicular.plane-direction', normal: ['C', 'C1'], line: ['C', middle], plane: first }, [
    f.evidence({ kind: 'line-perp-plane', line: ['C', 'C1'], plane: first }),
    ref(contained),
  ]);
  const measured = f.add({ kind: 'angle.right-ratio', at: middle, a: 'C', b: 'C1', right: 'C' }, [
    ref(right),
    f.length(['C', 'C1']),
    f.length(['C', middle]),
  ]);
  const endpoint = (point: string) => ref(f.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['B', 'D'] } }));
  const on = f.add({ kind: 'incidence.affine', point: middle, carrier: { kind: 'line', line: ['B', 'D'] } }, [
    ref(midpoint),
    endpoint('B'),
    endpoint('D'),
  ]);
  const dihedral = f.add(
    { kind: 'angle.linear-dihedral', edge: ['B', 'D'], first: 'C', second: 'C1', firstFoot: middle, secondFoot: middle, translated: 'C1' },
    [ref(on), ref(altitudes[0]), ref(on), ref(altitudes[1]), ref(measured)],
  );
  f.add({ kind: 'angle.planes', first, second, edge: ['B', 'D'], firstSide: 'C', secondSide: 'C1' }, [
    member('B'),
    member('D'),
    member('B', second),
    member('D', second),
    member('C'),
    member('C1', second),
    ref(dihedral),
  ]);
  return { snapshot, proof: f.finish(), question: { kind: 'angle-planes' as const, target: { kind: 'planes' as const, first, second } } };
}
afterEach(() => setAppLocale('ru'));
function checkRender(
  input:
    | ReturnType<typeof faceProof>
    | ReturnType<typeof diameterProof>
    | ReturnType<typeof parallelDistanceProof>
    | ReturnType<typeof pyramidProof>
    | ReturnType<typeof tetrahedronProof>
    | ReturnType<typeof equalAltitudeDihedral>
    | ReturnType<typeof nativeSignedCube>
    | ReturnType<typeof projectedLineAngle>
    | ReturnType<typeof cubePlaneAngle>,
) {
  const before = stableKey([input.snapshot, input.proof]);
  const results = [];
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const result = renderAngleSolution(input.snapshot, input.proof, ANGLE_RULES, input.question);
    expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(result.solution.steps.length);
    for (const step of result.solution.steps) {
      expect(step.lines.reduce((rows, line) => rows + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
    }
    expect(Object.values(result.rendered.diagnostics).flat().sort()).toEqual(input.proof.applications.map((app) => app.id).sort());
    results.push(result);
  }
  expect(stableKey([input.snapshot, input.proof])).toBe(before);
  expect(results[0].plan).toEqual(results[1].plan);
  expect(results[0].solution.steps.map((step) => step.lines)).toEqual(results[1].solution.steps.map((step) => step.lines));
  return results[0];
}
describe('native angle grouping from checked rule applications', () => {
  it.each([
    ['1/3', '\\left(2\\cdot \\dfrac{2}{9}-\\dfrac{2}{9}\\right) : \\left(2\\cdot \\dfrac{2}{9}\\right)'],
    [{ a: '4', b: '4', c: '2/3' }, '\\left(2\\cdot \\dfrac{148}{9}-32\\right) : \\left(2\\cdot \\dfrac{148}{9}\\right)'],
  ] as const)('substitutes fractional checked cosine sides without nested fraction bars for %s', (dimensions, substituted) => {
    const input = faceProof(dimensions),
      rendered = checkRender(input),
      app = input.proof.applications.find((member) => member.binding.kind === 'angle.cosine')!,
      block = rendered.plan.blocks.find((member) => member.applications.some((application) => application.id === app.id))!;
    const naming: NamingContext = {
      names: Object.fromEntries(Object.entries(input.snapshot.points).map(([id, point]) => [id, point.name ?? id])),
      point: (id) => ({ id, name: naming.names[id], position: input.proof.points[id] }),
      plane: () => {
        throw new Error('The cosine fragment has no plane');
      },
      planeRef: () => {
        throw new Error('The cosine fragment has no plane');
      },
      forApplication: () => naming,
    };
    const fragment = createConciseCosineTemplate(input.proof)(app, { block, naming });
    expect(fragment).not.toBeNull();
    expect(fragment!.lines).toHaveLength(4);
    expect(fragment!.lines[2]).toBe(`\\cos\\theta=${substituted}`);
    expect(fragment!.lines[3]).not.toContain('\\dfrac{\\dfrac');
  });
  it.each(['4', '1/3', 'sqrt(3)'])('keeps all three Pythagorean apps while sharing equal calculations for cube edge %s', (edge) => {
    const input = faceProof(edge),
      rendered = checkRender(input);
    const cosine = input.proof.applications.find((app) => app.binding.kind === 'angle.cosine')!;
    const archive = Object.fromEntries(input.proof.applications.map((app) => [app.id, app])),
      reached = new Set<string>();
    const visit = (id: string) => {
      if (reached.has(id)) return;
      archive[id].premises.forEach((ref) => visit(ref.app));
      reached.add(id);
    };
    visit(cosine.id);
    const rays = replay(
      input.snapshot,
      { root: ref(cosine), applications: [...reached] },
      archive,
      ANGLE_RULES,
      undefined,
      FIGURE_AUTHORITY,
      { context },
    );
    if (!rays.ok) throw Error(rays.error);
    expect(
      checkedEqualSideCosine(
        rays.proof.applications.find((app) => app.id === cosine.id)!,
        rays.proof,
      ),
    ).toBe(true);
    expect(equalSideCosineProfile(cosine, input.proof)).toBe(3);
    expect(input.snapshot.section).toBeUndefined();
    expect(input.proof.cost).toBe(5);
    expect(input.proof.applications.filter((app) => app.rule === 'metric.pythagoras')).toHaveLength(3);
    expect(equalPythagoreanCalculations(input.proof.applications, input.proof)[0]).toHaveLength(3);
    expect(rendered.plan.blocks).toHaveLength(3);
    expect(rendered.plan.blocks.every((block) => block.grouped)).toBe(true);
    const compact = rendered.solution.steps[1].lines.filter((line) => line.startsWith('\\cos\\theta='));
    expect(compact).toEqual([
      '\\cos\\theta=\\dfrac{2AB_{1}^{2}-B_{1}D_{1}^{2}}{2AB_{1}^{2}}',
      '\\cos\\theta=\\dfrac{2-1}{2}=\\dfrac{1}{2}',
    ]);
    for (const formula of compact) {
      const start = formula.indexOf('\\dfrac{') + '\\dfrac{'.length;
      let depth = 0,
        terms = 1;
      for (const symbol of formula.slice(start)) {
        if (symbol === '{') depth++;
        else if (symbol === '}') {
          if (!depth) break;
          depth--;
        } else if (!depth && (symbol === '+' || symbol === '-')) terms++;
      }
      expect(terms).toBeLessThanOrEqual(2);
    }
    expect(rendered.solution.answerTex).toBe('\\varphi = 60^\\circ');
    expect(rendered.solution.steps[1].note).toContain('AB₁ = AD₁ = B₁D₁');
    expect(rendered.solution.steps[1].lines.join(' ')).toContain('AD_{1}=B_{1}D_{1}=AB_{1}');
    expect(rendered.solution.steps[1].note).toContain('ADD₁, B₁A₁D₁, ABB₁');
  });
  it('prints the consumed parallel carrier before the distance angle conclusion', () => {
    const input = parallelDistanceProof(),
      rendered = checkRender(input);
    const step = rendered.solution.steps.at(-1)!;
    expect(step.lines[0]).toBe('A_{1}B_{1}\\parallel AB');
    expect(step.note).toContain('A₁B₁ ∥ AB. Замена прямой параллельной сохраняет угол с плоскостью.');
    expect(rendered.solution.answerTex).toBe('\\varphi = 0^\\circ');
  });
  it('assembles native pyramid incidence, positive transport and angle fragments completely', () => {
    const input = pyramidProof(),
      rendered = checkRender(input);
    expect(input.proof.cost).toBe(12);
    expect(input.snapshot.section).toBeUndefined();
    expect(rendered.solution.steps.length).toBeLessThanOrEqual(8);
    expect(
      rendered.solution.steps
        .filter((step) => step.defines)
        .map((step) => step.defines)
        .sort(),
    ).toEqual(['H', 'O']);
    expect(rendered.solution.steps.at(-1)!.lines).toContain('HO\\parallel AD,\\quad HO=\\dfrac{1}{2}\\,AD');
    expect(rendered.solution.answerTex).toBe('\\varphi = 60^\\circ');
  });
  it.each([false, true])('keeps both orthogonality-only median applications in three tetrahedron blocks (authored=%s)', (authored) => {
    const input = tetrahedronProof(authored),
      rendered = checkRender(input);
    expect(equalIsoscelesCalculations(input.proof.applications, input.proof)[0]).toHaveLength(2);
    expect(orthogonalMedianReuse(input.proof)).toBe(true);
    expect(input.proof.cost).toBe(authored ? 4 : 6);
    expect(input.proof.applications.filter((app) => app.rule === 'metric.isosceles-altitude')).toHaveLength(2);
    expect(rendered.plan.blocks).toHaveLength(3);
    expect(rendered.solution.steps[0].title.replace('Медианы ', '').split(', ').sort()).toEqual(authored ? ['CK', 'DK'] : ['CH', 'DH']);
    expect(rendered.solution.steps[0].note).toContain('CAB');
    expect(rendered.solution.steps[0].note).toContain('DAB');
    expect(rendered.solution.steps[0].lines.filter((line) => line.includes('\\perp'))).toHaveLength(2);
    expect(rendered.solution.steps[0].lines.some((line) => line.includes('^{2}') || line.includes('\\sqrt'))).toBe(false);
    expect(rendered.solution.steps[1].note).toContain(authored ? 'CK и DK пересекаются в K' : 'CH и DH пересекаются в H');
    expect(rendered.solution.answerTex).toBe('\\varphi = 90^\\circ');
    expect(rendered.rendered.names[input.middle]).toBe(authored ? 'K' : 'H');
  });
  it.each([false, true])('shares checked equal altitude arithmetic and retains a signed dihedral (octahedron=%s)', (octahedron) => {
    const input = equalAltitudeDihedral(octahedron),
      rendered = checkRender(input),
      group = equalIsoscelesCalculations(input.proof.applications, input.proof)[0];
    expect(equalIsoscelesProfile(group, input.proof)).toBe(9);
    expect(input.proof.cost).toBe(octahedron ? 7 : 6);
    expect(rendered.plan.blocks).toHaveLength(octahedron ? 4 : 3);
    const root = input.proof.applications.find((app) => app.id === input.proof.root.app)!.outputs[input.proof.root.output];
    expect(root.kind === 'angle' && root.value.cosSign).toBe(octahedron ? -1 : 1);
    const lines = rendered.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(lines).toContain(octahedron ? 'SH=S_{1}H=2\\sqrt{3}' : 'CH=DH=2\\sqrt{3}');
    expect(lines).not.toContain('\\dfrac{-');
    if (octahedron) expect(lines).toContain('-\\dfrac{8}{24}');
    expect(
      rendered.solution.steps.flatMap((step) => step.lines).filter((line) => line.startsWith(octahedron ? 'SH^{2}=16-' : 'CH^{2}=16-')),
    ).toHaveLength(1);
  });
  it('separates native foot reasons from signed cube realization without changing its original witnesses', () => {
    const input = nativeSignedCube(),
      rendered = checkRender(input);
    expect(input.proof.cost).toBe(3);
    expect(input.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
    expect(rendered.plan.blocks).toHaveLength(3);
    expect(rendered.solution.steps[1].note).toContain('основание перпендикуляра');
    expect(rendered.solution.steps.at(-1)!.lines).toContain('BC\\parallel AD,\\quad BC=AD');
    expect(rendered.solution.answerTex).toBe('\\varphi = 45^\\circ');
  });
  it('groups the consumed foot with its angle reading and preserves plane spelling and the acute-angle reason', () => {
    const input = projectedLineAngle(),
      rendered = checkRender(input);
    const rootBlock = rendered.plan.blocks.find((block) => block.applications.some((app) => app.id === input.proof.root.app))!;
    expect(rootBlock.applications.some((app) => app.binding.kind === 'projection.foot-plane')).toBe(true);
    const last = rendered.solution.steps.find((step) => step.id === rootBlock.id)!;
    expect(last.note).toContain('C — ортогональная проекция C₁');
    expect(last.note).toContain('Прямая AC — проекция AC₁');
    expect(last.note).toContain('(CBA)');
    if (last.lines.some((line) => line.includes('operatorname{tg}'))) expect(last.note).toContain('Угол острый');
  });
  it('groups all three native diagonals while preserving both distinct median perpendiculars for a plane angle', () => {
    const input = cubePlaneAngle(),
      rendered = checkRender(input);
    expect(input.proof.cost).toBe(10);
    expect(rendered.solution.steps).toHaveLength(4);
    const calculations = rendered.plan.blocks.filter((block) => block.applications.some((app) => app.binding.kind === 'metric.pythagoras'));
    expect(calculations).toHaveLength(1);
    expect(calculations[0].applications.filter((app) => app.binding.kind === 'metric.pythagoras')).toHaveLength(3);
    const medians = input.proof.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude');
    expect(equalIsoscelesCalculations(medians, input.proof)).toHaveLength(0);
    const lines = rendered.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(lines).toContain('CH\\perp BD');
    expect(lines).toContain('C_{1}H\\perp BD');
    expect(lines).toContain('\\cos\\varphi=|\\cos\\theta|');
  });
  it('retains three different diagonal calculations for an unequal box', () => {
    const input = faceProof({ a: '2', b: '3', c: '5' }),
      rendered = checkRender(input);
    expect(equalPythagoreanCalculations(input.proof.applications, input.proof)).toEqual([]);
    const formulas = rendered.solution.steps.flatMap((step) => step.lines);
    expect(formulas.filter((line) => line.includes('^{2}=') && line.includes('+'))).toHaveLength(6);
    expect(formulas.join(' ')).toContain('9+25');
    expect(formulas.join(' ')).toContain('4+9');
    expect(formulas.join(' ')).toContain('4+25');
  });
  it('visits an introduced centre and zero-row diameter fragment in ordered nonsection groups', () => {
    const input = diameterProof(),
      rendered = checkRender(input);
    expect(input.snapshot.section).toBeUndefined();
    expect(input.proof.cost).toBe(4);
    expect(rendered.solution.steps.length).toBeLessThanOrEqual(4);
    expect(rendered.solution.steps[0].defines).toBe('O');
    expect(rendered.solution.steps.at(-1)!.note).toContain('центр O');
    expect(rendered.rendered.names[input.centre]).toBe('O');
  });
});
