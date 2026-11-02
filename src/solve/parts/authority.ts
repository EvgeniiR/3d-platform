/** Original selected objects and their authored closure supplement native figure authority. */
import { boxCentreBody } from '../rules/faceCentreBodies';
import { convexHullFaces } from '../../geometry/hull';
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { polyhedronId } from '../../model/polyhedra';
import type { Scene } from '../../model/types';
import { immutable, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { PartRole, ProofSnapshot, SourceAuthority, Square, Tetra, Triple } from '../claim/types';
import { authoredDivision, FIGURE_AUTHORITY, selectedDefinitionClosure } from '../rules/figureSources';
import { pyramidPartVertices } from '../rules/pyramidParts';
import { volumePartVertices } from '../rules/volumeParts';
import { selectedShapes } from '../rules/selectedShapeInventory';
import { FIGURE_TARGET } from '../types';
import { requestedBodies, type PartBody, type PartConfiguration, type PartQuestion } from './types';
import { sameRequestedPartBody, partQuestionMathematics } from '../rules/partRoles';
import { compatibleSourceExtension } from '../claim/sourceLifecycle';

const setKey = (vertices: readonly string[]) => stableKey([...vertices].sort());
function originalPartBody(scene: Scene, id: string): PartBody | null {
  const matches = scene.polyhedra.filter((body) => body.id === id);
  if (matches.length !== 1) return null;
  const body = matches[0];
  if (body.refs.length < 4 || body.refs.length > 40 || new Set(body.refs).size !== body.refs.length || polyhedronId(body.refs) !== id)
    return null;
  return immutable({ id, vertices: [...body.refs].sort(), displayOrder: [...body.refs] });
}
export { partParentVertices } from '../rules/partVertices';
import { partParentVertices } from '../rules/partVertices';
function nativeParentBody(snapshot: ProofSnapshot): PartBody | null {
  const vertices = partParentVertices(snapshot.figure);
  return vertices ? immutable({ id: polyhedronId(vertices), vertices: [...vertices].sort(), displayOrder: vertices }) : null;
}

/** A native parent is a theorem carrier; only requested scene objects need stored identities. */
export function requestedPartBody(scene: Scene, id: string, figure: ProofSnapshot['figure']): PartBody | null {
  if (id !== FIGURE_TARGET) return originalPartBody(scene, id);
  const vertices = figure?.kind !== 'box' ? partParentVertices(figure) : null;
  return vertices ? immutable({ id, vertices: [...vertices].sort(), displayOrder: vertices }) : null;
}

function validSelectedHull(snapshot: ProofSnapshot, body: PartBody): boolean {
  const points = body.vertices.map((id) => ({ id, position: resolvePoint(snapshot, id) }));
  if (points.some((point) => !point.position)) return false;
  const hull = convexHullFaces(points.map((point) => ({ id: point.id, position: point.position! })));
  return !hull.warning && !hull.coincident.length && !hull.onFace.length && new Set(hull.faces.flat()).size === points.length;
}

/** Recognize a native parent and one authored cut, a face-centre body, or a selected prism or pyramid. */
export function partConfiguration(snapshot: ProofSnapshot, question: PartQuestion): PartConfiguration | null {
  return (
    (question.kind === 'solid-surface-area' || question.kind === 'polyhedron-kind' ? null : nativePartConfiguration(snapshot, question)) ??
    selectedShapeConfiguration(snapshot, question)
  );
}

/** The authored body, not a coincident point set, must be the requested one; the hull decides only the candidate shapes. */
function selectedShapeConfiguration(snapshot: ProofSnapshot, question: PartQuestion): PartConfiguration | null {
  if (question.kind === 'solid-volume-ratio' || question.body.id === FIGURE_TARGET) return null;
  if (!FIGURE_AUTHORITY.validate(snapshot) || !snapshot.figure || !snapshot.admission) return null;
  const { scene, selected } = snapshot.admission,
    body = requestedPartBody(scene, question.body.id, snapshot.figure),
    closure = selectedDefinitionClosure(scene, selected);
  if (!body || !sameRequestedPartBody(body, question.body) || !closure || body.vertices.some((id) => !closure.has(id))) return null;
  const shapes = selectedShapes(body.vertices, (id) => resolvePoint(snapshot, id));
  return shapes.length ? immutable({ family: 'selected-shape', whole: body, shapes, roles: { [body.id]: 'whole' } }) : null;
}

function nativePartConfiguration(snapshot: ProofSnapshot, question: PartQuestion): PartConfiguration | null {
  if (snapshot.figure?.kind === 'regular-pyramid') return pyramidPartConfiguration(snapshot, question);
  if (!FIGURE_AUTHORITY.validate(snapshot) || !snapshot.figure || !snapshot.admission) return null;
  const { scene, selected } = snapshot.admission,
    figure = snapshot.figure;
  if (question.kind === 'solid-volume') {
    const body = requestedPartBody(scene, question.body.id, figure),
      frame = boxCentreBody(snapshot, question.body.vertices);
    if (body && sameRequestedPartBody(body, question.body) && frame && validSelectedHull(snapshot, body))
      return immutable({ family: 'face-centres', whole: body, ...frame, roles: { [body.id]: 'whole' } });
  }
  const parentVertices = partParentVertices(figure);
  if (!parentVertices || parentVertices.length !== 4) return null;
  let tetra = parentVertices as Tetra;
  const whole = nativeParentBody(snapshot);
  if (!whole || !validSelectedHull(snapshot, whole)) return null;
  const bodies = requestedBodies(question),
    closure = selectedDefinitionClosure(scene, selected);
  if (!closure || [...tetra, ...bodies.flatMap((body) => body.vertices)].some((id) => !closure.has(id))) return null;
  for (const body of bodies) {
    const original = requestedPartBody(scene, body.id, figure);
    if (!original || !sameRequestedPartBody(body, original) || !validSelectedHull(snapshot, body)) return null;
  }
  const extra = [...new Set(bodies.flatMap((body) => body.vertices))].filter((id) => !tetra.includes(id));
  const roles: Record<string, PartRole> = { [whole.id]: 'whole' };
  bodies
    .filter((body) => setKey(body.vertices) === setKey(whole.vertices))
    .forEach((body) => {
      roles[body.id] = 'whole';
    });
  if (!extra.length) return bodies.every((body) => roles[body.id] === 'whole') ? immutable({ family: 'tetra', whole, tetra, roles }) : null;
  if (extra.length !== 3) return null;
  if (figure.kind !== 'box') {
    const apex = parentVertices.find((vertex) =>
      extra.every((id) => {
        const division = authoredDivision(scene, closure, id);
        return (
          !!division && [division.a, division.b].includes(vertex) && [division.a, division.b].every((end) => parentVertices.includes(end))
        );
      }),
    );
    if (!apex) return null;
    const others = parentVertices.filter((vertex) => vertex !== apex);
    if (others.length !== 3) return null;
    tetra = [apex, others[0], others[1], others[2]];
  }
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
  return immutable({ family: 'tetra', whole, tetra, cut: paired, roles });
}

const sourceAuthorities = new Map<string, SourceAuthority>();
const SOURCE_AUTHORITY_RESIDENCY = 4;
export function partSourceAuthority(question: PartQuestion): SourceAuthority {
  const frozen = immutable(question);
  const key = stableKey(partQuestionMathematics(frozen)),
    known = sourceAuthorities.get(key);
  if (known) {
    sourceAuthorities.delete(key);
    sourceAuthorities.set(key, known);
    return known;
  }
  const authority = Object.freeze({
    validate: (snapshot: ProofSnapshot) => partConfiguration(snapshot, frozen) !== null,
    compatibleExtension: (previous: ProofSnapshot, next: ProofSnapshot) => compatibleSourceExtension(previous, next),
  });
  sourceAuthorities.set(key, authority);
  while (sourceAuthorities.size > SOURCE_AUTHORITY_RESIDENCY) sourceAuthorities.delete(sourceAuthorities.keys().next().value!);
  return authority;
}

function pyramidPartConfiguration(snapshot: ProofSnapshot, question: PartQuestion): PartConfiguration | null {
  const figure = snapshot.figure;
  if (!FIGURE_AUTHORITY.validate(snapshot) || figure?.kind !== 'regular-pyramid' || figure.base.length !== 4 || !snapshot.admission)
    return null;
  const { scene, selected } = snapshot.admission,
    base = figure.base as Square,
    apex = figure.apex;
  const whole = nativeParentBody(snapshot);
  if (!whole || !validSelectedHull(snapshot, whole)) return null;
  const bodies = requestedBodies(question),
    closure = selectedDefinitionClosure(scene, selected);
  if (!closure || [apex, ...base, ...bodies.flatMap((b) => b.vertices)].some((id) => !closure.has(id))) return null;
  for (const body of bodies) {
    const original = requestedPartBody(scene, body.id, figure);
    if (!original || !sameRequestedPartBody(body, original) || !validSelectedHull(snapshot, body)) return null;
  }
  const extra = [...new Set(bodies.flatMap((b) => b.vertices))].filter((id) => !whole.vertices.includes(id));
  const roles: Record<string, PartRole> = { [whole.id]: 'whole' };
  bodies
    .filter((body) => setKey(body.vertices) === setKey(whole.vertices))
    .forEach((body) => {
      roles[body.id] = 'whole';
    });
  if (!extra.length)
    return bodies.every((b) => roles[b.id] === 'whole') ? immutable({ family: 'pyramid', whole, apex, base, roles }) : null;
  if (extra.length !== 4) return null;
  const cut: string[] = [];
  let common;
  for (const end of base) {
    const matching = extra.filter((id) => {
      const d = authoredDivision(scene, closure, id);
      return !!d && setKey([d.a, d.b]) === setKey([apex, end]);
    });
    if (matching.length !== 1) return null;
    const d = authoredDivision(scene, closure, matching[0])!,
      share = d.a === apex ? d.t : radSub(RAD_ONE, d.t);
    if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0 || (common && !radEq(common, share))) return null;
    common = share;
    cut.push(matching[0]);
  }
  const paired = cut as unknown as Square,
    vertices = pyramidPartVertices(apex, base, paired);
  for (const body of bodies) {
    const role = (Object.keys(vertices) as PartRole[]).find((r) => setKey(body.vertices) === setKey(vertices[r]));
    if (!role) return null;
    roles[body.id] = role;
  }
  return immutable({ family: 'pyramid', whole, apex, base, cut: paired, roles });
}
