/** Derived faces retain their owning body without adding anything to the document. */
import { tr } from '../i18n/messages';
import { vCross, vDot, vIsZero, vSub } from '../math/vec3';
import { radIsZero } from '../math/rad';
import type { FigureFace } from '../model/figure';
import { polyhedronCornerIds, resolvedPolyhedraOf, type ResolvedPolyhedron } from '../model/polyhedra';
import { canonicalFaceKey } from '../model/sceneObjects';
import { faceName, pointName } from '../model/sceneNames';
import type { Scene } from '../model/types';

export interface PolyhedronFaceSelection {
  kind: 'polyhedron-face';
  polyhedronId: string;
  ids: string[];
}
export function polyhedronFaceKey(owner: string, ids: readonly string[]): string {
  return JSON.stringify([owner, [...ids].sort()]);
}
export function selectedPolyhedronFace(
  scene: Scene,
  selection: PolyhedronFaceSelection,
  polyhedra: readonly ResolvedPolyhedron[] = resolvedPolyhedraOf(scene),
): FigureFace | null {
  if (!scene.polyhedra.some((body) => body.id === selection.polyhedronId)) return null;
  const body = polyhedra.find((body) => body.id === selection.polyhedronId);
  return body?.error === null ? (body.faces.find((face) => canonicalFaceKey(face.ids) === canonicalFaceKey(selection.ids)) ?? null) : null;
}
export function polyhedronFaceName(scene: Scene, selection: PolyhedronFaceSelection): string | null {
  const owner = scene.polyhedra.find((body) => body.id === selection.polyhedronId);
  return owner
    ? tr('грань {{0}} многогранника {{1}}', [faceName(scene, selection.ids), owner.refs.map((id) => pointName(scene, id)).join('')])
    : null;
}

export type FaceChoice = {
  selection: { kind: 'face'; ids: string[] } | PolyhedronFaceSelection;
  face: FigureFace;
  label: string;
};
/** Exact coplanarity exposes alternative owners even when two faces use different vertex ids. */
export function coplanarFaceChoices(
  scene: Scene,
  faces: readonly FigureFace[],
  polyhedra: readonly ResolvedPolyhedron[],
  selected: FigureFace,
  hiddenPolyhedra: ReadonlySet<string>,
): FaceChoice[] {
  const [a, b, c] = selected.positions;
  if (!a || !b || !c) return [];
  const normal = vCross(vSub(b, a), vSub(c, a));
  if (vIsZero(normal)) return [];
  const choices: FaceChoice[] = faces.map((face) => ({
    face,
    selection: { kind: 'face', ids: [...face.ids] },
    label: tr('грань {{0}} основной фигуры', [faceName(scene, face.ids)]),
  }));
  for (const body of polyhedra) {
    const owner = scene.polyhedra.find((stored) => stored.id === body.id);
    if (body.error !== null || !owner || hiddenPolyhedra.has(body.id)) continue;
    for (const face of body.faces) {
      const selection: PolyhedronFaceSelection = { kind: 'polyhedron-face', polyhedronId: body.id, ids: [...face.ids] };
      choices.push({ face, selection, label: polyhedronFaceName(scene, selection)! });
    }
  }
  return choices.filter(({ face }) => face.positions.every((point) => radIsZero(vDot(normal, vSub(point, a)))));
}

/** A bounded hull face is a base precisely when one true corner remains outside it. */
export function altitudeBase(
  faces: readonly FigureFace[],
  ids: readonly string[],
): { face: FigureFace; apex: string; refs: [string, string, string] } | null {
  const key = canonicalFaceKey(ids);
  const face = faces.find((candidate) => canonicalFaceKey(candidate.ids) === key);
  if (!face) return null;
  const base = polyhedronCornerIds([face]);
  const [a, b, c] = base;
  if (!a || !b || !c) return null;
  const remaining = [...polyhedronCornerIds(faces)].filter((id) => !base.has(id));
  return remaining.length === 1 ? { face, apex: remaining[0], refs: [a, b, c] } : null;
}
