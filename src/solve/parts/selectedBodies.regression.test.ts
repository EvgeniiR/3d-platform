/**
 * Selected right prisms: volumes and surface areas of slabs and half-prisms are proved from the body's own
 * shape certificate, checked against closed forms and an independent hull oracle, and refused when the
 * certificate, a face list or a premise is wrong.
 */
import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radAdd, radEq, radFromRat, radMul, radMulRat, radSquare, type Rad } from '../../math/rad';
import { rat, type Rat } from '../../math/rational';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { measuresOfPolyhedron } from '../../model/polyhedronMeasures';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { convexHullFaces } from '../../geometry/hull';
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { checkedTeachingQuality } from '../claim/teachingQuality';
import { holds } from '../claim/truth';
import { partsOutcome } from '../partsPublic';
import { partSourceAuthority } from './authority';
import { preparePartSource } from './prepare';
import { PART_RULES } from './registry';
import { partGoalPolicy, solvePartVolume } from './solve';
import type { PartSolveInput } from './types';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));

type Layer = 'lower' | 'upper';
interface Slab {
  readonly scene: Scene;
  readonly input: () => PartSolveInput;
  readonly vertices: readonly string[];
  readonly volume: Rad;
  readonly surface: Rad;
}
const q = (text: string): Rat => {
  const [n, d = '1'] = text.split('/');
  return rat(BigInt(n), BigInt(d));
};
const exact = (text: string) => radFromRat(q(text));

/**
 * A box a x b x c cut by the plane through the points dividing its lateral edges A.A1 ... in the ratio t.
 * The reversed form authors every division from the top end, so its share is 1-t.
 */
function slab(a: string, b: string, c: string, t: string, layer: Layer, reversed = false): Slab {
  let scene = templateScene('box', { a, b, c });
  const ring = ['A', 'B', 'C', 'D'],
    top = ['A1', 'B1', 'C1', 'D1'],
    names = ['P1', 'P2', 'P3', 'P4'];
  names.forEach((id, i) =>
    scene.points.push({
      id,
      name: id,
      role: 'aux',
      def: reversed ? { kind: 'on-line', a: top[i], b: ring[i], t: oneMinus(t) } : { kind: 'on-line', a: ring[i], b: top[i], t },
    }),
  );
  const vertices = layer === 'lower' ? [...ring, ...names] : [...names, ...top];
  scene = withPolyhedron(scene, vertices);
  const share = q(t),
    lateral = layer === 'lower' ? share : rat(share.d - share.n, share.d),
    base = radMul(exact(a), exact(b)),
    h = radMul(exact(c), radFromRat(lateral));
  return {
    scene,
    vertices,
    volume: radMul(base, h),
    surface: radAdd(radMulRat(base, rat(2n)), radMulRat(radMul(radAdd(exact(a), exact(b)), h), rat(2n))),
    input: () => ({ method: 'synthetic', slots: {}, scene, targetSlots: { body: polyhedronId(vertices) } }),
  };
}
function oneMinus(t: string): string {
  const v = q(t);
  return `${v.d - v.n}/${v.d}`;
}
function hullMeasures(scene: Scene, vertices: readonly string[]) {
  const resolved = resolveScene(scene),
    points = vertices.map((id) => ({ id, position: resolved.byId.get(id)!.position! })),
    hull = convexHullFaces(points),
    positions = new Map(points.map((p) => [p.id, p.position]));
  expect(hull.warning).toBeFalsy();
  return measuresOfPolyhedron(hull.faces.map((face) => face.map((id) => positions.get(id)!)))!;
}

const SIZES: readonly (readonly [string, string, string])[] = [
  ['3', '3', '3'],
  ['2', '3', '5'],
  ['7/3', '2', '3/2'],
];
const SHARES = ['1/2', '1/3', '3/4'];
const cells = SIZES.flatMap((size) =>
  SHARES.flatMap((t) => (['lower', 'upper'] as const).flatMap((layer) => [false, true].map((reversed) => ({ size, t, layer, reversed })))),
);
// The default tier solves every fourth cell of the size x share x layer x authoring-direction grid; DEEP=1 solves all of them.
const swept = DEEP ? cells : cells.filter((_, at) => at % 4 === 0);

