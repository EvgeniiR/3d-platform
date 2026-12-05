/** The exact common section lettering frame, shared by presentation and independent name readback. */
import { crossSection } from '../../geometry/section';
import { plainName } from '../../math/format';
import { vEq, type V3 } from '../../math/vec3';
import type { PointId, ProofSnapshot, ReplayedProof } from '../claim/types';
import { planeOfSlot } from '../givenPlane';
import { sectionLabels } from '../helpers';
import { sectionInNamedOrder } from '../planeNames';
import type { SolveInput } from '../types';

export function sectionTaskOrderFrame(
  input: SolveInput,
  snapshot: ProofSnapshot,
  points: ReplayedProof['points'],
  cycleIds: readonly PointId[],
): {
  readonly polygon: readonly V3[];
  readonly labels: ReturnType<typeof sectionLabels>;
  readonly fixedNames: Readonly<Record<string, string>>;
  readonly orderedIds: readonly PointId[];
} | null {
  const cycle = cycleIds.map((id) => points[id]);
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return null;
  const exact = crossSection(input.faces ?? [], given.plane);
  if (!exact.ok || exact.section.kind !== 'polygon') return null;
  const polygon = sectionInNamedOrder(exact.section.polygon, input.planeNames);
  if (polygon.length !== cycle.length || !cycle.every((at) => polygon.some((point) => vEq(at, point)))) return null;
  const labels = sectionLabels(polygon, input.allPoints);
  const fixedNames = Object.fromEntries(
    cycleIds.flatMap((id, i) =>
      snapshot.points[id].origin === 'auxiliary' ? [[id, plainName(labels[polygon.findIndex((at) => vEq(at, cycle[i]))].display)]] : [],
    ),
  );
  const orderedIds = polygon.map((at) => cycleIds[cycle.findIndex((point) => vEq(at, point))]);
  return { polygon, labels, fixedNames, orderedIds };
}
