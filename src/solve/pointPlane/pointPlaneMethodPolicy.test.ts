import { angleMethodPolicy } from '../angles/methodPolicy';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { describe, expect, it } from 'vitest';
import { applicationId, factKey, freezeSnapshot, immutable } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type {
  Application,
  Claim,
  EvidenceRef,
  ProofContext,
  ProofSnapshot,
  ReplayedProof,
  RuleBinding,
  RuleRegistry,
  RuleSpec,
  Tetra,
  Triple,
} from '../claim/types';
import { parseExact } from '../../math/parse';
import { RAD_ZERO } from '../../math/rad';
import { v3, v3int } from '../../math/vec3';
import { auditPointPlaneMethod, pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { distanceFromVolume, volumeAffineScale, volumeBaseHeight } from '../rules/tetraVolume';
import { volumeBoxCorners } from '../rules/boxCornersVolume';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { incidenceDefinition, orthogonal, sameLine } from '../rules/pilotIncidence';
import { metricPythagoras } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { areaHeron } from '../rules/triangleArea';

const n = parseExact;
const context: ProofContext = { chapter: 'perpendicularity', method: 'volume', allowBeyondSyllabus: false };
const I = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const L = (a: string, b: string, value = '4'): Claim => ({ kind: 'length-sq', segment: [a, b], value: n(value) });
const D = (point = 'D', plane = 'base', value = '4'): Claim => ({ kind: 'distance-sq', point, plane, value: n(value) });
const S = (triangle: Triple, value = '9'): Claim => ({ kind: 'triangle-area-sq', triangle, value: n(value) });
const V = (tetra: Tetra = ['A', 'B', 'C', 'D'], value = '4'): Claim => ({ kind: 'tetra-volume-sq', tetra, value: n(value) });
function fixture(nativeTetra = false) {
  const positions = nativeTetra
    ? { A: v3int(0, 0, 0), B: v3int(2, 0, 0), C: v3(n('1'), n('sqrt(3)'), RAD_ZERO), D: v3(n('1'), n('sqrt(3)/3'), n('2*sqrt(6)/3')) }
    : { A: v3int(0, 0, 0), B: v3int(2, 0, 0), C: v3int(0, 3, 0), D: v3int(0, 0, 2) };
  return freezeSnapshot({
    points: {
      ...Object.fromEntries(
        Object.entries(positions).map(([id, position]) => [
          id,
          { origin: 'given' as const, definition: { kind: 'fixed' as const, position } },
        ]),
      ),
      M: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'D' } },
      K: { origin: 'given', definition: { kind: 'fixed', position: v3(n('2/3'), n('4*sqrt(3)/9'), n('2*sqrt(6)/9')) } },
      E: { origin: 'given', definition: { kind: 'midpoint', a: 'B', b: 'C' } },
      Q: { origin: 'given', definition: { kind: 'fixed', position: v3int(2, 3, 2) } },
      H: { origin: 'given', definition: { kind: 'fixed', position: v3int(2, 3, 0) } },
    },
    planes: {
      base: { triple: ['A', 'B', 'C'] },
      lateral: { triple: ['A', 'C', 'D'] },
      alias: { triple: ['A', 'B', 'E'] },
      reordered: { triple: ['C', 'A', 'B'] },
    },
    sources: {},
    reservedNames: [],
    ...(nativeTetra
      ? { figure: { kind: 'regular-tetrahedron' as const, vertices: ['A', 'B', 'C', 'D'] as Tetra, edge: n('2'), mode: 'edge' as const } }
      : {}),
  });
}
/** Adversarial provenance fixtures exercise the audit independently of the mathematical rule checker. */
function graph(snapshot: ProofSnapshot) {
  const applications: Application[] = [];
  const add = (binding: RuleBinding, outputs: readonly Claim[], premises: readonly EvidenceRef[] = []): EvidenceRef => {
    const payload = { snapshot: snapshot.id, rule: binding.kind, revision: 1 as const, binding, outputs, premises, introduces: [] };
    const app = immutable({ ...payload, id: applicationId(payload) });
    applications.push(app);
    return { app: app.id, output: 0, fact: factKey(outputs[0]) };
  };
  const given = (claim: Claim) => add({ kind: 'source.admit', source: `fixture:${applications.length}` }, [claim]);
  const proof = (root: EvidenceRef, method: ProofContext['method'] = 'volume'): ReplayedProof =>
    immutable({ snapshot: snapshot.id, root, applications, points: {}, cost: 0, context: { ...context, method } });
  const volume = (
    plane = 'lateral',
    apex = 'B',
    base: Triple = ['A', 'C', 'D'],
    height?: EvidenceRef,
    extra: readonly EvidenceRef[] = [],
  ) =>
    add(
      { kind: 'volume.base-height', tetra: ['A', 'B', 'C', 'D'], apex, base, basePlane: plane, foot: 'A' },
      [V()],
      [
        given(S(base)),
        ...base.map((point) => given(I(point, plane))),
        given(I('A', plane)),
        given({ kind: 'line-perp-plane', line: ['A', apex], plane }),
        height ?? given(L('A', apex)),
        ...extra,
      ],
    );
  const finish = (volume: EvidenceRef, point = 'D', value = '4') =>
    add(
      { kind: 'distance.from-volume', point, plane: 'base', base: ['A', 'B', 'C'] },
      [D(point, 'base', value)],
      [volume, given(S(['A', 'B', 'C'])), ...['A', 'B', 'C'].map((point) => given(I(point, 'base')))],
    );
  return { applications, add, given, proof, volume, finish };
}

