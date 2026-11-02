import { expect, it } from 'vitest';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { radDiv, radEq, radSquare } from '../math/rad';
import { parseExact } from '../math/parse';
import type { PointDef } from '../model/types';
import { solve } from './solvers';
import { prepareTraceMeasureSource } from './traceSchoolContinuation';

/**
 * In the regular pyramid SABCD the plane through B and N on SC parallel to AC meets SA at K with SK:KA = SN:NC
 * (the section SAC is cut along a line parallel to AC). The cheaper construction through the base faces
 * needs four auxiliary points, so the traces method defaults to the school route that finishes within the budget.
 */
const task = findLibraryTask('supplement1-pyramid-plane-bn-ac')!;
const shares: readonly [string, string][] = [
  ['2', '1'],
  ['1', '1'],
  ['3', '1'],
  ['1', '2'],
  ['1', '3'],
  ['3', '2'],
];
it.each(shares.flatMap(([m, n]) => [false, true].flatMap((reversed) => [false, true].map((swap) => ({ m, n, reversed, swap })))))(
  'publishes a school proof of SK:KA by the section SAC: SN:NC=$m:$n reversedDefinition=$reversed swappedEnds=$swap',
  ({ m, n, reversed, swap }) => {
    const def: PointDef = reversed ? { kind: 'ratio', a: 'C', b: 'S', m: n, n: m } : { kind: 'ratio', a: 'S', b: 'C', m, n };
    const slots = { ...task.slots, ...(swap ? { from: ['A'], to: ['S'] } : {}) };
    const variant = { ...task, extras: [{ name: 'N', def }], slots };
    const input = { ...libraryInput(variant as typeof task).input, method: 'traces' as const };
    const result = solve('segment-plane-ratio', input);
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expect(result.solution.argument).toBe('school');
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('missing semantic proof');
    const proof = result.diagnostics.proof,
      root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
    expect(root.kind).toBe('length-ratio-sq');
    const ratio = radDiv(parseExact(m), parseExact(n))!;
    if (root.kind === 'length-ratio-sq')
      expect(radEq(root.value, radSquare(swap ? radDiv(parseExact(n), parseExact(m))! : ratio))).toBe(true);
    expect(result.solution.steps.some((step) => /координат|coordinate/i.test(step.title))).toBe(false);
  },
);

it('admits an endpoint of the measured segment that the plane does not mention', () => {
  const box = findLibraryTask('supplement1-box-plane-ab1c')!;
  const input = { ...libraryInput(box).input, method: 'traces' as const };
  const source = prepareTraceMeasureSource('segment-plane-ratio', input);
  expect(source.status).toBe('ready');
  if (source.status === 'ready') expect(Object.keys(source.base.points)).toContain('M');
});

it('lists the school route first and keeps the coordinate-tail route selectable with its own label', () => {
  const input = { ...libraryInput(task).input, method: 'traces' as const };
  const result = solve('segment-plane-ratio', input);
  if (!result.ok) throw Error(result.error);
  const routes = result.solution.routes ?? [];
  expect(routes).toHaveLength(2);
  expect(result.solution.route).toEqual(routes[0].code);
  expect(result.solution.argument).toBe('school');
  const faces = routes[1];
  const chosen = solve('segment-plane-ratio', { ...input, route: faces.code });
  if (!chosen.ok) throw Error(chosen.error);
  expect(chosen.solution.route).toEqual(faces.code);
  expect(chosen.solution.routeLabel).toBe(faces.label);
  expect(chosen.solution.routeFallback).toBeUndefined();
  expect(chosen.solution.argument).toBe('traces-coordinate');
});
