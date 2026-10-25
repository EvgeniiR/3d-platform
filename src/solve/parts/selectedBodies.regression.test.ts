/**
 * Selected right prisms: volumes and surface areas of slabs and half-prisms are proved from the body's own
 * shape certificate, checked against closed forms and an independent hull oracle, and refused when the
 * certificate, a face list or a premise is wrong.
 */
import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radAdd, radEq, radFromRat, radMul, radMulRat, radSqrt, radSquare, type Rad } from '../../math/rad';
import { rat, type Rat } from '../../math/rational';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { measuresOfPolyhedron } from '../../model/polyhedronMeasures';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { convexHullFaces } from '../../geometry/hull';
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { canonicalSurfaceTerms, factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { partsOutcome } from '../partsPublic';
import { solidSurfaceSum } from '../rules/solidMeasures';
import { partSourceAuthority } from './authority';
import { preparePartVolume } from './prepare';
import { PART_RULES } from './registry';
import { partGoalPolicy, solvePartVolume } from './solve';
import type { PartSolveInput } from './types';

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
const total = (terms: readonly { coefficient: Rat; radicand: Rad }[]) =>
  terms.reduce((sum, term) => radAdd(sum, radMulRat(radSqrt(term.radicand)!, term.coefficient)), exact('0'));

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
    'proves volume and surface area against closed forms and the hull oracle: $name',
    ({ size: [a, b, c], t, layer, reversed }) => {
      const f = slab(a, b, c, t, layer, reversed),
        oracle = hullMeasures(f.scene, f.vertices);
      expect(radEq(radSquare(oracle.volume), radSquare(f.volume))).toBe(true);
      const volume = solvePartVolume('solid-volume', f.input());
      if (volume.status !== 'proved')
        throw Error(`volume ${JSON.stringify({ status: volume.status, reason: 'reason' in volume ? volume.reason : '' })}`);
      expect('squared' in volume.value && radEq(volume.value.squared, radSquare(f.volume))).toBe(true);
      expect(volume.proof.applications.some((app) => app.rule === 'body.prism')).toBe(true);
      const surface = solvePartVolume('solid-surface-area', f.input());
      if (surface.status !== 'proved')
        throw Error(`surface ${JSON.stringify({ status: surface.status, reason: 'reason' in surface ? surface.reason : '' })}`);
      expect('terms' in surface.value && radEq(total(surface.value.terms), f.surface)).toBe(true);
      expect(
        'terms' in surface.value &&
          stableKey(canonicalSurfaceTerms(surface.value.terms)) === stableKey(canonicalSurfaceTerms(oracle.surfaceTerms)),
      ).toBe(true);
      // Every face once: two bases and four laterals are summed, and no internal face of the box appears.
      const sum = surface.proof.applications.find((app) => app.rule === 'solid.surface-sum')!;
      expect(sum.premises.length).toBe(1 + 6);
    },
    120000,
  );

  it('prints a classroom argument in both languages for the public boundary', () => {
    const f = slab('3', '3', '3', '1/2', 'lower');
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
        const answer = partsOutcome(kind, f.input());
        if (!answer?.ok) throw Error(`${kind}/${locale}: ${answer ? answer.error : 'no school answer'}`);
        expect(answer.solution.answerTex).toContain(kind === 'solid-volume' ? '\\dfrac{27}{2}' : '36');
        expect(answer.solution.steps.length).toBeLessThanOrEqual(9);
        for (const step of answer.solution.steps) {
          step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.lines.reduce((n, line) => n + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
        }
        const text = answer.solution.steps.map((step) => step.note).join(' ');
        expect(text).toMatch(locale === 'en' ? /right prism/ : /прямая призма/);
        if (locale === 'en') expect(text).not.toMatch(/[А-Яа-я]/);
      }
    }
  }, 120000);
});

