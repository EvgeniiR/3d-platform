/** Original selected objects and their authored closure supplement native figure authority. */
import { convexHullFaces } from '../../geometry/hull';
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { polyhedronId } from '../../model/polyhedra';
import type { Scene } from '../../model/types';
import { immutable, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { PartRole, ProofSnapshot, SourceAuthority, Tetra, Triple } from '../claim/types';
import { authoredDivision, FIGURE_AUTHORITY, selectedDefinitionClosure } from '../rules/figureSources';
import { volumePartVertices } from '../rules/volumeParts';
import { requestedBodies, type PartBody, type PartConfiguration, type PartQuestion } from './types';

const setKey = (vertices: readonly string[]) => stableKey([...vertices].sort());
export function originalPartBody(scene: Scene, id: string): PartBody | null {
  const matches = scene.polyhedra.filter((body) => body.id === id);
  if (matches.length !== 1) return null;
  const body = matches[0];
  if (body.refs.length < 4 || body.refs.length > 40 || new Set(body.refs).size !== body.refs.length || polyhedronId(body.refs) !== id)
    return null;
  return immutable({ id, vertices: [...body.refs].sort(), displayOrder: [...body.refs] });
}
function validSelectedHull(snapshot: ProofSnapshot, body: PartBody): boolean {
  const points = body.vertices.map((id) => ({ id, position: resolvePoint(snapshot, id) }));
  if (points.some((point) => !point.position)) return false;
  const hull = convexHullFaces(points.map((point) => ({ id: point.id, position: point.position! })));
  return !hull.warning && !hull.coincident.length && !hull.onFace.length && new Set(hull.faces.flat()).size === points.length;
}

/** Recognize only the native origin tetrahedron and one cut named by requested bodies. */
export function partConfiguration(snapshot: ProofSnapshot, question: PartQuestion): PartConfiguration | null {
  if (!FIGURE_AUTHORITY.validate(snapshot) || snapshot.figure?.kind !== 'box' || snapshot.figure.mode !== 'edges' || !snapshot.admission)
    return null;
  if (Object.values(snapshot.points).some((point) => point.origin !== 'given')) return null;
  const { scene, selected } = snapshot.admission,
    figure = snapshot.figure;
  const tetra: Tetra = [figure.bottom[0], figure.bottom[1], figure.bottom[3], figure.top[0]];
  const whole = originalPartBody(scene, polyhedronId(tetra));
  if (!whole || !validSelectedHull(snapshot, whole)) return null;
  const bodies = requestedBodies(question),
    closure = selectedDefinitionClosure(scene, selected);
  if (!closure || [...tetra, ...bodies.flatMap((body) => body.vertices)].some((id) => !closure.has(id))) return null;
  for (const body of bodies) {
    const original = originalPartBody(scene, body.id);
    if (!original || stableKey(body) !== stableKey(original) || !validSelectedHull(snapshot, body)) return null;
  }
  const extra = [...new Set(bodies.flatMap((body) => body.vertices))].filter((id) => !tetra.includes(id));
  const roles: Record<string, PartRole> = { [whole.id]: 'whole' };
  if (!extra.length) return bodies.every((body) => body.id === whole.id) ? immutable({ whole, tetra, roles }) : null;
  if (extra.length !== 3) return null;
  const cut: string[] = [];
  for (const end of tetra.slice(1)) {
    const matching = extra.filter((id) => {
      const division = authoredDivision(scene, closure, id);
      if (!division || setKey([division.a, division.b]) !== setKey([tetra[0], end])) return false;
      const share = division.a === tetra[0] ? division.t : radSub(RAD_ONE, division.t);
      return radSign(share) > 0 && radSign(radSub(RAD_ONE, share)) > 0;
    });
    if (matching.length !== 1) return null;
    cut.push(matching[0]);
  }
  if (new Set(cut).size !== 3) return null;
  const paired = cut as unknown as Triple,
    vertices = volumePartVertices(tetra, paired);
  for (const body of bodies) {
    const role = (Object.keys(vertices) as PartRole[]).find((role) => setKey(body.vertices) === setKey(vertices[role]));
    if (!role) return null;
    roles[body.id] = role;
  }
  return immutable({ whole, tetra, cut: paired, roles });
}

export function partSourceAuthority(question: PartQuestion): SourceAuthority {
  const frozen = immutable(question);
  return Object.freeze({ validate: (snapshot: ProofSnapshot) => partConfiguration(snapshot, frozen) !== null });
}