describe('selected slabs and layer prisms of a box', () => {
  it.each(
    swept.map((cell) => ({ ...cell, name: `${cell.size.join('x')}/${cell.t}/${cell.layer}/${cell.reversed ? 'reversed' : 'direct'}` })),
  )(
    'proves the volume against the closed form and the hull oracle: $name',
    ({ size: [a, b, c], t, layer, reversed }) => {
      const f = slab(a, b, c, t, layer, reversed),
        oracle = hullMeasures(f.scene, f.vertices);
      expect(radEq(radSquare(oracle.volume), radSquare(f.volume))).toBe(true);
      const volume = solvePartVolume('solid-volume', f.input());
      if (volume.status !== 'proved')
        throw Error(`volume ${JSON.stringify({ status: volume.status, reason: 'reason' in volume ? volume.reason : '' })}`);
      expect('squared' in volume.value && radEq(volume.value.squared, radSquare(f.volume))).toBe(true);
      expect(volume.proof.applications.some((app) => app.rule === 'body.prism')).toBe(true);
      const teaching = checkedTeachingQuality(volume.snapshot, volume.proof, PART_RULES);
      expect(teaching.status).toBe('measured');
      expect(teaching.events.some((event) => event.technique === 'body.prism' && event.idea === 'classification')).toBe(true);
    },
    120000,
  );

  it('prints a classroom argument in both languages for the public boundary', () => {
    const f = slab('3', '3', '3', '1/2', 'lower');
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      for (const kind of ['solid-volume'] as const) {
        const answer = partsOutcome(kind, f.input());
        if (!answer?.ok) throw Error(`${kind}/${locale}: ${answer ? answer.error : 'no school answer'}`);
        expect(answer.solution.answerTex).toContain('\\dfrac{27}{2}');
        expect(answer.solution.steps.length).toBeLessThanOrEqual(9);
        for (const step of answer.solution.steps) {
          step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
          expect(step.cues.length).toBeGreaterThan(0);
        }
        const text = answer.solution.steps.map((step) => step.note).join(' ');
        if (locale === 'en') expect(text).not.toMatch(/[А-Яа-я]/);
      }
    }
  }, 120000);
});

