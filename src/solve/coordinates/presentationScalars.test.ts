import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { RAD_ZERO, radAdd, radEq, radSub } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import { planeOfSlot } from '../givenPlane';
import { planCoordinate } from './plan';
import { replayCoordinate } from './replay';
import { prepareCoordinate } from './sources';
import {
  checkCoordinatePresentation,
  coordinateScalarKey,
  coordinateScalarReference,
  coordinateScalarSlots,
  coordinateScalarValue,
  prepareCoordinatePresentation,
} from './presentationScalars';
import type { CoordinatePresentationNode, CoordinateScalarSlot } from './presentationTypes';
import type { CheckedCoordinateProof } from './types';

const cache = new Map<string, CheckedCoordinateProof>();
/** One finite native recipe and independent replay; no search engine or task-book sweep. */
function proof(a = '3', b = '4', c = '12', plane = ['A', 'C', 'A1'], renamed = false) {
  const key = JSON.stringify([a, b, c, plane, renamed]);
  if (cache.has(key)) return cache.get(key)!;
  const scene = templateScene('box', { a, b, c });
  if (renamed) {
    const ids = new Map(scene.points.map((p, at) => [p.id, `coordinate-scalar:${at + 1}`]));
    scene.points = scene.points.map((p, at) => ({ ...p, id: ids.get(p.id)!, name: `r${at + 1}` })).reverse();
    plane = plane.map((id) => ids.get(id)!);
  }
  const input = assembleSolveInput({ scene, slots: { plane }, taskKind: 'section' });
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const prepared = prepareCoordinate(input, { kind: 'section', given });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const plan = planCoordinate(prepared.source);
  if (plan.status !== 'complete') throw Error(plan.status);
  const replayed = replayCoordinate(prepared.source, plan.candidates[0]);
  if (replayed.status !== 'ok') throw Error(replayed.reason);
  cache.set(key, replayed.proof);
  return replayed.proof;
}
const wide = () => proof('1+sqrt(2)+sqrt(3)', '2', '3');
function mutated(p: CheckedCoordinateProof, change: (nodes: CoordinatePresentationNode[]) => void) {
  const nodes = structuredClone([...prepareCoordinatePresentation(p).nodes]);
  change(nodes);
  expect(() => checkCoordinatePresentation(p, { nodes })).toThrow('Coordinate presentation');
}

