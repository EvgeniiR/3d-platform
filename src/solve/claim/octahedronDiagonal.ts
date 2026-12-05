import { radEq, radSquare } from '../../math/rad';
import { canonicalLine } from './identity';
import type { SemanticInference } from './semanticExplanationTypes';
import type { Application, Claim, LineRef, ProofSnapshot, Square } from './types';

const sameLine = (a: LineRef, b: LineRef) => a.every((id) => b.includes(id));
const diagonals = ([a, b, c, d]: Square): readonly LineRef[] => [
  [a, c],
  [b, d],
];

/** Two principal diagonals bound one of the original theorem's central squares and are
 * therefore equal. Read the equatorial diagonal from a stated side of its own square. */
export function octahedronDiagonal(
  snapshot: ProofSnapshot,
  applications: ReadonlyMap<string, Application>,
  app: Application,
  rightSquare: Square | undefined,
): SemanticInference['octahedronDiagonal'] {
  const figure = snapshot.figure,
    b = app.binding;
  if (!rightSquare || b.kind !== 'metric.pythagoras' || figure?.kind !== 'regular-octahedron') return;
  const target: LineRef = [b.a, b.b];
  const source = app.premises.map((ref) => ({ producer: applications.get(ref.app)!, slot: ref.output }));
  const original = source.find(
    ({ producer, slot }) => producer.rule === 'definition.octahedron' && producer.outputs[slot].kind === 'orthogonal-directions',
  );
  if (!original || !diagonals(rightSquare).some((axis) => sameLine(axis, target))) return;
  const base = figure.equator;
  if (!original.producer.outputs.some((c) => c.kind === 'square' && c.cycle.every((id, at) => id === base[at]))) return;
  const baseDiagonals = diagonals(base);
  const diagonal =
    baseDiagonals.find((axis) => sameLine(axis, target)) ??
    baseDiagonals.find((axis) => diagonals(rightSquare).some((other) => sameLine(axis, other)));
  if (!diagonal) return;
  const axis = baseDiagonals.find((line) => !sameLine(line, diagonal))!;

  const edgeGiven = (app: Application) => {
    if (app.binding.kind !== 'source.admit') return;
    const stated = snapshot.sources[app.binding.source];
    if (
      stated?.origin.kind === 'template' &&
      stated.origin.clause === 'stated-octahedron-edge' &&
      stated.claim.kind === 'length-sq' &&
      radEq(stated.claim.value, radSquare(figure.edge))
    )
      return stated.claim;
  };
  const legs = source.filter(({ producer, slot }) => producer.outputs[slot].kind === 'length-sq');
  if (legs.length !== 2 || !legs.every(({ producer }) => edgeGiven(producer))) return;
  const statedEdges = [...applications.values()].map(edgeGiven).filter((c): c is Extract<Claim, { kind: 'length-sq' }> => !!c);
  for (let at = 0; at < base.length; at++) {
    const edge: LineRef = [base[at], base[(at + 1) % base.length]];
    const known = statedEdges.find((c) => sameLine(c.segment, edge));
    if (known) return { base, diagonal: canonicalLine(diagonal), axis: canonicalLine(axis), edge, squaredEdge: known.value };
  }
}
