import { vAdd, vEq, vIsZero, vMid, vSub } from '../math/vec3';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate } from '../model/templates';
import { parallelFaceIndices } from './figureParallels';
import type { Pt, SolveInput } from './types';

export interface PrismFaceCentre {
  point: Pt;
  base: readonly [Pt, Pt];
  top: readonly [Pt, Pt];
  diagonal: readonly [Pt, Pt];
}

/** Authored lateral face centres in the common translation of two native prism rings. */
export function prismFaceCentreFrame(input: SolveInput, target: readonly Pt[]) {
  const { scene, allPoints } = input;
  const template = scene?.template && getTemplate(scene.template.id);
  if (!scene || !template || !allPoints) return null;
  const byId = new Map(scene.points.map((point) => [point.id, point]));
  if (byId.size !== scene.points.length || !target.some((point) => byId.get(point.id)?.def.kind === 'face-center')) return null;
  const native = templateNativeSlots(template, scene);
  if (!native?.complete) return null;
  const { points: nativePoints, built } = native;
  const rings = parallelFaceIndices(template.id, nativePoints.length, false)[0];
  if (!rings) return null;

  const supplied = new Map(allPoints.map((point) => [point.id, point]));
  if (supplied.size !== allPoints.length) return null;
  const [base, top] = rings.map((ring) => ring.map((index) => supplied.get(nativePoints[index]!.id)));
  if (!base.every((point): point is Pt => point !== undefined) || !top.every((point): point is Pt => point !== undefined)) return null;
  const translation = vSub(top[0].position, base[0].position);
  if (vIsZero(translation) || !base.every((point, i) => vEq(vAdd(point.position, translation), top[i].position))) return null;

  const edges = base.map((point, i) => {
    const next = (i + 1) % base.length;
    return {
      base: [point, base[next]] as const,
      top: [top[i], top[next]] as const,
      diagonal: [point, top[next]] as const,
      face: new Set([point.id, base[next].id, top[next].id, top[i].id]),
    };
  });

  function centre(point: Pt): PrismFaceCentre | undefined {
    const record = byId.get(point.id);
    const def = record?.def;
    if (
      record?.name !== point.name ||
      def?.kind !== 'face-center' ||
      def.definition !== 'parallelogram-diagonals' ||
      def.refs.length !== 4 ||
      new Set(def.refs).size !== 4
    )
      return undefined;
    const edge = edges.find((edge) => def.refs.every((id) => edge.face.has(id)));
    if (!edge || !vEq(point.position, vMid(edge.diagonal[0].position, edge.diagonal[1].position))) return undefined;
    return { point, base: edge.base, top: edge.top, diagonal: edge.diagonal };
  }

  function matchesNativePositions() {
    return rings.every((ring) =>
      ring.every((index) => {
        const record = nativePoints[index]!;
        const point = supplied.get(record.id)!;
        return point.name === record.name && vEq(point.position, built.points[index].position);
      }),
    );
  }

  return { byId, supplied, base, top, translation, centre, matchesNativePositions };
}