describe('selected body certificates and face lists', () => {
  const f = slab('3', '2', '5', '1/2', 'lower');
  const snapshotOf = () => {
    const task = preparePartVolume('solid-surface-area', f.input());
    if (task.status !== 'ready') throw Error(`prepare ${task.status}`);
    return task.plans[0].snapshot;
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

  it('rejects face lists that omit, repeat or add a face of the selected body', () => {
    const task = preparePartVolume('solid-surface-area', f.input());
    if (task.status !== 'ready') throw Error('prepare');
    const solved = solvePartVolume('solid-surface-area', f.input());
    if (solved.status !== 'proved') throw Error(solved.status);
    const entries = [
      ...new Map(
        Object.values(solved.store)
          .flatMap((app) => app.outputs)
          .map((claim) => [factKey(claim), claim] as const),
      ),
    ].map(([key, claim]) => ({ key, claim }));
    const sum = solved.proof.applications.find((app) => app.rule === 'solid.surface-sum')!;
    if (sum.binding.kind !== 'solid.surface-sum') throw Error('binding');
    // The rule proposes a requested face list only when its checked premises exist: the list must be the body's exterior, once.
    const check = (faces: typeof sum.binding.faces) => {
      const binding = { ...sum.binding, faces };
      const proposals = [
        ...solidSurfaceSum.propose({ snapshot: solved.snapshot, facts: entries, spend: () => true, requestedBindings: [binding] }),
      ].filter((proposal) => stableKey(proposal.binding) === stableKey(binding));
      return proposals.length ? proposals : null;
    };
    expect(check(sum.binding.faces)).not.toBeNull();
    expect(check(sum.binding.faces.slice(1))).toBeNull();
    expect(check([...sum.binding.faces, ['P1', 'P2', 'P3', 'P4']])).toBeNull();
    expect(check([sum.binding.faces[0], sum.binding.faces[0], ...sum.binding.faces.slice(2)])).toBeNull();
    // The middle section is internal to the box and never part of this body's surface.
    expect(check([...sum.binding.faces.slice(0, -1), ['P1', 'P2', 'P3', 'P4']])).toBeNull();
  }, 60000);

  it('rejects a forged height, a forged volume and a dropped shape certificate on independent replay', () => {
    for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
      const solved = solvePartVolume(kind, f.input());
      if (solved.status !== 'proved') throw Error(solved.status);
      const task = preparePartVolume(kind, f.input());
      if (task.status !== 'ready') throw Error('prepare');
      const authority = partSourceAuthority(task.question),
        goalPolicy = partGoalPolicy(solved.snapshot, task.question);
      const check = (store: typeof solved.store) =>
        replay(solved.snapshot, solved.candidate, store, PART_RULES, undefined, authority, { context: solved.proof.context, goalPolicy });
      expect(check(solved.store).ok).toBe(true);
      const height = Object.values(solved.store).find((app) =>
        app.outputs.some((claim) => claim.kind === 'length-sq' && factKey(claim).includes('"P1"') && factKey(claim).includes('"A"')),
      )!;
      const forgedHeight = {
        ...height,
        outputs: height.outputs.map((claim) => (claim.kind === 'length-sq' ? { ...claim, value: radMul(claim.value, exact('4')) } : claim)),
      };
      expect(check({ ...solved.store, [height.id]: forgedHeight }).ok).toBe(false);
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
    expect(preparePartVolume('solid-surface-area', input(polyhedronId(f.vertices))).status).toBe('ready');
    expect(preparePartVolume('solid-surface-area', input(polyhedronId(['A', 'B', 'C', 'D', 'P1', 'P2', 'P3', 'Z']))).status).not.toBe(
      'ready',
    );
    expect(preparePartVolume('solid-volume', input(polyhedronId(['A', 'B', 'C', 'D', 'P1', 'P2', 'P3', 'Z']))).status).not.toBe('ready');
    // An unauthored body is no body: the request names nothing.
    expect(preparePartVolume('solid-surface-area', input('polyhedron:missing')).status).not.toBe('ready');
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
    for (const kind of ['solid-volume', 'solid-surface-area'] as const) expect(partsOutcome(kind, input)?.ok ?? false).toBe(false);
  });
});
