import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { parseExact as n } from '../../math/parse';
import { application, fixed, ref } from '../claim/core.testSupport';
import { freezeSnapshot, immutable } from '../claim/identity';
import type { Application, Claim, EvidenceRef, LineRef, ProofContext, ReplayedProof, RuleBinding, Tetra, Triple } from '../claim/types';
import { auditSkewMethod, skewMethodPolicy } from './methodPolicy';
import type { SkewQuestion } from './types';

const question: SkewQuestion = { kind: 'distance-skew-lines', first: ['A', 'B'], second: ['C', 'D'] };
const context: ProofContext = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false };
const L = (segment: LineRef, value = '4'): Claim => ({ kind: 'length-sq', segment, value: n(value) });
const V = (tetra: Tetra = ['A', 'B', 'C', 'D']): Claim => ({ kind: 'tetra-volume-sq', tetra, value: n('16/9') });
const D = (point = 'C', plane = 'base'): Claim => ({ kind: 'distance-sq', point, plane, value: n('4') });
const pair = (first = question.first, second = question.second): Claim => ({
  kind: 'distance-between-lines-sq',
  first,
  second,
  value: n('4'),
});
const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
function fixture() {
  return freezeSnapshot({
    points: {
      A: fixed(0, 0, 0),
      B: fixed(2, 0, 0),
      C: fixed(0, 1, 2),
      D: fixed(0, 3, 2),
      U: fixed(0, 2, 0),
      Q: fixed(0, 0, 2),
      X: fixed(3, 0, 0),
      Y: fixed(3, 0, 2),
      M: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'Q' } },
    },
    planes: { base: { triple: ['A', 'B', 'U'] }, alias: { triple: ['U', 'B', 'A'] }, lateral: { triple: ['A', 'C', 'D'] } },
    sources: {},
    reservedNames: [],
  });
}
/** Isolated policy fixtures: exact-reference graphs, NOT source-authorized theorem replay.
 * Tesla's geometric readings and public registry integration are a separate later gate. */
function graph(snapshot = fixture()) {
  const apps: Application[] = [];
  const add = (binding: RuleBinding, outputs: readonly Claim[], premises: readonly EvidenceRef[] = []) => {
    const app = application(snapshot, binding, premises, outputs);
    apps.push(app);
    return ref(app);
  };
  const given = (claim: Claim) => add({ kind: 'source.admit', source: `isolated:${apps.length}` }, [claim]);
  const proof = (root: EvidenceRef, method: ProofContext['method'] = 'synthetic'): ReplayedProof =>
    immutable({ snapshot: snapshot.id, root, applications: apps, context: { ...context, method }, points: {}, cost: 0 });
  const volume = (
    height?: EvidenceRef,
    extras: readonly EvidenceRef[] = [],
    apex = 'B',
    foot = 'A',
    basePlane = 'lateral',
    base: Triple = ['A', 'C', 'D'],
  ) =>
    add(
      { kind: 'volume.base-height', tetra: [apex, ...base], apex, foot, basePlane, base },
      [V([apex, ...base])],
      [
        given({ kind: 'triangle-area-sq', triangle: base, value: n('4') }),
        ...base.map((p) => given(member(p, basePlane))),
        given(member(foot, basePlane)),
        given({ kind: 'line-perp-plane', line: [apex, foot], plane: basePlane }),
        height ?? given(L([apex, foot])),
        ...extras,
      ],
    );
  const finish = (volume: EvidenceRef, extra: readonly EvidenceRef[] = []) =>
    add(
      { kind: 'distance.lines-volume', first: question.first, second: question.second },
      [pair()],
      [
        volume,
        given(L(question.first)),
        given(L(question.second)),
        given({
          kind: 'angle',
          target: { kind: 'lines', first: question.first, second: question.second },
          value: { cosSquared: n('0'), cosSign: 0 },
        }),
        ...extra,
      ],
    );
  const planeFinish = (height: EvidenceRef, extras: readonly EvidenceRef[] = []) =>
    add(
      { kind: 'distance.lines-plane', first: question.first, second: question.second, plane: 'base', carrier: ['A', 'U'], point: 'C' },
      [pair()],
      [
        height,
        given({ kind: 'line-in-plane', line: question.first, plane: 'base' }),
        given({ kind: 'line-in-plane', line: ['A', 'U'], plane: 'base' }),
        given({ kind: 'parallel-directions', first: ['A', 'U'], second: question.second }),
        given({ kind: 'on-line', point: 'C', line: question.second }),
        ...extras,
      ],
    );
  const planeDistance = (v: EvidenceRef) =>
    add(
      { kind: 'distance.from-volume', point: 'C', plane: 'base', base: ['A', 'B', 'U'] },
      [D()],
      [
        v,
        given({ kind: 'triangle-area-sq', triangle: ['A', 'B', 'U'], value: n('4') }),
        ...['A', 'B', 'U'].map((p) => given(member(p, 'base'))),
      ],
    );
  const normal = () => [
    given({ kind: 'on-line', point: 'Q', line: question.second }),
    given({ kind: 'orthogonal-directions', first: ['A', 'Q'], second: question.first }),
    given({ kind: 'orthogonal-directions', first: ['A', 'Q'], second: question.second }),
  ];
  return { snapshot, apps, add, given, proof, volume, finish, planeFinish, planeDistance, normal };
}

