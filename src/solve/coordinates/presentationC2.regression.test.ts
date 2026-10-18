import { readFileSync } from 'node:fs';
import { deserialize } from 'node:v8';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stableKey } from '../claim/identity';
import { radSub } from '../../math/rad';
import * as admission from './sources';
import * as planning from './plan';
import * as replay from './replay';
import {
  checkCoordinatePresentation,
  coordinateScalarKey,
  coordinateScalarValue,
  prepareCoordinatePresentation,
} from './presentationScalars';
import type { CheckedCoordinateProof } from './types';
import type { CoordinatePresentationNode, CoordinateScalarSlot } from './presentationTypes';
const path = process.env.COORDINATE_C2_CACHE;
const cache: { schema: number; certificates: Map<string, CheckedCoordinateProof[]> } = path
  ? deserialize(readFileSync(path))
  : { schema: 1, certificates: new Map() };
const options = { layout: 'c2a' } as const;
beforeEach(() => {
  const forbidden = () => {
    throw new Error('Cached C2 presentation must not execute mathematics');
  };
  vi.spyOn(admission, 'prepareCoordinate').mockImplementation(forbidden);
  vi.spyOn(planning, 'planCoordinate').mockImplementation(forbidden);
  vi.spyOn(replay, 'replayCoordinate').mockImplementation(forbidden);
  vi.spyOn(replay, 'replayCoordinateCandidates').mockImplementation(forbidden);
});
afterEach(() => vi.restoreAllMocks());
describe.skipIf(!path)('closed C2 cached scalar presentation', () => {
  it('covers all retained owners and canonical scalar continuations without mathematical replay', () => {
    expect(cache.certificates.size).toBe(39);
    const proofs = [...cache.certificates.values()].flat();
    expect(proofs.length).toBeGreaterThan(cache.certificates.size);
    for (const proof of proofs) {
      const before = stableKey(proof),
        p = prepareCoordinatePresentation(proof, options);
      expect(p.layout).toBe('c2a');
      const rootSlot = { owner: proof.candidate.root.app, kind: proof.value.exact === null ? 'area.squared' : 'root.exact' } as const;
      expect(p.scalars.get(coordinateScalarKey(rootSlot))!.value).toBe(proof.value.exact ?? proof.value.squared);
      expect(p.completion.size).toBe(proof.applications.length);
      expect(checkCoordinatePresentation(proof, p, options).nodes).toEqual(p.nodes);
      const seen = new Set<string>();
      for (const node of p.nodes) {
        const meta = p.metadata.get(node.id)!;
        meta.dependencies.forEach((id) => expect(seen.has(id)).toBe(true));
        expect(meta.profile.physicalRows).toBeLessThanOrEqual(9);
        expect(meta.profile.maxSummands).toBeLessThanOrEqual(2);
        seen.add(node.id);
      }
      for (const record of p.scalars.values()) expect(coordinateScalarValue(proof, record.slot, options)).toEqual(record.value);
      for (const [key, alias] of p.aliases) {
        const record = p.scalars.get(key)!;
        const nodes = p.nodes.filter((n) => n.payload.kind !== 'operation' && coordinateScalarKey(n.payload.slot) === key);
        expect(nodes.filter((n) => n.payload.kind === 'scalar-prefix').length).toBe(record.termCount - 1);
        expect(nodes.at(-1)?.id).toBe(alias.node);
      }
      expect(stableKey(proof)).toBe(before);
    }
  });
  it('reconstructs the existing C1 presentation bytes and answer-related scalar identities unchanged', () => {
    const file = process.env.COORDINATE_C1_CACHE;
    if (!file) throw new Error('C1 retained control cache is required');
    const outcomes: {
      outcome: { diagnostics: { proof: CheckedCoordinateProof; presentation: ReturnType<typeof prepareCoordinatePresentation> } };
    }[] = deserialize(readFileSync(file));
    for (const {
      outcome: { diagnostics: d },
    } of outcomes) {
      const p = prepareCoordinatePresentation(d.proof);
      expect(p.nodes).toEqual(d.presentation.nodes);
      expect([...p.metadata]).toEqual([...d.presentation.metadata]);
      expect([...p.scalars]).toEqual([...d.presentation.scalars]);
      expect([...p.symbols]).toEqual([...d.presentation.symbols]);
      expect([...p.aliases]).toEqual([...d.presentation.aliases]);
      expect(p).not.toHaveProperty('layout');
    }
  });
  it('binds division, affine and directed parallelogram selectors to their actual retained operands', () => {
    for (const proof of [...cache.certificates.values()].flat()) {
      const p = prepareCoordinatePresentation(proof, options),
        apps = new Map(proof.applications.map((a) => [a.id, a]));
      for (const record of p.scalars.values()) {
        const slot = record.slot,
          app = apps.get(slot.owner)!;
        if (slot.kind === 'division.share') {
          expect(app.output.kind).toBe('division');
          if (app.output.kind === 'division') expect(record.value).toEqual(app.output.share);
        }
        if (slot.kind === 'affine.delta') {
          const a = apps.get(app.premises[1].app)!.output,
            b = apps.get(app.premises[2].app)!.output;
          if (a.kind !== 'position' || b.kind !== 'position') throw new Error('Bad retained affine operands');
          expect(record.value).toEqual(radSub(b.value[slot.axis], a.value[slot.axis]));
        }
        if (slot.kind === 'parallelogram.side') {
          if (app.output.kind !== 'parallelogram') throw new Error('Bad retained equality owner');
          expect(record.value).toEqual(app.output.sides[slot.side][slot.axis]);
        }
      }
    }
  });
  it('keeps default C1 rejection and rejects foreign selectors, indices and incomplete C2 phases', () => {
    const proof = cache.certificates.get('cube-section-hexagon')![0],
      p = prepareCoordinatePresentation(proof, options);
    expect(() => prepareCoordinatePresentation(proof)).toThrow('C1');
    const affine = proof.applications.find((a) => a.binding.kind === 'point.affine')!;
    expect(() => coordinateScalarValue(proof, { owner: proof.candidate.root.app, kind: 'affine.delta', axis: 'x' }, options)).toThrow(
      'illegal scalar slot',
    );
    const illegal = { owner: affine.id, kind: 'affine.delta', axis: 'w' } as unknown as CoordinateScalarSlot;
    expect(() => coordinateScalarValue(proof, illegal, options)).toThrow('illegal scalar slot');
    const nodes: CoordinatePresentationNode[] = [...p.nodes];
    nodes.splice(0, 1);
    expect(() => checkCoordinatePresentation(proof, { nodes }, options)).toThrow('missing or repeated');
  });
});
