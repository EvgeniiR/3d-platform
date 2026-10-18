/** Recover the two native face-edge witnesses behind a checked box normal. */
import { factKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { sectionNativeFaces } from '../rules/sectionIncidence';

export function checkedBoxNormalWitness(snapshot: ProofSnapshot, proof: ReplayedProof, normal: LineRef, plane: string) {
  const figure = snapshot.figure;
  const definition = proof.applications.find((app) => app.rule === 'definition.box');
  const triple = planeTriple(snapshot, plane);
  if (figure?.kind !== 'box' || !definition || !triple) return null;
  const claims = new Set(definition.outputs.map(factKey));
  if (!claims.has(factKey({ kind: 'line-perp-plane', line: normal, plane }))) return null;
  const cycle = sectionNativeFaces(figure).find((face) => triple.every((point) => face.includes(point)));
  const at = normal.find((point) => cycle?.includes(point));
  if (!cycle || !at || normal.every((point) => cycle.includes(point))) return null;
  const index = cycle.indexOf(at);
  const first: LineRef = [at, cycle[(index + 1) % cycle.length]],
    second: LineRef = [at, cycle[(index + cycle.length - 1) % cycle.length]];
  if (![first, second].every((line) => claims.has(factKey({ kind: 'orthogonal-directions', first: normal, second: line })))) return null;
  return { first, second, intersection: at };
}
