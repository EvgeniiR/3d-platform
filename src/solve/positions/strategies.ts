/** Native supporting faces supply exclusion evidence; coordinate non-incidence supplies none. */
import { canonicalLine, compare, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { Cycle, FigureSource, LineRef, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine } from '../planning/metricDemands';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { PositionPlannerInput, PositionRecipe } from './types';

const lineKey = (line: LineRef) => stableKey(canonicalLine(line));
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const contained = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'line-in-plane', line, plane });
const direction = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line, plane });
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });

/** These source roles select requests for definition.box/prism; those rules still prove every pair. */
function nativeParallelGroups(figure: Extract<FigureSource, { kind: 'box' | 'regular-prism' }>): readonly (readonly LineRef[])[] {
  const b = figure.bottom,
    t = figure.top;
  const vertical = b.map((p, i) => canonicalLine([p, t[i]]));
  const groups: LineRef[][] = [vertical];
  if (figure.kind === 'box') {
    for (const [a, c, d, e] of [
      [0, 1, 3, 2],
      [0, 3, 1, 2],
    ])
      groups.push(
        [
          [b[a], b[c]],
          [b[d], b[e]],
          [t[a], t[c]],
          [t[d], t[e]],
        ].map((edge) => canonicalLine(edge as unknown as LineRef)),
      );
  } else {
    for (let i = 0; i < b.length; i++)
      groups.push([canonicalLine([b[i], b[(i + 1) % b.length]]), canonicalLine([t[i], t[(i + 1) % b.length]])]);
  }
  return groups;
}
function onLine(spine: MetricSpine, point: string, line: LineRef): void {
  spine.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line } });
}
function face(spine: MetricSpine, cycle: Cycle, plane: string, convex = false): void {
  // Native incidence has a cheaper definition reading; convexity is needed only for the two-direction criterion.
  for (const point of cycle) spine.membership(point, { kind: 'plane', plane });
  if (convex) spine.add({ kind: 'section.native-face', cycle, plane });
}
function inDirection(spine: MetricSpine, line: LineRef, plane: string): void {
  spine.add(
    { kind: 'incidence.line-in-plane', line, plane },
    line.map((p) => member(p, plane)),
  );
  spine.add({ kind: 'section.direction-contained', line, plane }, [contained(line, plane)]);
}
function transfer(spine: MetricSpine, line: LineRef, reference: LineRef, plane: string): void {
  inDirection(spine, reference, plane);
  spine.add({ kind: 'section.direction-transfer', line, reference, plane }, [parallel(line, reference), direction(reference, plane)]);
}
function outside(spine: MetricSpine, point: string, plane: string, cycle: Cycle): void {
  spine.add({ kind: 'position.native-outside', point, plane, face: cycle });
}

