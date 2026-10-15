import { tr } from '../i18n/messages';
import { displayName, valueInContextTex } from '../math/format';
import { type Rad, radAbs, radEq, radFromInt, radIsZero, radSign, radSub, RAD_ONE } from '../math/rad';
import { vAdd, vCross, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { SchoolProofError } from './schoolProofError';
import { combineSteps, divisionTitle, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { type Cue, type Pt, type SolutionStep } from './types';
import type { SchoolProof } from './schoolProof';
import { HALF } from './schoolProofState';

/**
 * Points that divide a segment in a given ratio: registering one (with the step that says where it lies),
 * building one, and moving a point by a translation.
 */

/**
 * Record where a point lies, and write the step that says so.
 *
 * `role` replaces the generic title where the construction has a name of its own — the
 * centre of a regular base, the intersection of medians, the foot of a perpendicular the
 * figure itself defines. `stated` is the other direction: a step the caller has already
 * written states this same position while doing something else, so it becomes the point's
 * definition and the bare construction step is dropped rather than repeated under a
 * second title.
 */
export type DivisionArgs = [
  point: Pt,
  a: Pt,
  b: Pt,
  t: Rad,
  role?: string,
  premises?: SolutionStep[],
  stated?: SolutionStep,
  fromStatement?: boolean,
  wording?: string,
];
export function registerDivision(
  proof: SchoolProof,
  ...[point, a, b, t, role, premises = [], stated, fromStatement = false, wording]: DivisionArgs
): void {
  if (point.id === a.id || point.id === b.id) return;
  const first = proof.canonicalPoint(a),
    second = proof.canonicalPoint(b);
  const endpoint = radIsZero(t) ? first : radEq(t, RAD_ONE) ? second : null;
  const coincident = first.point.id === second.point.id;
  if (endpoint || coincident) {
    const target = (endpoint ?? first).point;
    const firstSteps = combineSteps(
      first.steps,
      proof.state.divisions.get(first.point.id)?.steps ?? [],
      proof.state.centerDefinitions.get(first.point.id) ?? [],
    );
    const secondSteps = combineSteps(
      second.steps,
      proof.state.divisions.get(second.point.id)?.steps ?? [],
      proof.state.centerDefinitions.get(second.point.id) ?? [],
    );
    const prerequisites = endpoint === first ? firstSteps : endpoint === second ? secondSteps : combineSteps(firstSteps, secondSteps);
    const step = proof.step(
      tr('Совпадающие точки'),
      [`${texPoint(point)}=${texPoint(target)}`],
      tr('Заданная доля или совпадение концов отрезка определяет ту же точку.'),
      [{ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }],
    );
    proof.state.aliases.set(point.id, { point: target, steps: combineSteps(prerequisites, premises, [step]) });
    return;
  }
  // Coincident coordinates certify a degeneracy, never an equality premise.
  // Keep this local construction unproved unless its endpoints have a semantic
  // equality witness; unrelated supported tasks must remain available.
  if (vEq(a.position, b.position)) return;
  if (!vEq(point.position, vAdd(a.position, vScale(vSub(b.position, a.position), t))))
    throw new SchoolProofError(tr('Деление отрезка не подтверждено точной моделью.'));
  const existing = proof.state.divisions.get(point.id);
  if (existing) {
    if (
      (existing.a.id === a.id && existing.b.id === b.id && radEq(existing.t, t)) ||
      (existing.a.id === b.id && existing.b.id === a.id && radEq(existing.t, radSub(RAD_ONE, t)))
    ) {
      const built = stated && proof.state.construction.get(point.id);
      if (built) proof.state.construction.delete(point.id);
      existing.steps = combineSteps(premises, built ? existing.steps.filter((step) => step.id !== built.id) : existing.steps);
    } else {
      const alternatives = proof.state.alternatives.get(point.id) ?? [];
      if (!alternatives.some((d) => d.a.id === a.id && d.b.id === b.id && radEq(d.t, t)))
        proof.state.alternatives.set(point.id, [...alternatives, { a, b, t, steps: premises }]);
    }
    return;
  }
  const lines = [`${texSegment(a, point)}=${valueInContextTex(radAbs(t), 'factor')}\\,${texSegment(a, b)}`];
  const step = proof.step(
    role ?? divisionTitle(a, b, t),
    lines,
    wording ??
      (radEq(t, HALF)
        ? tr('{{0}} — середина {{1}}{{2}}: она делит отрезок на две равные части.', [
            displayName(point.name),
            displayName(a.name),
            displayName(b.name),
          ])
        : radSign(t) < 0
          ? tr(
              'Точка {{0}} лежит на прямой {{1}}{{2}} по другую сторону от {{1}}, чем {{2}}, поэтому {{1}} лежит между {{0}} и {{2}}. Отношение {{1}}{{0}} : {{1}}{{2}} записано в равенстве.',
              [displayName(point.name), displayName(a.name), displayName(b.name)],
            )
          : radSign(radSub(t, RAD_ONE)) > 0
            ? tr(
                'Точка {{0}} лежит на луче {{1}}{{2}}, и {{1}}{{0}} больше {{1}}{{2}}, поэтому {{0}} лежит за точкой {{2}}, то есть {{2}} между {{1}} и {{0}}. Отношение {{1}}{{0}} : {{1}}{{2}} записано в равенстве.',
                [displayName(point.name), displayName(a.name), displayName(b.name)],
              )
            : tr('Точка {{0}} лежит на отрезке {{1}}{{2}}. Отношение {{1}}{{0}} : {{1}}{{2}} записано в равенстве.', [
                displayName(point.name),
                displayName(a.name),
                displayName(b.name),
              ])),
    [
      segmentCue(a, b),
      ...(radEq(t, HALF) ? [] : [segmentCue(a, point, 'result')]),
      { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
    ],
    { defines: point, stated: fromStatement },
  );
  if (fromStatement) proof.state.givenPoints.add(point.id);
  proof.state.divisions.set(point.id, {
    a,
    b,
    t,
    steps: combineSteps(
      first.steps,
      second.steps,
      proof.state.divisions.get(first.point.id)?.steps ?? [],
      proof.state.divisions.get(second.point.id)?.steps ?? [],
      premises,
      [step],
    ),
  });
}

export function divide(proof: SchoolProof, a: Pt, b: Pt, t: Rad, preferred = 'M', premises: SolutionStep[] = []): Pt {
  if (radIsZero(t) || a.id === b.id) return a;
  if (radEq(t, RAD_ONE)) return b;
  const existing = proof.state.points.find((point) => {
    const d = proof.state.divisions.get(point.id);
    return (
      d && ((d.a.id === a.id && d.b.id === b.id && radEq(d.t, t)) || (d.a.id === b.id && d.b.id === a.id && radEq(d.t, radSub(RAD_ONE, t))))
    );
  });
  if (existing) return existing;
  const point = proof.addPoint(vAdd(a.position, vScale(vSub(b.position, a.position), t)), preferred);
  registerDivision(proof, point, a, b, t, undefined, premises);
  const built = proof.state.divisions.get(point.id)?.steps.at(-1);
  if (built?.defines === displayName(point.name)) proof.state.construction.set(point.id, built);
  return point;
}

export function translate(proof: SchoolProof, point: Pt, from: Pt, to: Pt, preferred = 'K'): Pt {
  if (vEq(from.position, to.position)) return point;
  if (point.id === from.id) return to;
  if ([point, from, to].every((p) => proof.nativeIds.has(p.id))) {
    const existing = proof.state.points.find(
      (p) => proof.nativeIds.has(p.id) && vEq(p.position, vAdd(point.position, vSub(to.position, from.position))),
    );
    if (existing) return existing;
  }
  const middle = divide(proof, point, to, HALF, 'M');
  return divide(proof, from, middle, radFromInt(2), preferred);
}

export function translationStep(proof: SchoolProof, point: Pt, from: Pt, to: Pt, target: Pt): SolutionStep[] {
  if (point.id === from.id || from.id === to.id) return [];
  const midpoint = vMid(point.position, to.position);
  const other = vMid(from.position, target.position);
  if (!vEq(midpoint, other)) throw new SchoolProofError(tr('Параллельный перенос отрезка не подтвердился.'));
  if ([point, from, to, target].every((p) => proof.nativeIds.has(p.id)))
    return [
      proof.step(
        tr('Переносим прямую через вершину фигуры'),
        [`${texSegment(point, target)}\\parallel ${texSegment(from, to)},\\qquad ${texSegment(point, target)}=${texSegment(from, to)}`],
        proof.templateId === 'cube' || proof.templateId === 'box'
          ? tr(
              'В прямоугольном параллелепипеде соответствующие рёбра и диагонали равных параллельных граней параллельны и равны. Выбираем такой отрезок через нужную вершину.',
            )
          : proof.templateId === 'prism'
            ? tr(
                'Основания правильной призмы равны и параллельны, боковые грани — прямоугольники. Соответствующие отрезки этих граней параллельны и равны.',
              )
            : tr('Симметрия правильного многоугольника даёт равные параллельные отрезки через выбранные вершины.'),
        [segmentCue(from, to, 'b'), segmentCue(point, target, 'b')],
      ),
    ];
  const collinear = vIsZero(vCross(vSub(point.position, from.position), vSub(to.position, from.position)));
  /*
   * The step draws the parallelogram it argues from.
   *
   * Its whole content is a construction — two diagonals cut each other in half, so the
   * quadrilateral is a parallelogram and its opposite sides are equal and parallel — and
   * the drawing carried two segments lying apart in space, with neither diagonal, neither
   * remaining side and not the common midpoint on it. The class was asked to take the
   * figure on trust in the one step whose value is that it does not have to.
   */
  const centre = proof.divisionOf(target);
  const middlePoint = centre && vEq(centre.b.position, midpoint) ? centre.b : null;
  const parallelogram: Cue[] = collinear
    ? []
    : [
        { kind: 'polygon', points: [point, target, to, from].map((p) => p.position), color: 'aux' },
        segmentCue(point, to),
        segmentCue(from, target),
        segmentCue(point, from),
        segmentCue(to, target),
        ...(middlePoint
          ? [{ kind: 'point' as const, at: middlePoint.position, label: displayName(middlePoint.name), color: 'aux' as const }]
          : []),
      ];
  const step = proof.step(
    collinear
      ? tr('Перенос {{0}} на одной прямой', [segmentTitle(point, target)])
      : tr('Параллельный перенос {{0}} в {{1}}', [segmentTitle(from, to), segmentTitle(point, target)]),
    [
      collinear
        ? `${[point, target, from, to].map(texPoint).join(',')}\\in\\ell,\\qquad ${texSegment(point, target)}=${texSegment(from, to)}`
        : `${texSegment(point, target)}\\parallel ${texSegment(from, to)},\\qquad ${texSegment(point, target)}=${texSegment(from, to)}`,
    ],
    collinear
      ? tr('Откладываем на той же прямой от конца отрезка ещё один, равный исходному, в том же направлении.')
      : tr(
          'Соединяем середину одной диагонали с противоположной вершиной и продолжаем на равную длину. Диагонали четырёхугольника {{0}} делятся пополам, значит, это параллелограмм; его противоположные стороны равны и параллельны.',
          [[point, target, to, from].map((p) => displayName(p.name)).join('')],
        ),
    [...parallelogram, segmentCue(from, to, 'b'), segmentCue(point, target, 'b')],
  );
  const steps = combineSteps(proof.divisionOf(target)?.steps ?? [], [step]);
  proof.state.transferredLengths.set(proof.key(point, target), { a: from, b: to, steps });
  proof.state.transferredLengths.set(proof.key(target, to), { a: point, b: from, steps });
  return steps;
}
