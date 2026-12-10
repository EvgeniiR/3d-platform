/** The coordinate method for the volume and the surface of a solid and for the kind of a polyhedron on points. */
import { tr } from '../i18n/messages';

import { measuresOfSolid } from '../model/solidMeasures';
import { givenConeSlant, roundDimensionEvidence } from './roundDimensions';
import { bodyGenitiveName } from '../tasks/bodyStatement';
import { pointOnRim, pointOnSphereAngle } from '../model/bodySurface';
import { RAD_ZERO } from '../math/rad';
import { radToTex, rootValue, piValue, piValueTex, rootSumValue, type RootValue } from '../math/format';
import { rat } from '../math/rational';
import { productSubstitutionTex, signedSumTex, substitutedTerm } from './helpers';
import {
  FIGURE_TARGET,
  isPolyhedronId,
  type Cue,
  type CueColor,
  type Pt,
  type SolutionStep,
  type SolveInput,
  type SolveOutcome,
} from './types';
import { coordinateSteps } from './constructedPoints';
import { roundMeasureResult } from './roundMeasureResult';
import { solveFrustumMeasure } from './frustumMeasure';
import { solvePolyhedronMeasure } from './polyhedronMeasureSteps';
import { namedPolyhedronKind, polyhedronPoints } from './polyhedronKind';
import { midpointOctahedronProof } from './midpointPolyhedron';
import { coordinatePrismDivisionKind } from './coordinatePrismDivisionKind';

// The one reader of a plane field for every method; it lives beside `givenPlane`.

