/** Bind checked corner identities to the common section traversal; no printed formula is rewritten. */
import { crossSection } from '../../geometry/section';
import { convexHullFaces } from '../../geometry/hull';
import { plainName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { planeOfSlot } from '../givenPlane';
import { sectionLabels } from '../helpers';
import { sectionInNamedOrder } from '../planeNames';
import type { SolveInput } from '../types';
import type { CheckedCoordinateProof } from './types';
import { coordinatePointAlias, type CoordinatePointAlias } from './pointAliases';

export interface CoordinateSectionNaming {
  readonly names: Readonly<Record<string, string>>;
  readonly aliases: readonly CoordinatePointAlias[];
  /** New corner introductions follow the shared polygon traversal, independently of display spelling. */
  readonly cornerOrder?: readonly string[];
}
export function coordinateSectionNames(proof: CheckedCoordinateProof, input: SolveInput): CoordinateSectionNaming {
  const boundary = proof.applications.find((app) => app.output.kind === 'boundary')?.output;
  const given = planeOfSlot(input, 'plane');
  if (boundary?.kind !== 'boundary' || typeof given === 'string') throw new Error('Missing checked section naming carrier');
  const hull = input.faces?.length
    ? null
    : convexHullFaces(proof.source.vertices.map((id) => ({ id, position: proof.source.points[id].position })));
  const faces = input.faces?.length ? input.faces : (hull?.faces.map((face) => face.map((id) => proof.source.points[id].position)) ?? []);
  const exact = crossSection(faces, given.plane);
  if (!exact.ok || exact.section.kind !== 'polygon') throw new Error('Section naming needs an exact polygon');
  const polygon = sectionInNamedOrder(exact.section.polygon, input.planeNames);
  if (polygon.length !== boundary.cycle.length || !boundary.cycle.every((corner) => polygon.some((at) => vEq(at, corner.position))))
    throw new Error('Section naming does not match the checked boundary');
  const labels = sectionLabels(polygon, input.allPoints);
  const names: Record<string, string> = {},
    aliases: CoordinatePointAlias[] = [];
  for (const corner of boundary.cycle) {
    if (proof.source.points[corner.point]) continue;
    const index = polygon.findIndex((at) => vEq(at, corner.position));
    const named = input.allPoints?.find((point) => vEq(point.position, corner.position));
    if (named) {
      const alias = coordinatePointAlias(proof, corner.point, named.id);
      if (named.name !== alias.name) throw new Error('Point alias contradicts the supplied authored name');
      aliases.push(alias);
      names[corner.point] = alias.name;
    } else names[corner.point] = plainName(labels[index].display);
  }
  const cornerOrder = polygon.flatMap((at) => {
    const corner = boundary.cycle.find((corner) => vEq(at, corner.position))!;
    return proof.source.points[corner.point] || aliases.some((alias) => alias.point === corner.point) ? [] : [corner.point];
  });
  return { names, aliases, cornerOrder };
}