describe('skew method audit — isolated policy graphs, no production source replay', () => {
  it.each(['synthetic', 'volume'] as const)('accepts independent consumed endpoint volume under %s without rewriting context', (method) => {
    const g = graph(),
      proof = g.proof(g.finish(g.volume()), method);
    expect(auditSkewMethod(g.snapshot, proof, question)).toEqual({ ok: true });
    expect(auditSkewMethod(g.snapshot, proof, question, 'volume')).toEqual({ ok: true });
    expect(proof.context.method).toBe(method);
  });
  it('accepts an independent height numerically equal to the pair distance', () => {
    const g = graph(),
      root = g.finish(g.volume(g.given(L(['A', 'B'], '4')), g.normal()));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question).ok).toBe(true);
  });
  it('checks all endpoint reversals and pair exchanges; copies the original question', () => {
    const g = graph(),
      proof = g.proof(g.finish(g.volume()));
    for (const reverseFirst of [false, true])
      for (const reverseSecond of [false, true])
        for (const exchange of [false, true]) {
          const first = (reverseFirst ? [...question.first].reverse() : [...question.first]) as [string, string];
          const second = (reverseSecond ? [...question.second].reverse() : [...question.second]) as [string, string];
          const q: SkewQuestion = { kind: question.kind, first: exchange ? second : first, second: exchange ? first : second };
          const policy = skewMethodPolicy(g.snapshot, q, 'volume');
          first[0] = 'X';
          second[0] = 'Y';
          expect(policy.accept(g.snapshot, proof)).toBe(true);
          expect(Object.isFrozen(policy)).toBe(true);
        }
    expect(auditSkewMethod(g.snapshot, proof, { ...question, first: ['A', 'X'] }).ok).toBe(false);
  });
  it('separates argument identities and refuses a non-school method context', () => {
    const g = graph(),
      root = g.finish(g.volume());
    expect(skewMethodPolicy(g.snapshot, question, 'geometry').id).not.toBe(skewMethodPolicy(g.snapshot, question, 'volume').id);
    expect(auditSkewMethod(g.snapshot, g.proof(root, 'traces'), question).ok).toBe(false);
  });
  it('rejects swapped output references, wrong snapshots, missing ancestors and cycles', () => {
    const g = graph(),
      root = g.finish(g.volume()),
      proof = g.proof(root);
    expect(auditSkewMethod(g.snapshot, { ...proof, root: { ...root, output: 9 } }, question)).toEqual({
      ok: false,
      reason: 'invalid-proof',
    });
    expect(auditSkewMethod(g.snapshot, { ...proof, applications: proof.applications.slice(1) }, question).ok).toBe(false);
    expect(auditSkewMethod(g.snapshot, { ...proof, snapshot: 'other' }, question).ok).toBe(false);
    const other = freezeSnapshot({ ...g.snapshot, reservedNames: ['other'] });
    expect(skewMethodPolicy(g.snapshot, question).accept(other, proof)).toBe(false);
    expect(
      auditSkewMethod(
        g.snapshot,
        { ...proof, applications: proof.applications.map((a) => (a.id === root.app ? { ...a, premises: [root] } : a)) },
        question,
      ).ok,
    ).toBe(false);
  });
  it('accepts geometric common perpendiculars only under geometry; a disconnected volume cannot qualify', () => {
    const g = graph();
    const root = g.add(
      { kind: 'distance.lines-common-perpendicular', first: question.first, second: question.second, p: 'A', q: 'Q' },
      [pair()],
      [g.given(L(['A', 'Q'])), ...g.normal()],
    );
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: true });
    expect(auditSkewMethod(g.snapshot, g.proof(root, 'volume'), question).ok).toBe(false);
    expect(auditSkewMethod(g.snapshot, g.proof(root), question, 'volume').ok).toBe(false);
    g.volume();
    expect(auditSkewMethod(g.snapshot, g.proof(root, 'volume'), question)).toEqual({ ok: false, reason: 'invalid-proof' });
  });
  it('requires the actual positive endpoint tetrahedron output, not an unrelated volume', () => {
    for (const tetra of [
      ['A', 'B', 'C', 'U'],
      ['A', 'B', 'C', 'D'],
    ] as const) {
      const g = graph(),
        root = g.finish(g.given(V(tetra)));
      expect(auditSkewMethod(g.snapshot, g.proof(root, 'volume'), question).ok).toBe(false);
    }
  });
  it.each(['synthetic', 'volume'] as const)('rejects a target pair-distance ancestor under %s, including carrier renaming', (method) => {
    const g = graph();
    const prior = g.given(pair(['B', 'A'], ['D', 'C']));
    const disguised = g.add({ kind: 'metric.equal-segment', first: ['A', 'Q'], second: ['A', 'B'] }, [L(['A', 'B'])], [prior]);
    const root = g.finish(g.volume(disguised));
    expect(auditSkewMethod(g.snapshot, g.proof(root, method), question)).toEqual({ ok: false, reason: 'dependent-measurement' });
  });
  it.each(['A,Q', 'A,M', 'Q,M'])('rejects derived common-perpendicular or affine metric %s in volume ancestry', (text) => {
    const g = graph(),
      segment = text.split(',') as [string, string];
    const metric = g.add(
      { kind: 'metric.pythagoras', at: 'B', a: segment[0], b: segment[1] },
      [L(segment)],
      [...g.normal(), g.given({ kind: 'division', point: 'M', a: 'A', b: 'Q', t: n('1/2') })],
    );
    const root = g.finish(g.volume(metric));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: false, reason: 'dependent-measurement' });
  });
  it('does not taint an unused metric co-output from the same application', () => {
    const g = graph();
    const lengths = g.add({ kind: 'metric.pythagoras', at: 'U', a: 'A', b: 'B' }, [L(['A', 'B']), L(['A', 'Q'])], g.normal());
    const root = g.finish(g.volume(lengths));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: true });
  });
  it.each(['equal-length', 'equal-directed-segments', 'directed-scale'] as const)(
    'tracks %s roles without comparing scalar values',
    (kind) => {
      const g = graph();
      const relation: Claim =
        kind === 'directed-scale'
          ? { kind, first: ['A', 'Q'], second: ['X', 'Y'], scale: n('2') }
          : { kind, first: ['A', 'Q'], second: ['X', 'Y'] };
      const measured = g.add({ kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'Q' }, [L(['A', 'Q'])], g.normal());
      const metric = g.add(
        { kind: 'metric.equal-segment', first: ['A', 'Q'], second: ['X', 'Y'] },
        [L(['X', 'Y'], '16')],
        [measured, g.given(relation)],
      );
      expect(auditSkewMethod(g.snapshot, g.proof(g.finish(g.volume(metric))), question).ok).toBe(false);
    },
  );
  it('allows an independent supporting edge despite a proved equality to the target length', () => {
    const g = graph();
    const equality = g.given({ kind: 'equal-length', first: ['A', 'Q'], second: ['A', 'B'] });
    const root = g.finish(g.volume(g.given(L(['A', 'B'])), [...g.normal(), equality]));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: true });
  });
  it('rejects an ancestor on a renamed original carrier while preserving exact root identity', () => {
    const g = graph();
    const prior = g.add(
      { kind: 'distance.lines-common-perpendicular', first: ['A', 'X'], second: question.second, p: 'A', q: 'Q' },
      [pair(['A', 'X'])],
      [g.given({ kind: 'on-line', point: 'X', line: question.first })],
    );
    const root = g.finish(g.volume(prior));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: false, reason: 'dependent-measurement' });
  });
  it('recognizes the common perpendicular from a perpendicular-to-plane witness', () => {
    const g = graph();
    const metric = g.add(
      { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'Q' },
      [L(['A', 'Q'])],
      [
        g.given({ kind: 'on-line', point: 'Q', line: question.second }),
        g.given({ kind: 'line-perp-plane', line: ['A', 'Q'], plane: 'base' }),
        g.given({ kind: 'direction-in-plane', line: question.second, plane: 'base' }),
      ],
    );
    expect(auditSkewMethod(g.snapshot, g.proof(g.finish(g.volume(metric))), question).ok).toBe(false);
  });
  it.each(['line-perp-plane', 'foot-line'] as const)('rejects a measured common perpendicular with a reverse %s witness', (kind) => {
    const scene = templateScene('tetrahedron', { a: '6' });
    scene.points.push(
      { id: 'H', name: 'H', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'D' } },
    );
    const snapshot = createFigureSnapshot(scene, ['H', 'M'], { section: { triple: ['A', 'B', 'M'] } }, {})!;
    const g = graph(snapshot);
    const witness: Claim =
      kind === 'line-perp-plane'
        ? { kind, line: question.second, plane: 'section' }
        : { kind, point: 'C', line: ['H', 'M'], foot: 'M' };
    const height = g.add(
      { kind: 'metric.isosceles-altitude', a: 'A', b: 'B', vertex: 'M', midpoint: 'H' },
      [L(['H', 'M'], '18'), { kind: 'orthogonal-directions', first: ['H', 'M'], second: question.first }],
      [
        g.given({ kind: 'division', point: 'H', a: 'A', b: 'B', t: n('1/2') }),
        g.given({ kind: 'division', point: 'M', a: 'C', b: 'D', t: n('1/2') }),
        g.given(witness),
      ],
    );
    const half = g.volume(undefined, [height], 'C', 'M', 'section', ['A', 'B', 'M']);
    const full = g.add({ kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'C', b: 'D', point: 'M' }, [V()], [half]);
    const root = g.finish(full);
    expect(auditSkewMethod(snapshot, g.proof(root, 'volume'), question)).toEqual({ ok: false, reason: 'dependent-measurement' });
  });
  it('recognizes a common-perpendicular point-line distance in the volume ancestry', () => {
    const g = graph();
    const metric = g.add(
      { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'Q' },
      [{ kind: 'distance-to-line-sq', point: 'Q', line: question.first, value: n('4') }],
      g.normal(),
    );
    expect(auditSkewMethod(g.snapshot, g.proof(g.finish(g.volume(metric))), question)).toEqual({
      ok: false,
      reason: 'dependent-measurement',
    });
  });
  it('forbids a literal target supporting height while allowing literal dimensions in other roles', () => {
    const g = graph(),
      forbidden = g.volume(g.given(L(['A', 'Q'])), g.normal(), 'Q', 'A', 'base', ['A', 'B', 'U']),
      root = g.finish(g.volume(undefined, [forbidden]));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: false, reason: 'dependent-supporting-height' });
  });
  it('rejects a trirectangular factor with the target height role', () => {
    const g = graph();
    const v = g.add(
      { kind: 'volume.trirectangular', vertex: 'A', ends: ['B', 'U', 'Q'] },
      [V()],
      [g.given(L(['A', 'B'])), g.given(L(['A', 'U'])), g.given(L(['A', 'Q'])), ...g.normal()],
    );
    expect(auditSkewMethod(g.snapshot, g.proof(g.finish(v)), question)).toEqual({ ok: false, reason: 'dependent-supporting-height' });
  });
  it.each(['-2', '-1/2', '1/3', '1/2', '1', '3'])('follows the actual affine volume ancestor for share %s', (share) => {
    const g = graph(),
      forbidden = g.volume(g.given(L(['A', 'Q'])), g.normal(), 'Q', 'A', 'base', ['A', 'B', 'U']);
    const v = g.add(
      { kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'A', b: 'D', point: 'M' },
      [V()],
      [forbidden, g.given({ kind: 'division', point: 'M', a: 'A', b: 'D', t: n(share) })],
    );
    expect(auditSkewMethod(g.snapshot, g.proof(g.finish(v)), question).ok).toBe(false);
  });
  it('requires the six actual native-edge slots for a box-corner volume, not its source label', () => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), [], {}, {})!;
    const target: SkewQuestion = { kind: question.kind, first: ['A', 'B'], second: ['B1', 'C1'] };
    for (const corrupt of [false, true]) {
      const g = graph(snapshot);
      const edges: readonly LineRef[] = [
        ['A', 'B'],
        ['A', 'D'],
        ['A', 'A1'],
      ];
      const inputs = [
        [0, 1],
        [0, 2],
        [1, 2],
      ].map(([a, b]) => g.given({ kind: 'orthogonal-directions', first: edges[a], second: edges[b] }));
      inputs.push(...edges.map((edge, i) => g.given(L(corrupt && i === 2 ? ['B', 'B1'] : edge))));
      const volume = g.add({ kind: 'volume.box-corners', tetra: ['A', 'B', 'B1', 'C1'] }, [V(['A', 'B', 'B1', 'C1'])], inputs);
      const root = g.add(
        { kind: 'distance.lines-volume', first: target.first, second: target.second },
        [pair(target.first, target.second)],
        [volume, g.given(L(target.first)), g.given(L(target.second))],
      );
      expect(auditSkewMethod(snapshot, g.proof(root), target).ok).toBe(!corrupt);
    }
  });
  it('fails closed for an unknown volume producer even with independent-looking source metadata', () => {
    const g = graph(),
      v = g.add({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [V()], [g.given(L(['A', 'B']))]);
    expect(auditSkewMethod(g.snapshot, g.proof(g.finish(v)), question)).toEqual({ ok: false, reason: 'missing-volume-construction' });
  });
  it.each(['synthetic', 'volume'] as const)('audits the consumed point-plane volume under %s', (method) => {
    const g = graph(),
      root = g.planeFinish(g.planeDistance(g.volume(undefined, [], 'B', 'A', 'lateral', ['A', 'U', 'C'])));
    expect(auditSkewMethod(g.snapshot, g.proof(root, method), question)).toEqual({ ok: true });
  });
  it('rejects a geometry-only point-plane argument under public volume', () => {
    const g = graph(),
      root = g.planeFinish(g.given(D()));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: true });
    expect(auditSkewMethod(g.snapshot, g.proof(root, 'volume'), question).ok).toBe(false);
  });
  it('rejects volume outside the actual consumed point-plane distance subtree', () => {
    const g = graph(),
      height = g.planeDistance(g.volume(undefined, [], 'B', 'A', 'lateral', ['A', 'U', 'C'])),
      unrelated = g.volume(g.given(L(['X', 'Y'])));
    const root = g.planeFinish(height, [unrelated]);
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: false, reason: 'missing-volume-root' });
  });
  it.each(['distance', 'equal-distance', 'affine'])('rejects a %s target-plane equivalent used to obtain the volume', (mode) => {
    const g = graph();
    const roles = [
      g.given({ kind: 'line-in-plane', line: question.first, plane: 'base' }),
      g.given({ kind: 'line-in-plane', line: ['A', 'U'], plane: 'base' }),
      g.given({ kind: 'parallel-directions', first: ['A', 'U'], second: question.second }),
    ];
    let metric: EvidenceRef;
    if (mode === 'distance') metric = g.given(D('C', 'alias'));
    else if (mode === 'equal-distance')
      metric = g.add(
        { kind: 'metric.pythagoras', at: 'B', a: 'X', b: 'Y' },
        [L(['X', 'Y'])],
        [
          g.given({ kind: 'equal-plane-distances', first: 'Y', second: 'C', plane: 'base' }),
          g.given(member('X', 'base')),
          g.given({ kind: 'line-perp-plane', line: ['X', 'Y'], plane: 'base' }),
        ],
      );
    else
      metric = g.add(
        { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'M' },
        [L(['A', 'M'], '1')],
        [
          g.given({ kind: 'division', point: 'M', a: 'A', b: 'C', t: n('1/2') }),
          g.given(member('A', 'base')),
          g.given({ kind: 'line-perp-plane', line: ['A', 'M'], plane: 'base' }),
        ],
      );
    const root = g.finish(g.volume(metric, roles));
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: false, reason: 'dependent-measurement' });
  });
  it('fails closed on another pair wrapper that consumes a volume-derived argument', () => {
    const g = graph(),
      root = g.add({ kind: 'distance.lines-parallel', first: question.first, second: question.second, point: 'C' }, [pair()], [g.volume()]);
    expect(auditSkewMethod(g.snapshot, g.proof(root), question)).toEqual({ ok: false, reason: 'unsupported-wrapper' });
  });
});