export function solveSolidMeasure(input: SolveInput, requested: 'volume' | 'surface'): SolveOutcome {
  const task = requested === 'volume' ? 'solid-volume' : 'solid-surface-area';
  // The same two task kinds measure either the polyhedron or a round body. The field
  // holds `figure` for the polyhedron, exactly as the section task's target does, and an
  // empty field means the polyhedron too — that is what a figure scene starts with.
  const target = input.targets?.[task] ?? FIGURE_TARGET;
  if (target === FIGURE_TARGET) return solvePolyhedronMeasure(input, requested);
  if (isPolyhedronId(target)) {
    // A polyhedron on chosen points is measured exactly as the figure is: the same argument over its own faces.
    const found = polyhedronOf(input, target);
    if (typeof found === 'string') return { ok: false, error: found };
    const points = found.refs.map((id) => input.allPoints?.find((point) => point.id === id));
    return solvePolyhedronMeasure(
      { ...input, faces: found.faces, surfaceError: null },
      requested,
      undefined,
      '',
      points.every((p) => p) ? (points as Pt[]) : null,
    );
  }
  const body = input.bodies?.find((candidate) => candidate.id === target);
  if (!body) return { ok: false, error: tr('Выбранное тело больше не существует или не вычисляется') };
  if (body.geometry.kind === 'frustum') return solveFrustumMeasure(input, { ...body, geometry: body.geometry }, requested);
  const options = input.solidMeasure;
  const lateral = options?.surface === 'lateral';
  const measures = measuresOfSolid(body.geometry, options?.surface);
  const radius = rootValue(measures.radiusSq);
  const definition = input.scene?.bodies.find((candidate) => candidate.id === body.id);
  const kind = body.geometry.kind;
  /*
   * Only the dimensions the formula consumes are established, and only when they are not
   * already a given. A cone's total surface is πr(r+l): when the slant height is the given
   * (`l=5` beside the diameter), deriving the height from it would be a step the final
   * formula never reads. A dimension the statement already fixes is not restated either; the
   * formula's own substitution shows it.
   */
  const needsSlant = kind === 'cone' && requested === 'surface';
  const slantGiven = needsSlant && !!input.scene && !!definition && givenConeSlant(input.scene, definition);
  const needsHeight = kind !== 'sphere' && !slantGiven;
  const evidence =
    input.scene && definition ? roundDimensionEvidence(input.scene, definition, body.geometry, { height: needsHeight }) : null;
  if (evidence?.error) return { ok: false, error: evidence.error };
  const far = body.geometry.kind === 'sphere' ? null : body.geometry.kind === 'cone' ? body.geometry.apex : body.geometry.top;
  const base = body.geometry.kind === 'sphere' ? null : body.geometry.base;
  const radiusKnown = !!(evidence?.radiusGiven || evidence?.radiusDerived);
  const heightKnown = !!(evidence?.heightGiven || evidence?.heightDerived);
  const computed: { key: 'r' | 'h' | 'l'; name: string; line: string }[] = [];
  if (!radiusKnown)
    computed.push({
      key: 'r',
      name: kind === 'sphere' ? tr('радиус шара') : tr('радиус основания'),
      line: 'r^2=' + radToTex(measures.radiusSq) + ',\\qquad r=' + radius.tex,
    });
  if (measures.heightSq && needsHeight && !heightKnown) {
    computed.push({
      key: 'h',
      name: tr('высота'),
      line: 'h^2=' + radToTex(measures.heightSq) + ',\\qquad h=' + rootValue(measures.heightSq).tex,
    });
  }
  const needsDerivedSlant = needsSlant && !slantGiven;
  if (measures.slantSq && needsDerivedSlant) {
    computed.push({
      key: 'l',
      name: tr('образующая конуса'),
      line:
        'l^2=r^2+h^2=' +
        signedSumTex([substitutedTerm(measures.radiusSq), substitutedTerm(measures.heightSq ?? RAD_ZERO)]) +
        '=' +
        radToTex(measures.slantSq) +
        ',\\qquad l=' +
        rootValue(measures.slantSq).tex,
    });
  }
  const dimensionLines = computed.map((item) => item.line);
  const height = measures.heightSq ? rootValue(measures.heightSq) : null;
  const slant = measures.slantSq ? rootValue(measures.slantSq) : null;
  /*
   * The dimensions the step states, drawn on the body it states them about.
   *
   * The height alone used to stand there while the lines named the radius too, and the
   * cone's slant — the one length the step actually derives — was drawn nowhere at all
   * beside a sentence calling it the hypotenuse of a triangle nobody saw. The rim point
   * comes from the same chart the axial section and “point on the base circle” use,
   * so the radius is drawn along the meridian the rest of the platform already commits
   * to rather than along one chosen here. A sphere has no meridian to choose (D-083) and
   * its radius goes up its distinguished axis instead.
   */
  const rim =
    body.geometry.kind === 'sphere' ? pointOnSphereAngle(body.geometry, rat(90n), rat(0n)) : pointOnRim(body.geometry, 'base', rat(0n));
  const centre = body.geometry.kind === 'sphere' ? body.geometry.center : body.geometry.base;
  const lengths = (color: CueColor, derived: CueColor): Cue[] => [
    ...(typeof rim === 'string' ? [] : [{ kind: 'segment' as const, from: centre, to: rim, color, label: 'r' }]),
    ...(base && far ? [{ kind: 'segment' as const, from: base, to: far, color, label: 'h' }] : []),
    ...(slant && far && typeof rim !== 'string' ? [{ kind: 'segment' as const, from: rim, to: far, color: derived, label: 'l' }] : []),
  ];
  /*
   * The step about the lengths shows the lengths; the step about the body shows the body.
   *
   * The two used to share one set — the solid painted crimson and a single unlabelled
   * height beside it — so the step deriving the cone's slant drew neither the slant nor
   * the legs its sentence calls a right triangle. The body stays the crimson answer
   * (“Volume of a solid” promises that accent, `taskFieldAccent`), but only in the step that
   * measures it; while the lengths are being read it is the background they are read on.
   */
  const dimensionCues: Cue[] = [{ kind: 'body', id: body.id, color: 'aux' }, ...lengths('a', 'result')];
  const resultCues: Cue[] = [{ kind: 'body', id: body.id, color: 'result' }, ...lengths('aux', 'aux')];
  /*
   * A step exists only when something is computed, and is titled by what it computes. A
   * radius or height the statement or an earlier step has fixed has no line here.
   */
  const dimensionTitle = (() => {
    const names = computed.map((item) => item.name);
    const joined = names.length > 1 ? names.slice(0, -1).join(', ') + tr(' и ') + names.at(-1) : (names[0] ?? '');
    return joined.charAt(0).toUpperCase() + joined.slice(1);
  })();
  const dimensions: SolutionStep = {
    id: 'solid-dimensions-' + body.geometry.kind,
    title: dimensionTitle,
    lines: dimensionLines,
    note: [
      ...(computed.some((item) => item.key !== 'l') ? [tr('Размеры вычислены из точного определения тела.')] : []),
      ...(computed.some((item) => item.key === 'l')
        ? [tr('Образующая конуса — гипотенуза прямоугольного треугольника с катетами r и h.')]
        : []),
    ].join(' '),
    cues: dimensionCues,
  };

  const factor = rootSumValue(requested === 'volume' ? measures.volumeFactor : measures.surfaceFactor);
  const value = piValue(factor);
  /*
   * State the rule, substitute the dimensions, then give the result. Substitute the
   * radius square held in the exact model (D-003), even when the dimension step simply
   * states a given radius. Keep the rule and substitution on separate lines: a surface
   * formula already has several equivalent forms before the numerical calculation.
   */
  const sum = (first: RootValue, second: RootValue) => `${first.tex}+${second.tex}`;
  const symbol = requested === 'volume' ? 'V' : lateral ? 'S_{\\mathrm{lat}}' : kind === 'cone' ? 'S_{\\mathrm{tot}}' : 'S';
  const targetName = input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label;
  const result = roundMeasureResult(requested, targetName, symbol, value, options);
  const [rule, substituted] =
    requested === 'volume'
      ? kind === 'cylinder'
        ? ['\\pi r^2h', productSubstitutionTex(['\\pi', measures.radiusSq, height!])]
        : kind === 'cone'
          ? ['\\dfrac{1}{3}\\pi r^2h', productSubstitutionTex(['\\dfrac{1}{3}', '\\pi', measures.radiusSq, height!])]
          : ['\\dfrac{4}{3}\\pi r^3', productSubstitutionTex(['\\dfrac{4}{3}', '\\pi', measures.radiusSq, radius])]
      : lateral
        ? kind === 'cylinder'
          ? ['2\\pi rh', productSubstitutionTex(['2', '\\pi', radius, height!])]
          : ['\\pi rl', productSubstitutionTex(['\\pi', radius, slant!])]
        : kind === 'cylinder'
          ? ['2\\pi r^2+2\\pi rh=2\\pi r(r+h)', productSubstitutionTex(['2', '\\pi', radius, sum(radius, height!)])]
          : kind === 'cone'
            ? ['\\pi r^2+\\pi rl=\\pi r(r+l)', productSubstitutionTex(['\\pi', radius, sum(radius, slant!)])]
            : ['4\\pi r^2', productSubstitutionTex(['4', '\\pi', measures.radiusSq])];
  const calculation: SolutionStep = {
    id: 'solid-' + requested + '-' + kind,
    title: requested === 'surface' && kind === 'sphere' ? tr('Площадь сферы') : result.title,
    lines: [`${symbol}=${rule}`, `${symbol}=${substituted}=${piValueTex(value)}`, ...result.quotientLines],
    // Each note gives the reason the formula holds, then names the quantities substituted.
    note: [
      lateral
        ? kind === 'cylinder'
          ? tr('Боковая поверхность цилиндра разворачивается в прямоугольник со сторонами 2πr и h.')
          : tr('Площадь боковой поверхности конуса равна произведению π, радиуса основания и образующей.')
        : requested === 'surface'
          ? kind === 'sphere'
            ? tr('Площадь сферы — четыре площади её большого круга.')
            : kind === 'cone'
              ? tr(
                  'Площадь полной поверхности конуса складывается из площади основания πr² и площади боковой поверхности πrl. Подставляем радиус и образующую.',
                )
              : tr(
                  'Площадь полной поверхности цилиндра — сумма площадей двух оснований 2πr² и площади боковой поверхности 2πrh. Подставляем радиус и высоту.',
                )
          : kind === 'sphere'
            ? tr('Подставляем радиус шара.')
            : kind === 'cone'
              ? tr('Объём конуса — треть произведения площади основания на высоту. Подставляем радиус и высоту.')
              : tr('Объём цилиндра — площадь основания, умноженная на высоту. Подставляем радиус и высоту.'),
      ...(options?.divideByPi ? [tr('Делим найденную величину на π.')] : []),
    ].join(' '),
    cues: resultCues,
  };

  return {
    ok: true,
    solution: {
      // The body is named, not described: its own sizes are the statement's business and
      // stand in it already, and a heading that repeats them is read before every step.
      question: result.question,
      steps: [...(evidence?.steps ?? []), ...(dimensionLines.length > 0 ? [dimensions] : []), calculation],
      answerTex: result.answerTex,
      cues: resultCues,
      warnings: evidence?.warnings ?? [],
    },
  };
}

