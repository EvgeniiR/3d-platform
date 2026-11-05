import { expect, it } from 'vitest';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { radAdd, radDiv, radEq, radSquare, radSub, RAD_ONE } from '../math/rad';
import { parseExact } from '../math/parse';
import { solve } from './solvers';

/**
 * In the box ABCD A₁B₁C₁D₁ the plane AB₁C meets BM, where M divides DD₁ at the share s from D. With A the origin, B=(1,0,0),
 * D=(0,1,0) and the height 1 (a ratio is the same in every box) the plane is -x + y + z = 0 and BM meets it at B + (M - B) / (2 + s),
 * so BK:KM = 1 : (1 + s). The school argument reaches that through the line B₁X of the diagonal section (X = AC ∩ BD) and Menelaus.
 */
const task = findLibraryTask('supplement1-box-plane-ab1c')!;
const shares: readonly { m: string; n: string; s: string }[] = [
  { m: '1', n: '1', s: '1/2' },
  { m: '1', n: '2', s: '1/3' },
  { m: '2', n: '1', s: '2/3' },
  { m: '1', n: '3', s: '1/4' },
  { m: '3', n: '1', s: '3/4' },
];
const boxes = [
  { a: '4', b: '3', c: '6' },
  { a: '2', b: '5', c: '3' },
  { a: '1', b: '1', c: '1' },
];

it.each(shares.flatMap((c) => boxes.flatMap((box) => [false, true].map((swap) => ({ ...c, box, swap })))))(
  'proves the share of BM cut by AB1C by the school argument: M=$m:$n box=$box swapped=$swap',
  ({ m, n, s, box, swap }) => {
    const variant = {
      ...task,
      template: { ...task.template, params: box },
      extras: [{ name: 'M', def: { kind: 'ratio', a: 'D', b: 'D1', m, n } }],
      slots: { ...task.slots, ...(swap ? { from: ['M'], to: ['B'] } : {}) },
    };
    const result = solve('segment-plane-ratio', { ...libraryInput(variant as typeof task).input, method: 'synthetic' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    // BK / KM with K at B + (M - B) / (2 + s): the part from B is 1 / (2 + s) of the segment.
    const part = radDiv(RAD_ONE, radAdd(parseExact('2'), parseExact(s)))!;
    const expected = swap ? radSquare(radDiv(radSub(RAD_ONE, part), part)!) : radSquare(radDiv(part, radSub(RAD_ONE, part))!);
    expect(result.solution.argument).toBe('school');
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('missing semantic proof');
    const proof = result.diagnostics.proof,
      root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
    expect(root.kind).toBe('length-ratio-sq');
    if (root.kind === 'length-ratio-sq') expect(radEq(root.value, expected)).toBe(true);
    expect(result.solution.steps.some((step) => /координат|coordinate/i.test(step.title))).toBe(false);
  },
);
