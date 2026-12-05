import { RAD_ONE, radCmp, radEq, radSign, radSub } from '../math/rad';
import { vAdd, vEq, vScale, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { authoredDivision, checkedFigureSource, selectedDefinitionClosure } from './rules/figureSources';
import type { Pt, SolveInput } from './types';

/** Read the same interior division on each pair of corresponding native triangular base edges. */
export function prismBaseDivisions(input: SolveInput, points: readonly Pt[]) {
  const { scene } = input;
  if (!scene || points.length !== 6) return null;
  const source = checkedFigureSource(scene);
  if (source?.kind !== 'regular-prism' || source.bottom.length !== 3) return null;
  const closure = selectedDefinitionClosure(
    scene,
    points.map(({ id }) => id),
  );
  if (!closure) return null;

  const resolved = resolveScene(scene);
  const native = (id: string) => {
    const point = input.allPoints?.find((candidate) => candidate.id === id);
    const position = resolved.byId.get(id)?.position;
    return point && position && vEq(point.position, position) ? point : null;
  };
  const lower = source.bottom.map(native);
  const upper = source.top.map(native);
  if (!lower.every((point): point is Pt => !!point) || !upper.every((point): point is Pt => !!point)) return null;
  const [a] = lower;
  const [aTop] = upper;
  const shift = vSub(aTop.position, a.position);
  if (!lower.every((point, index) => vEq(vAdd(point.position, shift), upper[index].position))) return null;

  const divisions = points.flatMap((point) => {
    const division = authoredDivision(scene, closure, point.id);
    const position = resolved.byId.get(point.id)?.position;
    return division && position && vEq(point.position, position) ? [{ point, ...division }] : [];
  });
  const onEdge = (from: Pt, to: Pt) => {
    const matches = divisions.filter(({ a, b }) => (a === from.id && b === to.id) || (b === from.id && a === to.id));
    if (matches.length !== 1) return null;
    const [division] = matches;
    const share = division.a === from.id ? division.t : radSub(RAD_ONE, division.t);
    const position = vAdd(from.position, vScale(vSub(to.position, from.position), share));
    return radSign(share) > 0 && radCmp(share, RAD_ONE) < 0 && vEq(division.point.position, position)
      ? { point: division.point, share }
      : null;
  };
  const pairs = lower.map((from, at) => {
    const next = (at + 1) % 3;
    const base = onEdge(from, lower[next]);
    const top = onEdge(upper[at], upper[next]);
    return base && top && radEq(base.share, top.share) && vEq(shift, vSub(top.point.position, base.point.position)) ? { base, top } : null;
  });
  if (!pairs.every((pair): pair is NonNullable<typeof pair> => !!pair)) return null;
  return { source, lower, upper, pairs, shift };
}