/* ─────────────────────── polyhedron volume and surface ─────────────────────── */

/** The polyhedron on points a task names, or the sentence that says why there is none to measure. */
function polyhedronOf(input: SolveInput, id: string): NonNullable<SolveInput['polyhedra']>[number] | string {
  const found = input.polyhedra?.find((candidate) => candidate.id === id);
  if (!found) return tr('Выбранный многогранник больше не существует');
  if (found.error !== null) return found.error;
  return found;
}

/**
 * The name of a polyhedron: the school kind, read off the exact coordinates of its vertices.
 *
 * The figure and a polyhedron on chosen points are named by one argument
 * (`polyhedronKindSteps`); what differs is only where the faces come from.
 */
export function solvePolyhedronKind(input: SolveInput): SolveOutcome {
  const target = input.targets?.['polyhedron-kind'] ?? FIGURE_TARGET;
  let faces = input.faces ?? [];
  let name: string | null = null;
  let known = input.allPoints;
  if (target !== FIGURE_TARGET) {
    if (!isPolyhedronId(target))
      return { ok: false, error: tr('Вид определяется у многогранника: выберите фигуру или многогранник на точках') };
    const found = polyhedronOf(input, target);
    if (typeof found === 'string') return { ok: false, error: found };
    faces = found.faces;
    name = found.name;
    known = polyhedronPoints(found, input.allPoints);
  }
  if (faces.length === 0) {
    return {
      ok: false,
      error: input.surfaceError ?? tr('Для определения вида нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин'),
    };
  }
  const { kind, points, name: named, coordinatePrelude } = namedPolyhedronKind(faces, known, name, input);
  const midpointProof = kind.kind.code === 'regular-octahedron' ? midpointOctahedronProof(input, points, faces) : undefined;
  const prismProof = coordinatePrismDivisionKind(input, points, kind.kind);
  return {
    ok: true,
    solution: {
      question: tr('Вид многогранника{{0}}', [named ? ` ${named}` : '']),
      steps: midpointProof?.steps ?? prismProof ?? [...(coordinatePrelude ?? coordinateSteps(input, points)), ...kind.steps],
      answerTex: kind.answerTex,
      answerText: kind.answerText,
      cues: kind.cues,
      warnings: [],
    },
  };
}

// ─────────────────────────── shared parts of a solution ───────────────────────────
