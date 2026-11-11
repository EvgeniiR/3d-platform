import { CoordinateOperations } from './coordinateOperations';
/** The coordinate method for the ratio of the volumes of two bodies: each volume by the coordinate argument over its own faces. */
import { tr } from '../i18n/messages';
import { escapeName, radToTex } from '../math/format';
import { RAD_ONE, radDiv, radSub } from '../math/rad';
import { vEq } from '../math/vec3';
import { coordinateVolumePartition } from './coordinateVolumePartition';
import { coordinateSteps } from './constructedPoints';
import { prepareAffineCoordinates } from './affineCoordinates';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { abbreviatedName, factorTex } from './helpers';
import { solvePolyhedronMeasure } from './polyhedronMeasureSteps';
import type { V3 } from '../math/vec3';
import { FIGURE_TARGET, type Cue, type Pt, type SolutionStep, type SolveInput, type SolveOutcome } from './types';

interface Body {
  readonly id: string;
  readonly faces: readonly (readonly V3[])[];
  /** The plain name of the body in a heading. */
  readonly name: string;
  /** The volume symbol of the body: V with its vertices as an index. */
  readonly volumeTex: string;
  readonly sourcePoints?: readonly Pt[] | null;
}

/** The body a ratio field names: the figure itself or a polyhedron on chosen points, or the sentence that says why there is none. */
function bodyOf(input: SolveInput, id: string): Body | string {
  if (id === FIGURE_TARGET) {
    const name = tr('основной многогранник');
    return { id, faces: input.faces ?? [], name, volumeTex: `V_{\\text{${tr('фигуры')}}}` };
  }
  const found = input.polyhedra?.find((candidate) => candidate.id === id);
  if (!found) return tr('Выбранный многогранник больше не существует');
  if (found.error !== null) return found.error;
  const letters = found.refs.map((ref) => escapeName(input.allPoints?.find((point) => point.id === ref)?.name ?? ref));
  const sourcePoints = found.refs.map((ref) => input.allPoints?.find((point) => point.id === ref));
  return {
    id,
    faces: found.faces,
    name: found.name,
    volumeTex: `V_{${abbreviatedName(letters)}}`,
    sourcePoints: sourcePoints.every((p) => p) ? (sourcePoints as Pt[]) : null,
  };
}

/** The steps of the second body that the first body's steps do not already hold: shared frame and points are written once. */
function combine(first: readonly SolutionStep[], second: readonly SolutionStep[]): SolutionStep[] {
  const merged = first.map((step) => ({ ...step, lines: [...step.lines] }));
  for (const step of second) {
    const same = merged.find((candidate) => candidate.id === step.id);
    if (!same) merged.push({ ...step, lines: [...step.lines] });
    else same.lines.push(...step.lines.filter((line) => !same.lines.includes(line)));
  }
  return merged;
}