describe('checked coordinate scalar presentation', () => {
  it('retains one original node per small operation and the original cost, the raw product and the normal cut from it', () => {
    const p = proof(),
      before = stableKey(p),
      result = prepareCoordinatePresentation(p);
    expect(p.cost).toBe(57);
    expect(p.value.exact).toEqual(parseExact('60'));
    expect(result.nodes.map((n) => n.id)).toEqual(p.applications.map((a) => a.id));
    expect(result.nodes.every((n) => n.payload.kind === 'operation' && n.payload.phase === 'whole')).toBe(true);
    expect(result.counts.scalarNodes).toBe(0);
    const normal = p.applications.find((a) => a.binding.kind === 'plane.normal')!;
    expect(coordinateScalarValue(p, { owner: normal.id, kind: 'normal.cross', axis: 'x' })).toEqual(parseExact('-48'));
    expect(coordinateScalarValue(p, { owner: normal.id, kind: 'normal.cross', axis: 'y' })).toEqual(parseExact('36'));
    expect(coordinateScalarValue(p, { owner: normal.id, kind: 'vector.value', axis: 'x' })).toEqual(parseExact('-4'));
    expect(coordinateScalarValue(p, { owner: normal.id, kind: 'vector.value', axis: 'y' })).toEqual(parseExact('3'));
    expect(stableKey(p)).toBe(before);
  });

  it('covers every scalar slot with canonical signed prefixes and a completed exact alias', () => {
    const p = wide(),
      result = prepareCoordinatePresentation(p);
    expect(checkCoordinatePresentation(p, result).nodes).toEqual(result.nodes);
    for (const record of result.scalars.values()) {
      const { slot, value, termCount } = record;
      expect(coordinateScalarValue(p, slot)).toEqual(value);
      const key = coordinateScalarKey(slot),
        ref = coordinateScalarReference(result, slot);
      if (!result.aliases.has(key)) {
        expect(ref.kind).toBe('literal');
        continue;
      }
      const fragments = result.nodes.filter((n) => n.payload.kind !== 'operation' && coordinateScalarKey(n.payload.slot) === key);
      const prefixes = fragments.filter((n) => n.payload.kind === 'scalar-prefix');
      expect(prefixes).toHaveLength(termCount - 1);
      let total = RAD_ZERO;
      for (const [at, node] of prefixes.entries()) {
        if (node.payload.kind !== 'scalar-prefix') throw Error('Expected prefix');
        expect(node.payload.prefixEnd).toBe(at + 2);
        expect(node.payload.previous).toBe(at ? prefixes[at - 1].id : null);
        const refs = result.metadata.get(node.id)!.profile.rows[0].scalars;
        expect(refs.map((ref) => ref.kind)).toEqual(at ? ['symbol', 'term'] : ['term', 'term']);
        expect(refs.filter((ref) => ref.kind === 'term').map((ref) => ref.index)).toEqual(at ? [at + 1] : [0, 1]);
        total = at ? radAdd(total, { terms: [value.terms[at + 1]] }) : { terms: value.terms.slice(0, 2) };
        expect(total).toEqual({ terms: value.terms.slice(0, node.payload.prefixEnd) });
      }
      expect(radEq(total, value)).toBe(true);
      expect(fragments.at(-1)!.payload).toEqual({ kind: 'scalar-alias', slot, prefix: prefixes.at(-1)!.id });
      expect(ref.kind).toBe('symbol');
    }
    expect(result.counts.scalarNodes).toBeLessThanOrEqual(result.counts.scalarTerms);
  });

  it('derives owner completion, symbol ancestry, cues and point allocation rather than trusting annotations', () => {
    const p = wide(),
      result = prepareCoordinatePresentation(p),
      seen = new Set<string>(),
      symbols = new Set<string>();
    const first = new Map<string, string>();
    for (const node of result.nodes) {
      const meta = result.metadata.get(node.id)!;
      expect(meta.cueOwner).toBe(node.owner);
      expect(meta.pointUses.length).toBeGreaterThan(0);
      for (const dependency of meta.dependencies) expect(seen.has(dependency)).toBe(true);
      for (const symbol of meta.symbolUses) expect(symbols.has(symbol)).toBe(true);
      for (const symbol of meta.symbolDefinitions) {
        expect(symbols.has(symbol)).toBe(false);
        symbols.add(symbol);
      }
      const app = p.applications.find((a) => a.id === node.owner)!;
      if (!first.has(node.owner)) {
        first.set(node.owner, node.id);
        expect(node.introduces).toEqual(app.introduces);
        for (const premise of app.premises) expect(meta.dependencies).toContain(result.completion.get(premise.app));
      } else expect(node.introduces).toEqual([]);
      expect(meta.profile.physicalRows).toBe(meta.profile.rows.length);
      expect(meta.profile.physicalRows).toBeLessThanOrEqual(9);
      expect(meta.profile.maxSummands).toBeLessThanOrEqual(2);
      for (const ref of meta.profile.rows.flatMap((r) => r.scalars))
        if (ref.kind === 'symbol') expect(meta.symbolUses).toContain(ref.symbol);
      seen.add(node.id);
    }
    expect(result.completion.size).toBe(p.applications.length);
    for (const [owner, completion] of result.completion) expect(result.nodes.filter((n) => n.owner === owner).at(-1)!.id).toBe(completion);
    for (const [symbol] of result.symbols) {
      expect(result.introductions.has(symbol)).toBe(false);
      expect(Object.hasOwn(p.source.points, symbol)).toBe(false);
      expect(result.nodes.some((n) => result.metadata.get(n.id)!.pointUses.includes(symbol))).toBe(false);
    }
    const forged = { ...result, metadata: new Map(), completion: new Map(), counts: { ...result.counts, scalarNodes: 0 } };
    expect(checkCoordinatePresentation(p, forged).counts).toEqual(result.counts);
  });

  it('allows only the six fan-side differences fixed by the checked boundary and fan index', () => {
    const p = wide(),
      fan = p.applications.find((a) => a.binding.kind === 'area.fan-cross')!;
    if (fan.binding.kind !== 'area.fan-cross') throw Error('Expected fan');
    const boundary = p.applications.find((a) => a.id === fan.premises[0].app)!.output;
    if (boundary.kind !== 'boundary') throw Error('Expected boundary');
    for (const side of [1, 2] as const)
      for (const axis of ['x', 'y', 'z'] as const) {
        const slot: CoordinateScalarSlot = { owner: fan.id, kind: 'fan-side-component', side, axis };
        expect(coordinateScalarValue(p, slot)).toEqual(
          radSub(boundary.cycle[fan.binding.index + side - 1].position[axis], boundary.cycle[0].position[axis]),
        );
      }
    expect(coordinateScalarSlots(p, fan.id).filter((s) => s.kind === 'fan-side-component')).toHaveLength(6);
    const illegal = [
      { owner: fan.id, kind: 'fan-side-component', side: 3, axis: 'x' },
      { owner: fan.id, kind: 'fan-side-component', side: 1, axis: 'w' },
      { owner: p.applications[0].id, kind: 'fan-side-component', side: 1, axis: 'x' },
      { owner: boundary.kind, kind: 'boundary.corner', index: 0, axis: 'x' },
      { owner: fan.id, kind: 'vector.value', axis: 'x', path: ['value', 'x'] },
      { owner: fan.id, kind: 'vector.value', axis: 'x', expression: undefined },
    ];
    for (const slot of illegal) expect(() => coordinateScalarValue(p, slot as CoordinateScalarSlot)).toThrow();
    const owner = fan.premises[0].app;
    for (const index of [-1, 0.5, NaN, Infinity, boundary.cycle.length])
      expect(() => coordinateScalarValue(p, { owner, kind: 'boundary.corner', index, axis: 'x' })).toThrow();
  });

  it('reserves point IDs even when they imitate algebraic alias IDs and preserves authored point names', () => {
    const p = proof('1+sqrt(2)+sqrt(3)', '2', '3', ['A1', 'C', 'A'], true),
      before = stableKey(p.source);
    const result = prepareCoordinatePresentation(p);
    expect(result.symbols.size).toBeGreaterThan(0);
    for (const symbol of result.symbols.keys()) expect(Object.hasOwn(p.source.points, symbol)).toBe(false);
    expect(stableKey(p.source)).toBe(before);
    expect([...result.metadata.values()].flatMap((m) => m.pointUses)).toContain('coordinate-scalar:1');
  });

  it('rejects nonfinite, partial and repeated canonical ranges rather than silently truncating them', () => {
    const p = wide();
    for (const end of [0, 1, -1, 2.5, NaN, Infinity, 1000000])
      mutated(p, (nodes) => {
        const at = nodes.findIndex((n) => n.payload.kind === 'scalar-prefix'),
          node = nodes[at];
        if (node.payload.kind === 'scalar-prefix') nodes[at] = { ...node, payload: { ...node.payload, prefixEnd: end } };
      });
    mutated(p, (nodes) => {
      const at = nodes.findIndex((n) => n.payload.kind === 'scalar-prefix');
      nodes[at + 1] = nodes[at];
    });
    mutated(p, (nodes) => {
      const at = nodes.findIndex((n) => n.payload.kind === 'operation' && n.payload.phase === 'completion');
      nodes[at + 1] = nodes[at];
    });
  });

  it.each(['owner', 'forward', 'duplicate', 'completion', 'point', 'range', 'previous', 'alias', 'extra'] as const)(
    'rejects tampered %s fragments',
    (attack) => {
      const p = wide();
      mutated(p, (nodes) => {
        const at = nodes.findIndex((n) => n.payload.kind === 'scalar-prefix');
        const node = nodes[at];
        if (node.payload.kind !== 'scalar-prefix') throw Error('Expected prefix');
        switch (attack) {
          case 'owner':
            nodes[at] = { ...node, owner: p.applications.at(-1)!.id };
            break;
          case 'forward':
            [nodes[at], nodes[at + 1]] = [nodes[at + 1], nodes[at]];
            break;
          case 'duplicate':
            nodes.splice(at, 0, node);
            break;
          case 'completion':
            nodes.splice(
              nodes.findIndex((n) => n.payload.kind === 'operation' && n.payload.phase === 'completion'),
              1,
            );
            break;
          case 'point':
            nodes[at] = { ...node, introduces: ['algebraic-alias'] };
            break;
          case 'range':
            nodes[at] = { ...node, payload: { ...node.payload, prefixEnd: 1 } };
            break;
          case 'previous':
            nodes[at] = { ...node, payload: { ...node.payload, previous: nodes.at(-1)!.id } };
            break;
          case 'alias': {
            const a = nodes.findIndex((n) => n.payload.kind === 'scalar-alias'),
              alias = nodes[a];
            if (alias.payload.kind === 'scalar-alias') nodes[a] = { ...alias, payload: { ...alias.payload, prefix: 'missing' } };
            break;
          }
          case 'extra':
            nodes[at] = { ...node, payload: { ...node.payload, expression: '1+2' } } as CoordinatePresentationNode;
            break;
        }
      });
    },
  );

  it.each([
    ['1+sqrt(2)+sqrt(3)', '2', '3'],
    ['2+sqrt(2)', '3+sqrt(3)', '4+sqrt(5)'],
    ['30-sqrt(2)/2+sqrt(3)/3-sqrt(5)/4', 'sqrt(7)/3', '5/4'],
    ['1+sqrt(2)-sqrt(2)+sqrt(3)', '2', '3'],
    ['1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)+sqrt(13)+sqrt(17)+sqrt(19)+sqrt(23)+sqrt(29)+sqrt(31)', '2', '3'],
  ])('has total finite scalar coverage for admitted Rad dimensions %s, %s, %s', (a, b, c) => {
    const p = proof(a, b, c),
      before = stableKey(p),
      result = prepareCoordinatePresentation(p);
    expect(result.nodes.length).toBe(result.counts.operationNodes + result.counts.scalarNodes);
    expect(result.counts.scalarNodes).toBeLessThanOrEqual(result.counts.scalarTerms);
    expect([...result.metadata.values()].every((m) => m.profile.physicalRows <= 9 && m.profile.maxSummands <= 2)).toBe(true);
    const root = p.candidate.root.app;
    expect(result.scalars.get(coordinateScalarKey({ owner: root, kind: 'area.squared' }))!.value).toEqual(p.value.squared);
    if (p.value.exact === null) expect(() => coordinateScalarValue(p, { owner: root, kind: 'root.exact' })).toThrow();
    else expect(coordinateScalarValue(p, { owner: root, kind: 'root.exact' })).toEqual(p.value.exact);
    expect(stableKey(p)).toBe(before);
  });

  it('splits a long canonical expansion across any number of bounded fragments without a term cap', () => {
    const p = proof('1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)+sqrt(13)+sqrt(17)+sqrt(19)+sqrt(23)+sqrt(29)+sqrt(31)');
    const result = prepareCoordinatePresentation(p);
    expect(Math.max(...[...result.scalars.values()].map((s) => s.termCount))).toBeGreaterThan(9);
    expect(result.nodes.filter((n) => n.payload.kind === 'scalar-prefix').length).toBeGreaterThan(9);
    expect(p.cost).toBe(57);
  });
});