describe('point-plane independent volume policy', () => {
  it.each(['synthetic', 'volume'] as const)('audits a direct volume argument independently under public %s', (method) => {
    for (const independent of [true, false]) {
      const s = fixture(),
        g = graph(s);
      const root = g.finish(independent ? g.volume() : g.volume('base', 'D', ['A', 'B', 'C']));
      const proof = g.proof(root, method),
        goal = { point: 'D', plane: 'base' };
      const expected = independent ? { ok: true } : { ok: false, reason: 'dependent-supporting-height' };
      expect(auditPointPlaneMethod(s, proof, goal)).toEqual(expected);
      expect(auditPointPlaneMethod(s, proof, goal, 'volume')).toEqual(expected);
      expect(pointPlaneMethodPolicy(s, goal, 'volume').accept(s, proof)).toBe(independent);
      expect(proof.context).toEqual({ ...context, method });
    }
  });
  it('requires a volume root for a volume plan without changing the public synthetic context', () => {
    const s = fixture(),
      g = graph(s),
      goal = { point: 'D', plane: 'base' };
    const root = g.add(
      { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' },
      [D()],
      [g.given(L('A', 'D')), g.given(I('A', 'base')), g.given({ kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' })],
    );
    const proof = g.proof(root, 'synthetic');
    const geometry = pointPlaneMethodPolicy(s, goal, 'geometry'),
      volume = pointPlaneMethodPolicy(s, goal, 'volume');
    expect(geometry.accept(s, proof)).toBe(true);
    expect(volume.accept(s, proof)).toBe(false);
    expect(geometry.id).not.toBe(volume.id);
    expect(auditPointPlaneMethod(s, proof, goal, 'volume')).toEqual({ ok: false, reason: 'missing-volume-root' });
    expect(proof.context.method).toBe('synthetic');
  });
  it.each(['affine', 'equal'] as const)('fails closed on a synthetic %s wrapper around a volume-derived distance', (wrapper) => {
    for (const independent of [true, false]) {
      const s = fixture(),
        g = graph(s);
      const fromVolume = g.finish(independent ? g.volume() : g.volume('base', 'D', ['A', 'B', 'C']));
      const point = wrapper === 'affine' ? 'M' : 'Q';
      const root =
        wrapper === 'affine'
          ? g.add(
              { kind: 'distance.share-scale', point, a: 'A', b: 'D', plane: 'base' },
              [D(point, 'base', '1')],
              [g.given({ kind: 'division', point, a: 'A', b: 'D', t: n('1/2') }), g.given(I('A', 'base')), fromVolume],
            )
          : g.add(
              { kind: 'distance.equal-transfer', point, other: 'D', plane: 'base' },
              [D(point)],
              [g.given({ kind: 'equal-plane-distances', first: point, second: 'D', plane: 'base' }), fromVolume],
            );
      const proof = g.proof(root, 'synthetic'),
        goal = { point, plane: 'base' };
      expect(auditPointPlaneMethod(s, proof, goal)).toEqual({ ok: false, reason: 'missing-volume-root' });
      expect(auditPointPlaneMethod(s, proof, goal, 'geometry')).toEqual({ ok: false, reason: 'missing-volume-root' });
    }
  });
  it('audits synthetic target-distance ancestry through equal-segment renaming', () => {
    const s = fixture(),
      g = graph(s);
    const target = g.add(
      { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' },
      [D()],
      [g.given(I('A', 'base')), g.given({ kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' })],
    );
    const renamed = g.add({ kind: 'metric.equal-segment', first: ['A', 'D'], second: ['A', 'B'] }, [L('A', 'B')], [target]);
    const root = g.finish(g.volume('lateral', 'B', ['A', 'C', 'D'], renamed));
    expect(auditPointPlaneMethod(s, g.proof(root, 'synthetic'), { point: 'D', plane: 'base' }, 'volume')).toEqual({
      ok: false,
      reason: 'dependent-measurement',
    });
  });
  it('accepts an unrelated supporting height numerically equal to the final answer', () => {
    const s = fixture(),
      g = graph(s),
      root = g.finish(g.volume());
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({ ok: true });
    const policy = pointPlaneMethodPolicy(s, { point: 'D', plane: 'base' });
    expect(policy.accept(s, g.proof(root))).toBe(true);
    expect(Object.isFrozen(policy)).toBe(true);
  });
  it('rejects a target supporting height even with no explicit distance ancestor', () => {
    const s = fixture(),
      g = graph(s),
      root = g.finish(g.volume('base', 'D', ['A', 'B', 'C']));
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({
      ok: false,
      reason: 'dependent-supporting-height',
    });
  });
  it('rejects target distance to height to volume and equal-length renaming', () => {
    for (const explicitDistance of [true, false]) {
      const s = fixture(),
        g = graph(s);
      const geometry = [g.given(I('A', 'base')), g.given({ kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' })];
      const target = explicitDistance
        ? g.add({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [D()], geometry)
        : g.add({ kind: 'metric.pythagoras', at: 'C', a: 'D', b: 'A' }, [L('D', 'A')], geometry);
      const renamed = g.add(
        { kind: 'metric.equal-segment', first: ['D', 'A'], second: ['B', 'A'] },
        [L('B', 'A')],
        [target, g.given({ kind: 'equal-directed-segments', first: ['D', 'A'], second: ['B', 'A'] })],
      );
      const root = g.finish(g.volume('lateral', 'B', ['A', 'C', 'D'], renamed));
      expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({
        ok: false,
        reason: 'dependent-measurement',
      });
    }
  });
  it('follows affine volume ancestry and same-carrier target divisions for signed shares', () => {
    for (const share of ['-2', '-1/2', '1/3', '1/2', '1', '3']) {
      const initial = fixture(),
        s = freezeSnapshot({
          ...initial,
          points: { ...initial.points, M: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'D', t: n(share) } } },
        });
      const g = graph(s),
        volume = g.volume('base', 'D', ['A', 'B', 'C']);
      const ratio = g.add(
        { kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'A', b: 'D', point: 'M' },
        [V(['A', 'B', 'C', 'M'])],
        [g.given({ kind: 'division', point: 'M', a: 'A', b: 'D', t: n(share) }), g.given(I('A', 'base')), volume],
      );
      const root = g.finish(ratio, 'M');
      expect(auditPointPlaneMethod(s, g.proof(root), { point: 'M', plane: 'base' }).ok).toBe(false);
    }
  });
  it('follows an inverse volume ratio back to a forbidden supporting-height construction', () => {
    const s = fixture(),
      g = graph(s);
    const half = g.add(
      { kind: 'volume.base-height', tetra: ['A', 'B', 'C', 'M'], apex: 'M', base: ['A', 'B', 'C'], basePlane: 'base', foot: 'A' },
      [V(['A', 'B', 'C', 'M'], '1')],
      [
        g.given(S(['A', 'B', 'C'])),
        g.given(I('A', 'base')),
        g.given({ kind: 'line-perp-plane', line: ['A', 'M'], plane: 'base' }),
        g.given(L('A', 'M', '1')),
      ],
    );
    const inverse = g.add(
      { kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'A', b: 'D', point: 'M' },
      [V()],
      [half, g.given({ kind: 'division', point: 'M', a: 'A', b: 'D', t: n('1/2') }), g.given(I('A', 'base'))],
    );
    const root = g.finish(inverse);
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({
      ok: false,
      reason: 'dependent-supporting-height',
    });
  });
  it('rejects scaled target-distance ancestry hidden before an independent-looking volume', () => {
    const s = fixture(),
      g = graph(s),
      target = g.given(D('M', 'base', '1'));
    const scaled = g.add(
      { kind: 'distance.affine-scale', point: 'M', a: 'A', b: 'D', plane: 'base', inverse: true },
      [D()],
      [g.given(I('A', 'base')), g.given({ kind: 'division', point: 'M', a: 'A', b: 'D', t: n('1/2') }), target],
    );
    const renamed = g.add({ kind: 'metric.equal-segment', first: ['A', 'D'], second: ['A', 'B'] }, [L('A', 'B')], [scaled]);
    const root = g.finish(g.volume('lateral', 'B', ['A', 'C', 'D'], renamed));
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({ ok: false, reason: 'dependent-measurement' });
  });
  it('recognizes affine segments along the target normal without an explicit distance or shortened-normal claim', () => {
    for (const segment of [
      ['A', 'M'],
      ['D', 'M'],
    ] as const) {
      const s = fixture(),
        g = graph(s);
      const shortened = g.add(
        { kind: 'metric.pythagoras', at: 'C', a: segment[0], b: segment[1] },
        [L(segment[0], segment[1], '1')],
        [
          g.given({ kind: 'division', point: 'M', a: 'A', b: 'D', t: n('1/2') }),
          g.given({ kind: 'line-perp-plane', line: ['D', 'A'], plane: 'base' }),
          g.given(I('A', 'base')),
        ],
      );
      const renamed = g.add({ kind: 'metric.equal-segment', first: segment, second: ['B', 'A'] }, [L('A', 'B')], [shortened]);
      const root = g.finish(g.volume('lateral', 'B', ['A', 'C', 'D'], renamed));
      expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({
        ok: false,
        reason: 'dependent-measurement',
      });
    }
  });
  it('normalizes reordered and alternate same-plane triples by established incidence', () => {
    for (const plane of ['reordered', 'alias']) {
      const s = fixture(),
        g = graph(s);
      const extra = plane === 'alias' ? [g.given({ kind: 'division', point: 'E', a: 'B', b: 'C', t: n('1/2') })] : [];
      const root = g.finish(g.volume(plane, 'D', ['A', 'B', 'C'], undefined, extra));
      expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({
        ok: false,
        reason: 'dependent-supporting-height',
      });
    }
  });
  it('tracks target roles through equal-distance transport instead of comparing scalar values', () => {
    const s = fixture(),
      g = graph(s);
    const measured = g.add(
      { kind: 'metric.pythagoras', at: 'A', a: 'Q', b: 'H' },
      [L('Q', 'H')],
      [
        g.given({ kind: 'equal-plane-distances', first: 'Q', second: 'D', plane: 'base' }),
        g.given(I('H', 'base')),
        g.given({ kind: 'line-perp-plane', line: ['Q', 'H'], plane: 'base' }),
      ],
    );
    const renamed = g.add({ kind: 'metric.equal-segment', first: ['Q', 'H'], second: ['A', 'B'] }, [L('A', 'B')], [measured]);
    const root = g.finish(g.volume('lateral', 'B', ['A', 'C', 'D'], renamed));
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({ ok: false, reason: 'dependent-measurement' });
  });
  it('rejects trirectangular laundering of a target supporting edge', () => {
    const s = fixture(),
      g = graph(s),
      volume = g.add(
        { kind: 'volume.trirectangular', vertex: 'A', ends: ['B', 'C', 'D'] },
        [V()],
        ['B', 'C', 'D'].map((end) => g.given(L('A', end))),
      );
    const root = g.finish(volume);
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({
      ok: false,
      reason: 'dependent-supporting-height',
    });
  });
  it('refuses native tetrahedron height but allows a half-edge with an independent lateral supporting height', () => {
    const s = fixture(true);
    const make = (point: 'D' | 'M') => {
      const g = graph(s),
        base: Triple = ['A', 'C', 'D'];
      const volume = g.add(
        { kind: 'volume.base-height', tetra: ['A', 'B', 'C', 'D'], apex: 'B', base, basePlane: 'lateral', foot: 'K' },
        [V(['A', 'B', 'C', 'D'], '8/9')],
        [
          g.given(S(base, '3')),
          ...base.map((p) => g.given(I(p, 'lateral'))),
          g.given(I('K', 'lateral')),
          g.given({ kind: 'line-perp-plane', line: ['B', 'K'], plane: 'lateral' }),
          g.given(L('B', 'K', '8/3')),
        ],
      );
      const chosen =
        point === 'D'
          ? volume
          : g.add(
              { kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'A', b: 'D', point: 'M' },
              [V(['A', 'B', 'C', 'M'], '2/9')],
              [g.given({ kind: 'division', point: 'M', a: 'A', b: 'D', t: n('1/2') }), g.given(I('A', 'base')), volume],
            );
      const root = g.add(
        { kind: 'distance.from-volume', point, plane: 'base', base: ['A', 'B', 'C'] },
        [D(point, 'base', point === 'D' ? '8/3' : '2/3')],
        [chosen, g.given(S(['A', 'B', 'C'], '3')), ...['A', 'B', 'C'].map((p) => g.given(I(p, 'base')))],
      );
      for (const app of g.applications) for (const claim of app.outputs) expect(holds(s, claim)).toBe(true);
      return g.proof(root);
    };
    expect(auditPointPlaneMethod(s, make('D'), { point: 'D', plane: 'base' })).toEqual({ ok: false, reason: 'native-tetrahedron-height' });
    const half = make('M');
    expect(auditPointPlaneMethod(s, half, { point: 'M', plane: 'base' })).toEqual({ ok: true });
    expect(auditPointPlaneMethod(s, { ...half, applications: [...half.applications].reverse() }, { point: 'M', plane: 'base' })).toEqual({
      ok: true,
    });
  });
  it('ignores neither disconnected volumes nor a synthetic root, but keeps the synthetic method eligible', () => {
    const s = fixture(),
      g = graph(s),
      root = g.add(
        { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' },
        [D()],
        [g.given(L('A', 'D')), g.given(I('A', 'base')), g.given({ kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' })],
      );
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({ ok: false, reason: 'missing-volume-root' });
    expect(auditPointPlaneMethod(s, g.proof(root, 'synthetic'), { point: 'D', plane: 'base' })).toEqual({ ok: true });
    g.volume();
    expect(auditPointPlaneMethod(s, g.proof(root), { point: 'D', plane: 'base' })).toEqual({ ok: false, reason: 'invalid-proof' });
  });
  it('retains the incidence zero exception and rejects stale snapshots and substituted roots', () => {
    const s = fixture(),
      g = graph(s),
      root = g.add(
        { kind: 'distance.zero', point: 'A', plane: 'base' },
        [{ kind: 'distance-sq', point: 'A', plane: 'base', value: RAD_ZERO }],
        [g.given(I('A', 'base'))],
      );
    const policy = pointPlaneMethodPolicy(s, { point: 'A', plane: 'base' });
    expect(policy.accept(s, g.proof(root))).toBe(true);
    expect(pointPlaneMethodPolicy(s, { point: 'A', plane: 'base' }, 'volume').accept(s, g.proof(root, 'synthetic'))).toBe(true);
    expect(policy.accept(freezeSnapshot({ ...s, reservedNames: ['changed'] }), g.proof(root))).toBe(false);
    expect(policy.accept(s, { ...g.proof(root), root: { ...root, fact: 'substituted' } })).toBe(false);
  });
  it('independently replays an exact half-volume proof through the same public goal policy', () => {
    const initial = fixture();
    const sources: Claim[] = [
      S(['A', 'C', 'D']),
      I('A', 'lateral'),
      I('C', 'lateral'),
      I('D', 'lateral'),
      { kind: 'line-perp-plane', line: ['A', 'B'], plane: 'lateral' },
      L('A', 'B'),
      S(['A', 'B', 'C']),
      I('A', 'base'),
      I('B', 'base'),
      I('C', 'base'),
      { kind: 'division', point: 'M', a: 'A', b: 'D', t: n('1/2') },
    ];
    const s = freezeSnapshot({
      ...initial,
      sources: Object.fromEntries(
        sources.map((claim, i) => [String(i), { claim, origin: { kind: 'template' as const, clause: 'test-fixture' } }]),
      ),
    });
    const g = graph(s);
    const refs = sources.map((claim, i) => g.add({ kind: 'source.admit', source: String(i) }, [claim]));
    const basePremises = [refs[0], refs[1], refs[2], refs[3], refs[1], refs[4], refs[5]];
    const volume = g.add(
      { kind: 'volume.base-height', tetra: ['A', 'B', 'C', 'D'], apex: 'B', base: ['A', 'C', 'D'], basePlane: 'lateral', foot: 'A' },
      [V()],
      basePremises,
    );
    const half = g.add(
      { kind: 'volume.affine-scale', fixed: ['A', 'B', 'C'], a: 'A', b: 'D', point: 'M' },
      [V(['A', 'B', 'C', 'M'], '1')],
      [refs[10], refs[7], refs[7], refs[8], refs[9], volume],
    );
    const root = g.add(
      { kind: 'distance.from-volume', point: 'M', plane: 'base', base: ['A', 'B', 'C'] },
      [D('M', 'base', '1')],
      [half, refs[6], refs[7], refs[8], refs[9]],
    );
    // Deliberately local authority: these authored fixed data are not a production admission path.
    const rules: RuleRegistry = [
      {
        id: 'source.admit',
        revision: 1,
        cost: 0,
        print: 'inline',
        family: 'definition',
        chapter: 'foundations',
        *propose() {},
        check(snapshot, binding, premises) {
          const claim = binding.kind === 'source.admit' ? snapshot.sources[binding.source]?.claim : undefined;
          return claim && premises.length === 0 && holds(snapshot, claim) ? { outputs: [claim], introduces: [] } : null;
        },
      },
      volumeBaseHeight,
      volumeAffineScale,
      distanceFromVolume,
    ];
    for (const method of ['synthetic', 'volume'] as const) {
      const publicContext = { ...context, method };
      const result = replay(
        s,
        { root, applications: g.applications.map((app) => app.id) },
        Object.fromEntries(g.applications.map((app) => [app.id, app])),
        rules,
        undefined,
        { validate: (snapshot) => snapshot.id === s.id },
        { context: publicContext, goalPolicy: pointPlaneMethodPolicy(s, { point: 'M', plane: 'base' }, 'volume') },
      );
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (result.ok) expect(result.proof.context).toEqual(publicContext);
    }
  });
});

describe('box corner volume evidence policy', () => {
  it('independently replays the real box-volume distance spine under both public methods', () => {
    const base: Triple = ['A', 'C', 'B1'];
    const s = createFigureSnapshot(templateScene('box', { a: '2', b: '3', c: '4' }), [], { base: { triple: base } }, {})!;
    const applications: Application[] = [];
    const put = (rule: RuleSpec, binding: RuleBinding, premises: readonly EvidenceRef[] = []): Application => {
      const claims = premises.map((evidence) => applications.find((app) => app.id === evidence.app)!.outputs[evidence.output]);
      const checked = rule.check(s, binding, claims);
      expect(checked, binding.kind).not.toBeNull();
      const app = application(s, binding, premises, checked!.outputs, checked!.introduces);
      applications.push(app);
      return app;
    };
    const definition = put(definitionBox, { kind: 'definition.box', source: 'figure' });
    const perpendicular = (first: readonly [string, string], second: readonly [string, string]) => {
      const key = factKey(orthogonal(first, second));
      const output = definition.outputs.findIndex((claim) => factKey(claim) === key);
      expect(output).toBeGreaterThanOrEqual(0);
      return ref(definition, output);
    };
    const metrics = new Map<string, EvidenceRef>();
    const edge = (a: string, b: string) => {
      const key = [a, b].sort().join('|');
      if (!metrics.has(key)) {
        const source = Object.entries(s.sources).find(
          ([, record]) => record.claim.kind === 'length-sq' && sameLine(record.claim.segment, [a, b]),
        )![0];
        metrics.set(key, ref(put(sourceAdmit, { kind: 'source.admit', source })));
      }
      return metrics.get(key)!;
    };
    const volume = put(volumeBoxCorners, { kind: 'volume.box-corners', tetra: ['A', 'C', 'B1', 'D1'] }, [
      perpendicular(['A', 'B'], ['A', 'D']),
      perpendicular(['A', 'B'], ['A', 'A1']),
      perpendicular(['A', 'D'], ['A', 'A1']),
      edge('A', 'B'),
      edge('A', 'D'),
      edge('A', 'A1'),
    ]);
    const diagonals = (
      [
        ['A', 'C'],
        ['C', 'B1'],
        ['B1', 'A'],
      ] as const
    ).map(([a, b]) =>
      ref(
        put(metricPythagoras, { kind: 'metric.pythagoras', at: 'B', a, b }, [
          perpendicular(['B', a], ['B', b]),
          edge('B', a),
          edge('B', b),
        ]),
      ),
    );
    const area = put(areaHeron, { kind: 'area.heron', triangle: base }, diagonals);
    const members = base.map((point) =>
      ref(put(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'base' } })),
    );
    put(distanceFromVolume, { kind: 'distance.from-volume', point: 'D1', plane: 'base', base }, [ref(volume), ref(area), ...members]);
    const graph = candidate(applications);
    const rules = [sourceAdmit, definitionBox, volumeBoxCorners, metricPythagoras, areaHeron, incidenceDefinition, distanceFromVolume];
    for (const method of ['synthetic', 'volume'] as const) {
      const publicContext = { ...context, method };
      const checked = replay(s, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, {
        context: publicContext,
        goalPolicy: pointPlaneMethodPolicy(s, { point: 'D1', plane: 'base' }, 'volume'),
      });
      expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
      if (checked.ok) {
        expect(checked.proof.context).toEqual(publicContext);
        expect(checked.proof.applications.flatMap((app) => app.outputs).every((claim) => holds(s, claim))).toBe(true);
      }
      const missing = { ...graph.store };
      delete missing[edge('A', 'D').app];
      expect(
        replay(s, graph.candidate, missing, rules, undefined, FIGURE_AUTHORITY, {
          context: publicContext,
          goalPolicy: pointPlaneMethodPolicy(s, { point: 'D1', plane: 'base' }, 'volume'),
        }).ok,
      ).toBe(false);
    }
  });
  function boxFixture() {
    const positions = {
      A: v3int(0, 0, 0),
      X: v3(n('sqrt(6)'), RAD_ZERO, RAD_ZERO),
      B: v3(n('sqrt(6)'), n('2'), RAD_ZERO),
      Y: v3int(0, 2, 0),
      Z: v3int(0, 0, 2),
      C: v3(n('sqrt(6)'), RAD_ZERO, n('2')),
      W: v3(n('sqrt(6)'), n('2'), n('2')),
      D: v3int(0, 2, 2),
    };
    return freezeSnapshot({
      points: Object.fromEntries(
        Object.entries(positions).map(([id, position]) => [
          id,
          { origin: 'given' as const, definition: { kind: 'fixed' as const, position } },
        ]),
      ),
      planes: { base: { triple: ['A', 'B', 'C'] } },
      sources: {},
      reservedNames: [],
      figure: {
        kind: 'box',
        bottom: ['A', 'X', 'B', 'Y'],
        top: ['Z', 'C', 'W', 'D'],
        edges: [n('sqrt(6)'), n('2'), n('2')],
        mode: 'edges',
      },
    });
  }
  const edges = [
    ['A', 'X'],
    ['A', 'Y'],
    ['A', 'Z'],
  ] as const;
  function boxProof(method: ProofContext['method'], mode = 'independent', slot = 0) {
    const s = boxFixture(),
      g = graph(s);
    const orthogonal = [
      [0, 1],
      [0, 2],
      [1, 2],
    ].map(([a, b]) => g.given({ kind: 'orthogonal-directions', first: edges[a], second: edges[b] }));
    const metrics = edges.map((edge, i) => {
      const metric = L(edge[0], edge[1], i === 0 ? '6' : '4');
      if (i !== slot || mode === 'independent' || mode === 'reordered' || mode === 'missing') return g.given(metric);
      const ancestor = mode === 'dependent' ? D('D', 'base', '6') : D('X', 'base', '6');
      return g.add({ kind: 'metric.equal-segment', first: ['A', 'D'], second: edge }, [metric], [g.given(ancestor)]);
    });
    if (mode === 'reordered') [metrics[0], metrics[1]] = [metrics[1], metrics[0]];
    const premises = [...orthogonal, ...metrics];
    // Remove the omitted source too: the negative concerns its role, not a dead archive entry.
    if (mode === 'missing') {
      const omitted = premises.pop()!;
      g.applications.splice(
        g.applications.findIndex((app) => app.id === omitted.app),
        1,
      );
    }
    const volume = g.add({ kind: 'volume.box-corners', tetra: ['A', 'B', 'C', 'D'] }, [V(undefined, '32/3')], premises);
    const root = g.add(
      { kind: 'distance.from-volume', point: 'D', plane: 'base', base: ['A', 'B', 'C'] },
      [D('D', 'base', '6')],
      [volume, g.given(S(['A', 'B', 'C'], '16')), ...['A', 'B', 'C'].map((point) => g.given(I(point, 'base')))],
    );
    return { s, g, proof: g.proof(root, method), root };
  }
  it.each(['synthetic', 'volume'] as const)('accepts native box factors equal in value to the answer under %s', (method) => {
    const { s, proof } = boxProof(method);
    expect(proof.applications.flatMap((app) => app.outputs).every((claim) => holds(s, claim))).toBe(true);
    expect(auditPointPlaneMethod(s, proof, { point: 'D', plane: 'base' }, 'volume')).toEqual({ ok: true });
  });
  it('rejects target-distance ancestry at each actual factor but permits unrelated equal-valued measurements', () => {
    for (const method of ['synthetic', 'volume'] as const)
      for (let slot = 0; slot < 3; slot++) {
        for (const mode of ['dependent', 'unrelated']) {
          const { s, proof } = boxProof(method, mode, slot);
          expect(auditPointPlaneMethod(s, proof, { point: 'D', plane: 'base' })).toEqual(
            mode === 'dependent' ? { ok: false, reason: 'dependent-measurement' } : { ok: true },
          );
        }
      }
  });
  it('fails closed on missing or reordered box factor roles', () => {
    for (const mode of ['missing', 'reordered']) {
      const { s, proof } = boxProof('volume', mode);
      expect(auditPointPlaneMethod(s, proof, { point: 'D', plane: 'base' })).toEqual({ ok: false, reason: 'missing-volume-construction' });
    }
  });
  it('uses the same box audit for the actual height consumed by an angle', () => {
    for (const mode of ['independent', 'dependent']) {
      const { s, g, root: distance } = boxProof('synthetic', mode);
      const question = {
        kind: 'angle-line-plane' as const,
        target: { kind: 'line-plane' as const, line: ['A', 'D'] as const, plane: 'base' },
      };
      const root = g.add(
        { kind: 'angle.line-plane-distance', line: ['A', 'D'], plane: 'base', at: 'A', far: 'D' },
        [{ kind: 'angle', target: question.target, value: { cosSquared: n('3/4'), cosSign: 1 } }],
        [g.given(I('A', 'base')), distance, g.given(L('A', 'D', '8'))],
      );
      expect(angleMethodPolicy(s, question, 'geometry').accept(s, g.proof(root, 'synthetic'))).toBe(mode === 'independent');
    }
  });
});

describe('angle volume evidence policy', () => {
  const question = { kind: 'angle-line-plane' as const, target: { kind: 'line-plane' as const, line: ['A', 'D'] as const, plane: 'base' } };
  const angleClaim: Claim = { kind: 'angle', target: question.target, value: { cosSquared: RAD_ZERO, cosSign: 0 } };
  function finishAngle(g: ReturnType<typeof graph>, distance: EvidenceRef, extra: readonly EvidenceRef[] = []) {
    return g.add(
      { kind: 'angle.line-plane-distance', line: ['A', 'D'], plane: 'base', at: 'A', far: 'D' },
      [angleClaim],
      [g.given(I('A', 'base')), distance, g.given(L('A', 'D')), ...extra],
    );
  }
  it.each(['synthetic', 'volume'] as const)('audits the consumed independent height under public %s', (method) => {
    for (const independent of [true, false]) {
      const s = fixture(),
        g = graph(s);
      const distance = g.finish(independent ? g.volume() : g.volume('base', 'D', ['A', 'B', 'C']));
      const proof = g.proof(finishAngle(g, distance), method);
      expect(angleMethodPolicy(s, question, 'volume').accept(s, proof)).toBe(independent);
      expect(angleMethodPolicy(s, question, 'geometry').accept(s, proof)).toBe(independent);
    }
  });
  it('rejects disconnected volume, a dead volume dependency and a different equal-valued height', () => {
    for (const mode of ['disconnected', 'dead', 'wrong-height'] as const) {
      const s = fixture(),
        g = graph(s),
        independent = g.volume();
      const distance = mode === 'wrong-height' ? g.finish(independent, 'Q') : g.given(D());
      const proof = g.proof(finishAngle(g, distance, mode === 'dead' ? [independent] : []));
      expect(angleMethodPolicy(s, question, 'volume').accept(s, proof)).toBe(false);
      expect(angleMethodPolicy(s, question, 'geometry').accept(s, { ...proof, context: { ...proof.context, method: 'synthetic' } })).toBe(
        false,
      );
    }
  });
  it('fails closed on a distance transfer or an angle wrapper around volume ancestry', () => {
    for (const wrapper of ['distance', 'angle'] as const) {
      const s = fixture(),
        g = graph(s),
        distance = g.finish(g.volume());
      const wrapped =
        wrapper === 'distance'
          ? g.add({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [D()], [distance])
          : distance;
      let root = finishAngle(g, wrapped);
      if (wrapper === 'angle')
        root = g.add({ kind: 'angle.line-plane-normal', line: ['A', 'D'], plane: 'base', normal: ['A', 'D'] }, [angleClaim], [root]);
      expect(angleMethodPolicy(s, question, 'geometry').accept(s, g.proof(root, 'synthetic'))).toBe(false);
    }
  });
  it('retains ordinary synthetic arguments and rejects forged output references', () => {
    const s = fixture(),
      g = graph(s),
      distance = g.given(D()),
      root = finishAngle(g, distance),
      proof = g.proof(root, 'synthetic');
    expect(angleMethodPolicy(s, question, 'geometry').accept(s, proof)).toBe(true);
    expect(angleMethodPolicy(s, question, 'volume').accept(s, proof)).toBe(false);
    expect(angleMethodPolicy(s, question, 'geometry').accept(s, { ...proof, root: { ...root, output: 1 } })).toBe(false);
    expect(angleMethodPolicy(s, question, 'geometry').accept(s, { ...proof, root: { ...root, fact: distance.fact } })).toBe(false);
  });
});