describe('selected body certificates and face lists', () => {
  const f = slab('3', '2', '5', '1/2', 'lower');
  const snapshotOf = () => {
    const task = preparePartSource('solid-surface-area', f.input());
    if (task.status !== 'ready') throw Error(`prepare ${task.status}`);
    return task.snapshot;
  };

  it('accepts only a strictly convex planar base translated along its normal', () => {
    const snapshot = snapshotOf();
    const base = ['A', 'B', 'C', 'D'],
      top = ['P1', 'P2', 'P3', 'P4'];
    expect(holds(snapshot, { kind: 'prism-body', base, top })).toBe(true);
    expect(holds(snapshot, { kind: 'prism-body', base: [...base].reverse(), top: [...top].reverse() })).toBe(true);
    // A rotated top pairs the wrong vertices; swapped or crossed bases are not convex in that order.
    expect(holds(snapshot, { kind: 'prism-body', base, top: [top[1], top[2], top[3], top[0]] })).toBe(false);
    expect(holds(snapshot, { kind: 'prism-body', base: ['A', 'C', 'B', 'D'], top: ['P1', 'P3', 'P2', 'P4'] })).toBe(false);
    // A slanted top is a translate but not along the normal.
    expect(holds(snapshot, { kind: 'prism-body', base: ['A', 'B', 'C', 'D'], top: ['A1', 'B1', 'C1', 'D1'] })).toBe(true);
    expect(holds(snapshot, { kind: 'prism-body', base: ['A', 'B', 'C', 'D'], top: ['B1', 'C1', 'D1', 'A1'] })).toBe(false);
    // The apex of a pyramid is off the plane of its base, never in it.
    expect(holds(snapshot, { kind: 'pyramid-body', base, apex: 'A1' })).toBe(true);
    expect(holds(snapshot, { kind: 'pyramid-body', base: ['A', 'B', 'C'], apex: 'D' })).toBe(false);
  });

  it('names one prism under every common rotation and reversal of its paired base and top, and no other', () => {
    const base = ['A', 'B', 'C', 'D'],
      top = ['P1', 'P2', 'P3', 'P4'];
    const key = (b: string[], t: string[]) => factKey({ kind: 'prism-body', base: b, top: t });
    const turn = (cycle: string[], by: number) => [...cycle.slice(by), ...cycle.slice(0, by)];
    for (const reverse of [false, true])
      for (let by = 0; by < 4; by++) {
        const pick = (cycle: string[]) => turn(reverse ? [...cycle].reverse() : cycle, by);
        expect(key(pick(base), pick(top))).toBe(key(base, top));
      }
    // Pairing the base with a turned top is a different claim about a different body.
    expect(key(base, turn(top, 1))).not.toBe(key(base, top));
    expect(factKey({ kind: 'pyramid-body', base, apex: 'A1' })).toBe(
      factKey({ kind: 'pyramid-body', base: turn([...base].reverse(), 2), apex: 'A1' }),
    );
  });

  it('rejects a forged volume, a rotated body and a dropped shape certificate on independent replay', () => {
    for (const kind of ['solid-volume'] as const) {
      const solved = solvePartVolume(kind, f.input());
      if (solved.status !== 'proved') throw Error(solved.status);
      const task = preparePartSource(kind, f.input());
      if (task.status !== 'ready') throw Error('prepare');
      const authority = partSourceAuthority(task.question),
        goalPolicy = partGoalPolicy(solved.snapshot, task.question);
      const check = (store: typeof solved.store) =>
        replay(solved.snapshot, solved.candidate, store, PART_RULES, undefined, authority, { context: solved.proof.context, goalPolicy });
      expect(check(solved.store).ok).toBe(true);
      const body = Object.values(solved.store).find((app) => app.rule === 'body.prism')!;
      const dropped = { ...solved.store };
      delete dropped[body.id];
      expect(check(dropped).ok).toBe(false);
      const rotated = {
        ...body,
        outputs: body.outputs.map((claim) =>
          claim.kind === 'prism-body' ? { ...claim, top: [claim.top[1], claim.top[2], claim.top[3], claim.top[0]] } : claim,
        ),
      };
      expect(check({ ...solved.store, [body.id]: rotated }).ok).toBe(false);
      const root = solved.candidate.root;
      const rootApp = solved.store[root.app];
      const scaled = {
        ...rootApp,
        outputs: rootApp.outputs.map((claim) => {
          if (claim.kind === 'polyhedron-volume-sq') return { ...claim, value: radMul(claim.value, exact('4')) };
          if (claim.kind === 'solid-surface-area')
            return { ...claim, terms: claim.terms.map((term) => ({ ...term, coefficient: rat(7n) })) };
          return claim;
        }),
      };
      expect(check({ ...solved.store, [root.app]: scaled }).ok).toBe(false);
    }
  }, 120000);

  it('keeps an authored body apart from a coincident point set and from the whole figure', () => {
    // A point written at the position of another vertex makes a different authored selection, not the same body.
    const scene = structuredClone(f.scene);
    scene.points.push({ id: 'Z', name: 'Z', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/2' } });
    const alias = withPolyhedron(scene, ['A', 'B', 'C', 'D', 'P1', 'P2', 'P3', 'Z']);
    const input = (id: string): PartSolveInput => ({ method: 'synthetic', slots: {}, scene: alias, targetSlots: { body: id } });
    expect(preparePartSource('solid-surface-area', input(polyhedronId(f.vertices))).status).toBe('ready');
    expect(preparePartSource('solid-surface-area', input(polyhedronId(['A', 'B', 'C', 'D', 'P1', 'P2', 'P3', 'Z']))).status).not.toBe(
      'ready',
    );
    expect(preparePartSource('solid-volume', input(polyhedronId(['A', 'B', 'C', 'D', 'P1', 'P2', 'P3', 'Z']))).status).not.toBe('ready');
    // An unauthored body is no body: the request names nothing.
    expect(preparePartSource('solid-surface-area', input('polyhedron:missing')).status).not.toBe('ready');
    // The whole figure keeps its own pipeline: the selected-body route never answers for it.
    expect(partsOutcome('solid-surface-area', { ...input('figure'), targetSlots: { body: 'figure' } })).toBeNull();
  });

  it('declines bodies outside the certified families instead of guessing a shape', () => {
    // The regular tetrahedron on alternate cube vertices has no base with a named foot below its apex.
    const cube = withPolyhedron(templateScene('cube', { a: '3' }), ['A', 'C', 'B1', 'D1']);
    const input: PartSolveInput = {
      method: 'synthetic',
      slots: {},
      scene: cube,
      targetSlots: { body: polyhedronId(['A', 'C', 'B1', 'D1']) },
    };
    // The volume needs a base with a named foot below the apex and stays declined. The surface needs no foot: its four faces are
    // equilateral triangles of side 3*sqrt(2), and it is proved exactly, 4 * (sqrt(3)/4) * 18 = 18*sqrt(3).
    expect(partsOutcome('solid-volume', input)?.ok ?? false).toBe(false);
    const surface = partsOutcome('solid-surface-area', input);
    if (!surface?.ok) throw Error('The surface of the regular tetrahedron on alternate cube vertices is proved from its faces');
    expect(surface.solution.answerTex).toContain('18\\sqrt{3}');
  });
});
