import { tr } from '../i18n/messages';
import { displayName, escapeName } from '../math/format';
import { vEq, vParallel, vSub } from '../math/vec3';
import { constructedPlaneSlot, planeOfSlot } from './givenPlane';
import { segmentCue } from './tracePrimitives';

import type { Cue, Pt, SolutionStep, SolveOutcome, TaskKind, SolveInput } from './types';

/**
 * Incidence before dispatch.
 *
 * A task can be degenerate in the statement itself: the line is given by two of the points that
 * define the plane, the point is one of the points that define the line, two lines are given
 * through a common point. The answer is then defined (0° or 0), and every method would have to
 * argue the general case through a configuration where its own construction collapses — a
 * segment `CC`, a vector `BB`, a perpendicular of length zero. The question is decided once,
 * here, for every method, and the answer is one step that says the incidence in words.
 *
 * Only an *evident* incidence is decided: a point the statement itself names as one of the
 * defining points. A membership that needs a proof (a vertex that happens to lie in a face
 * plane, a line parallel to a plane) stays with each method, which states it where it argues.
 * The answers are the ones the methods printed for these data before, word for word.
 */

const samePoint = (p: Pt, q: Pt): boolean => p.id === q.id || vEq(p.position, q.position);

const name = (points: readonly Pt[]): string => points.map((point) => displayName(point.name)).join('');
const tex = (points: readonly Pt[]): string => points.map((point) => escapeName(point.name)).join('');

function answered(step: SolutionStep, answerTex: string, cues: Cue[]): SolveOutcome {
  // The question is the preparation's (`solutionQuestion`), as for every other outcome.
  return { ok: true, solution: { question: '', steps: [step], answerTex, cues, warnings: [] } };
}

/** The solution of a task whose answer the statement's own incidence fixes, or `null` when it fixes none. */
export function incidenceOutcome(kind: TaskKind, input: SolveInput): SolveOutcome | null {
  switch (kind) {
    case 'angle-line-plane': {
      const [first, second] = input.slots.line ?? [];
      const given = planeOfSlot(input, 'plane');
      if (!first || !second || typeof given === 'string' || constructedPlaneSlot(input, 'plane')) return null;
      const on = (point: Pt): boolean => given.through.some((q) => samePoint(q, point));
      if (!on(first) || !on(second)) return null;
      const line = name([first, second]);
      const cues: Cue[] = [
        { kind: 'plane', plane: given.plane, outline: given.through.map((p) => p.position), label: given.name.display, color: 'b' },
        segmentCue(first, second, 'a'),
        // The line is its own projection: the rays of the angle coincide.
        { kind: 'angle', at: first.position, toward1: second.position, toward2: second.position, color: 'result', label: 'φ' },
      ];
      const step: SolutionStep = {
        id: 'incidence-line-in-plane',
        title: tr('Прямая {{0}} лежит в плоскости {{1}}', [line, given.name.display]),
        lines: [`${tex([first])},${tex([second])}\\in(${given.name.tex})`, '\\varphi=0^\\circ'],
        note: tr(
          'Точки {{0}} и {{1}} — среди точек, которые задают плоскость {{2}}, поэтому прямая {{3}} лежит в этой плоскости, и угол между ними равен 0°.',
          [displayName(first.name), displayName(second.name), given.name.display, line],
        ),
        cues,
      };
      return answered(step, '\\varphi = 0^\\circ', cues);
    }
    case 'distance-point-plane': {
      const [point] = input.slots.point ?? [];
      const given = planeOfSlot(input, 'plane');
      if (!point || typeof given === 'string' || constructedPlaneSlot(input, 'plane')) return null;
      if (!given.through.some((q) => samePoint(q, point))) return null;
      const cues: Cue[] = [
        { kind: 'plane', plane: given.plane, outline: given.through.map((p) => p.position), label: given.name.display, color: 'b' },
        { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
      ];
      const step: SolutionStep = {
        id: 'incidence-point-in-plane',
        title: tr('Точка {{0}} лежит в плоскости {{1}}', [displayName(point.name), given.name.display]),
        lines: [`${tex([point])}\\in(${given.name.tex})`, 'd=0'],
        note: tr(
          'Точка {{0}} — одна из точек, которые задают плоскость {{1}}, поэтому лежит в ней, и расстояние от точки до плоскости равно 0.',
          [displayName(point.name), given.name.display],
        ),
        cues,
      };
      return answered(step, 'd = 0', cues);
    }
    case 'distance-point-line': {
      const [point] = input.slots.point ?? [];
      const line = input.slots.line ?? [];
      if (!point || line.length !== 2 || !line.some((q) => samePoint(q, point))) return null;
      const cues: Cue[] = [
        segmentCue(line[0], line[1], 'b'),
        { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
      ];
      const step: SolutionStep = {
        id: 'incidence-point-on-line',
        title: tr('Точка {{0}} лежит на прямой {{1}}', [displayName(point.name), name(line)]),
        lines: [`${tex([point])}\\in ${tex(line)}`, 'd=0'],
        note: tr(
          'Точка {{0}} — одна из точек, которые задают прямую {{1}}, поэтому лежит на ней, и расстояние от точки до прямой равно 0.',
          [displayName(point.name), name(line)],
        ),
        cues,
      };
      return answered(step, 'd = 0', cues);
    }
    case 'distance-skew-lines': {
      const first = input.slots.l1 ?? [];
      const second = input.slots.l2 ?? [];
      if (first.length !== 2 || second.length !== 2) return null;
      const shared = first.find((p) => second.some((q) => samePoint(p, q)));
      if (!shared) return null;
      // Two lines with a common point and the same direction are one line.
      const coincide = vParallel(vSub(first[1].position, first[0].position), vSub(second[1].position, second[0].position));
      const cues: Cue[] = [
        segmentCue(first[0], first[1], 'a'),
        segmentCue(second[0], second[1], 'b'),
        { kind: 'point', at: shared.position, label: displayName(shared.name), color: 'result' },
      ];
      const step: SolutionStep = {
        id: 'incidence-common-point',
        title: tr('Прямые {{0}} и {{1}} имеют общую точку {{2}}', [name(first), name(second), displayName(shared.name)]),
        lines: [`${tex([shared])}\\in ${tex(first)},\\quad ${tex([shared])}\\in ${tex(second)}`, 'd=0'],
        note: coincide
          ? tr('Прямые {{0}} и {{1}} имеют общую точку {{2}} и одно направление, поэтому совпадают, и расстояние между ними равно 0.', [
              name(first),
              name(second),
              displayName(shared.name),
            ])
          : tr('Прямые {{0}} и {{1}} имеют общую точку {{2}}, поэтому пересекаются, и расстояние между ними равно 0.', [
              name(first),
              name(second),
              displayName(shared.name),
            ]),
        cues,
      };
      return answered(step, 'd = 0', cues);
    }
    default:
      return null;
  }
}
