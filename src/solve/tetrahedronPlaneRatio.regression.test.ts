import { expect, it } from 'vitest';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { radDiv, radEq, radSquare, radSub, RAD_ONE } from '../math/rad';
import { parseExact } from '../math/parse';
import { solve } from './solvers';
import type { PointDef } from '../model/types';

/**
 * In the tetrahedron ABCD with K on DA and L on DC, the plane through L parallel to AC and BK meets BC at M.
 * With A=(0,0,0), B=(1,0,0), C=(0,1,0), D=(0,0,1) the plane is z0 x + z = 1 - s with z0 the height of K and s the share DL/DC,
 * so BM/BC = 1 - (1 - s) / z0 independently of the metric.
 */
const task = findLibraryTask('supplement1-tetrahedron-plane-l-ac-bk')!;
const cases: readonly { k: [string, string]; l: [string, string]; z: string; s: string }[] = [
  { k: ['1', '3'], l: ['1', '1'], z: '3/4', s: '1/2' },
  { k: ['1', '2'], l: ['1', '1'], z: '2/3', s: '1/2' },
  { k: ['1', '2'], l: ['3', '1'], z: '2/3', s: '3/4' },
  { k: ['1', '1'], l: ['2', '1'], z: '1/2', s: '2/3' },
  { k: ['1', '4'], l: ['3', '2'], z: '4/5', s: '3/5' },
];
const ratio = (m: string, n: string, from: 'D' | 'A'): PointDef => ({
  kind: 'ratio',
  a: from,
  b: from === 'D' ? 'A' : 'D',
  m: from === 'D' ? m : n,
  n: from === 'D' ? n : m,
});

it.each(cases.flatMap((c) => [false, true].flatMap((reversed) => [false, true].map((swap) => ({ ...c, reversed, swap })))))(
  'proves BM:MC by the traces and similarity with no coordinates: K=$k L=$l reversedDefinitions=$reversed swappedEnds=$swap',
  ({ k, l, z, s, reversed, swap }) => {
    const extras = [
      { name: 'K', def: ratio(k[0], k[1], reversed ? 'A' : 'D') },
      {
        name: 'L',
        def: reversed
          ? ({ kind: 'ratio', a: 'C', b: 'D', m: l[1], n: l[0] } as PointDef)
          : ({ kind: 'ratio', a: 'D', b: 'C', m: l[0], n: l[1] } as PointDef),
      },
    ];
    const variant = { ...task, extras, slots: { ...task.slots, ...(swap ? { from: ['C'], to: ['B'] } : {}) } };
    const input = { ...libraryInput(variant as typeof task).input, method: 'traces' as const };
    const result = solve('segment-plane-ratio', input);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    // The exact share of the meeting point from B, computed independently from the affine frame.
    const u = radSub(RAD_ONE, radDiv(radSub(RAD_ONE, parseExact(s)), parseExact(z))!);
    const expected = swap ? radSquare(radDiv(radSub(RAD_ONE, u), u)!) : radSquare(radDiv(u, radSub(RAD_ONE, u))!);
    expect(result.solution.argument).toBe('school');
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('missing semantic proof');
    const proof = result.diagnostics.proof,
      root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
    expect(root.kind).toBe('length-ratio-sq');
    if (root.kind === 'length-ratio-sq') expect(radEq(root.value, expected)).toBe(true);
    // No coordinate frame is published: every stage is a school argument of the proof.
    expect(result.solution.steps.some((step) => /координат|coordinate/i.test(step.title))).toBe(false);
  },
);