export function solveVolumeRatio(input: SolveInput): SolveOutcome {
  const targets = (['numerator', 'denominator'] as const).map((key) => input.targetSlots?.[key]);
  if (!targets[0] || !targets[1]) return { ok: false, error: tr('Выберите оба тела, объёмы которых сравниваются') };
  const bodies = targets.map((id) => bodyOf(input, id!));
  const refusal = bodies.find((body) => typeof body === 'string');
  if (typeof refusal === 'string') return { ok: false, error: refusal };
  const [numerator, denominator] = bodies as Body[];
  const same = numerator.id === denominator.id;
  const operations = new CoordinateOperations(input);
  const verticesOf = (body: Body) =>
    body.sourcePoints ??
    body.faces
      .flat()
      .filter((p, i, all) => all.findIndex((q) => vEq(p, q)) === i)
      .map((position) => input.allPoints?.find((p) => vEq(p.position, position)));
  const vertices = [verticesOf(numerator), verticesOf(denominator)];
  const partition =
    !same && vertices.every((points) => points.every((p) => p))
      ? coordinateVolumePartition(vertices[0] as Pt[], vertices[1] as Pt[])
      : null;
  if (partition) {
    const checked = operations.volumePartition(partition, 'volume-determinant-ratio');
    const [apex, ...ends] = checked.whole;
    const name = (p: Pt) => escapeName(p.name);
    const arrow = (p: Pt) => `\\overrightarrow{${name(apex)}${name(p)}}`;
    const whole = `V_{${checked.whole.map(name).join('')}}`;
    const small = `V_{${checked.small.map(name).join('')}}`;
    const remainder = `V_{${abbreviatedName(checked.remainder.map(name))}}`;
    const smallFirst = vertices[0].some((p) => p?.id === apex.id);
    const weight = smallFirst ? checked.fraction : radSub(RAD_ONE, checked.fraction);
    const other = smallFirst ? radSub(RAD_ONE, checked.fraction) : checked.fraction;
    const ratio = radDiv(weight, other)!;
    const quotient = `\\dfrac{${numerator.volumeTex}}{${denominator.volumeTex}}=${radToTex(ratio)}`;
    const cues: Cue[] = [
      { kind: 'body', id: numerator.id, color: 'a' },
      { kind: 'body', id: denominator.id, color: 'b' },
    ];
    const affine = prepareAffineCoordinates(input, [...checked.whole, ...checked.cut]);
    return {
      ok: true,
      solution: {
        coordinateOperations: operations.evidence(),
        ...(affine ? { coordinateFrame: 'affine' as const } : {}),
        question: tr('Отношение объёмов'),
        steps: [
          ...(affine?.steps() ?? coordinateSteps(input, [...checked.whole, ...checked.cut])),
          {
            id: 'volume-determinant-ratio',
            title: tr('Отношение определителей'),
            lines: [
              ...checked.cut.map((p, i) => `${arrow(p)}=${factorTex(checked.shares[i])}\\,${arrow(ends[i])}`),
              `\\Delta=\\det(${ends.map(arrow).join(',')})`,
              `\\delta=\\det(${checked.cut.map(arrow).join(',')})`,
              `\\delta=${checked.shares.map(factorTex).join('\\cdot')}\\,\\Delta`,
              `\\dfrac{${small}}{${whole}}=\\dfrac{|\\delta|}{|\\Delta|}=${radToTex(checked.fraction)}`,
            ],
            note: tr(
              'В одном и том же базисе объёмы тетраэдров пропорциональны модулям определителей трёх векторов из общей вершины. Из столбцов малого определителя выносим доли рёбер. Общий определитель и множитель, зависящий от базиса, сокращаются.',
            ),
            cues,
          },
          {
            id: 'volume-ratio',
            title: tr('Отношение объёмов'),
            lines: [
              `${remainder}=${whole}-${small}`,
              `${numerator.volumeTex}:${denominator.volumeTex}=${radToTex(weight)}:${radToTex(other)}`,
              quotient,
            ],
            note: tr(
              'Внутренние точки трёх рёбер, выходящих из одной вершины, отсекают тетраэдр при этой вершине. Два выпуклых тела заполняют исходный тетраэдр без наложений; доля остатка равна единице минус найденная доля. Сохраняем порядок тел в отношении.',
            ),
            cues,
          },
        ],
        answerTex: quotient,
        cues,
        warnings: [],
      },
    };
  }
  const measured = (same ? [numerator] : [numerator, denominator]).map((body, index) => ({
    body,
    outcome: solvePolyhedronMeasure(
      { ...input, faces: body.faces.map((face) => [...face]), surfaceError: null },
      'volume',
      operations,
      index === 0 ? '-numerator' : '-denominator',
      body.sourcePoints,
    ),
  }));
  for (const { outcome } of measured) if (!outcome.ok) return outcome;
  const [first, second] = measured.map(({ outcome }) => (outcome.ok ? outcome.solution : null)!);
  const [vNumerator, vDenominator] = (same ? [numerator, numerator] : [numerator, denominator]).map(
    (body) => measuresOfPolyhedron(body.faces)!.volume,
  );
  const ratio = same ? null : radDiv(vNumerator, vDenominator);
  if (!same && ratio === null) return { ok: false, error: tr('Отношение объёмов этих тел не записывается точным числом') };

  // The steps that measure one body keep their own identity: `-numerator` and `-denominator` tell two bodies' volume steps apart.
  const own = (solution: typeof first, body: Body): SolutionStep[] =>
    solution.steps.map((step) => (step.id.startsWith('polyhedron-') ? { ...step, title: `${body.name}: ${step.title}` } : step));
  const stepsOf = same ? own(first, numerator) : combine(own(first, numerator), own(second, denominator));
  // Shared steps (frame, vertices) come first, then each body's volume steps in its own order.
  const shared = stepsOf.filter((step) => !step.id.startsWith('polyhedron-'));
  const volumeSteps = stepsOf.filter((step) => step.id.startsWith('polyhedron-'));
  const cues: Cue[] = same
    ? [{ kind: 'body', id: numerator.id, color: 'result' }]
    : [
        { kind: 'body', id: numerator.id, color: 'a' },
        { kind: 'body', id: denominator.id, color: 'b' },
      ];
  const quotient = same
    ? `\\dfrac{${numerator.volumeTex}}{${numerator.volumeTex}}=1`
    : `\\dfrac{${numerator.volumeTex}}{${denominator.volumeTex}}=${radToTex(ratio!)}`;
  const last: SolutionStep = {
    id: 'volume-ratio',
    title: tr('Отношение объёмов'),
    lines: same
      ? [quotient]
      : [`\\dfrac{${numerator.volumeTex}}{${denominator.volumeTex}}=${radToTex(vNumerator)}:${radToTex(vDenominator)}`, quotient],
    note: same
      ? tr('Тело названо дважды, поэтому отношение его объёма к самому себе равно единице.')
      : tr('Подставляем найденные объёмы и сокращаем дробь.'),
    cues,
  };
  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: tr('Отношение объёмов'),
      steps: [...shared, ...volumeSteps, last],
      answerTex: quotient,
      cues,
      warnings: [],
    },
  };
}