export function planPosition({ base, context, question, route }: PositionPlannerInput): readonly PositionRecipe[] {
  const figure = base.figure;
  if (context.method !== 'synthetic' || route || !base.admission || !figure || !['box', 'regular-prism'].includes(figure.kind)) return [];
  if (figure.kind !== 'box' && figure.kind !== 'regular-prism') return [];
  const groups = nativeParallelGroups(figure),
    faces = sectionNativeFaces(figure),
    spine = new MetricSpine(base);
  const faceFor = (plane: string) => {
    const triple = planeTriple(base, plane);
    return triple && faces.find((cycle) => triple.every((p) => cycle.includes(p)));
  };
  const counterparts = (line: LineRef) => groups.find((group) => group.some((edge) => lineKey(edge) === lineKey(line))) ?? [];
  const select = (line: LineRef, cycle: Cycle) => counterparts(line).find((edge) => edge.every((p) => cycle.includes(p)));
  const finish = (id: string) => {
    const recipe = spine.finish(id);
    return recipe ? [recipe] : [];
  };
  if (question.kind === 'prove-line-plane-parallel') {
    const cycle = faceFor(question.plane),
      line = canonicalLine(question.line);
    if (!cycle || line.some((p) => cycle.includes(p))) return [];
    const reference = select(line, cycle);
    if (!reference) return [];
    face(spine, cycle, question.plane);
    transfer(spine, line, reference, question.plane);
    onLine(spine, line[0], line);
    outside(spine, line[0], question.plane, cycle);
    spine.add({ kind: 'position.parallel-line-plane', line, plane: question.plane, witness: line[0] }, [
      direction(line, question.plane),
      { kind: 'on-line', point: line[0], line },
      { kind: 'not-in-plane', point: line[0], plane: question.plane },
    ]);
    return finish('position.native-line-plane');
  }
  if (question.kind === 'prove-planes-parallel') {
    const first = faceFor(question.first),
      second = faceFor(question.second);
    if (!first || !second || first.some((p) => second.includes(p))) return [];
    const choices = first.map((point, at) => canonicalLine([point, first[(at + 1) % first.length]]));
    for (let i = 0; i < choices.length; i++) {
      const one = choices[i],
        two = choices[(i + 1) % choices.length],
        refOne = select(one, second),
        refTwo = select(two, second);
      if (!refOne || !refTwo) continue;
      const triangle = first.filter((p) => one.includes(p) || two.includes(p)) as unknown as Triple;
      const directions = [one, two].sort((a, b) => compare(lineKey(a), lineKey(b))) as unknown as readonly [LineRef, LineRef];
      face(spine, first, question.first, true);
      face(spine, second, question.second);
      spine.add({ kind: 'section.noncollinear', triangle, cycle: first }, [{ kind: 'convex-polygon', cycle: first }]);
      // Binding orientation follows the producer's triangle, while fact identity is unoriented.
      const sides: LineRef[] = [
        [triangle[0], triangle[1]],
        [triangle[0], triangle[2]],
        [triangle[1], triangle[2]],
      ];
      const pair = sides.filter((edge) => lineKey(edge) === lineKey(one) || lineKey(edge) === lineKey(two));
      spine.add({ kind: 'section.nonparallel', first: pair[0], second: pair[1], triangle }, [{ kind: 'noncollinear', triangle }]);
      for (const [line, reference] of [
        [one, refOne],
        [two, refTwo],
      ]) {
        inDirection(spine, line, question.first);
        transfer(spine, line, reference, question.second);
      }
      spine.add({ kind: 'position.plane-directions', first: question.first, second: question.second, directions }, [
        ...directions.flatMap((line) => [direction(line, question.first), direction(line, question.second)]),
        { kind: 'not-parallel-directions', first: one, second: two },
      ]);
      const witness = first[0];
      outside(spine, witness, question.second, second);
      spine.add({ kind: 'position.parallel-planes', first: question.first, second: question.second, witness }, [
        { kind: 'parallel-plane-directions', first: question.first, second: question.second },
        member(witness, question.first),
        { kind: 'not-in-plane', point: witness, plane: question.second },
      ]);
      return finish('position.native-planes');
    }
    return [];
  }
  if (question.kind === 'prove-lines-skew') return [];
  const first = canonicalLine(question.first),
    second = canonicalLine(question.second);
  if (lineKey(first) === lineKey(second) || !counterparts(first).some((edge) => lineKey(edge) === lineKey(second))) return [];
  const cycle = faces.find((cycle) => second.every((p) => cycle.includes(p)) && first.some((p) => !cycle.includes(p)));
  if (!cycle) return [];
  const witness = first.find((p) => !cycle.includes(p))!,
    plane = spine.carrier([cycle[0], cycle[1], cycle[2]]);
  face(spine, cycle, plane);
  onLine(spine, witness, first);
  spine.add(
    { kind: 'incidence.line-in-plane', line: second, plane },
    second.map((p) => member(p, plane)),
  );
  outside(spine, witness, plane, cycle);
  spine.add({ kind: 'position.parallel-lines', first, second, witness: { kind: 'outside-plane', point: witness, plane } }, [
    parallel(first, second),
    { kind: 'on-line', point: witness, line: first },
    contained(second, plane),
    { kind: 'not-in-plane', point: witness, plane },
  ]);
  return finish('position.native-lines');
}
