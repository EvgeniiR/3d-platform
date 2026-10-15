import { tr } from '../i18n/messages';
/**
 * The parts of “Construct parallel sections through two lines” that the coordinate method
 * and the trace method write the same way: the decision (`parallelSectionsGate`), the names of
 * the two plane steps, the colours the two sections are drawn in, and the answer.
 *
 * The answer is method-independent — “Sections ACD₁ and A₁BC₁ lie in parallel planes” —
 * so a teacher who switches the method compares two arguments for one result. It imports
 * nothing from the solvers, so both of them can call it.
 */

import { crossSection, type SectionResult } from '../geometry/section';
import { displayName, plainName, radToTex, valueInContextTex } from '../math/format';
import { radDiv, radIsZero } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { abbreviatedLabel, abbreviatedName, sectionLabels, vectorTex, type PolygonLabel } from './helpers';
import { parallelSectionPlanes } from './givenPlane';
import { faceRefsForDisplay } from '../model/sceneNames';
import { contactPlace } from './sectionKind';

import type { Cue, CueColor, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

export interface ParallelSectionPair {
  alpha: GivenPlane;
  beta: GivenPlane;
  alphaPolygon: V3[];
  betaPolygon: V3[];
}

/**
 * What every method refuses alike: lines that are not skew, no polyhedron, or a plane of the
 * pair that does not cut it in a polygon. The sentences are the drawing press's own
 * (`planParallelSectionPair`, D-072); a refusal that names a plane says which of the two it is.
 */
export function parallelSectionsGate(input: SolveInput): ParallelSectionPair | string {
  const planes = parallelSectionPlanes(input);
  if (typeof planes === 'string') return planes;
  if (!input.faces || input.faces.length === 0) {
    return input.surfaceError ?? tr('Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин');
  }
  const [a, b] = input.slots.l1;
  const [c, d] = input.slots.l2;
  const first = `${displayName(a.name)}${displayName(b.name)}`;
  const second = `${displayName(c.name)}${displayName(d.name)}`;
  const polygons: V3[][] = [];
  for (const [given, of, to] of [
    [planes.alpha, first, second],
    [planes.beta, second, first],
  ] as const) {
    const cut = crossSection(input.faces, given.plane);
    if (!cut.ok) return tr('Сечение через {{0}} ∥ {{1}} не строится. {{2}}.', [of, to, cut.error]);
    if (cut.section.kind !== 'polygon') {
      return tr('Сечение через {{0}} ∥ {{1}} не строится. Плоскость касается многогранника {{2}}.', [
        of,
        to,
        touchedPlace(input, cut.section),
      ]);
    }
    polygons.push(cut.section.polygon);
  }
  return { ...planes, alphaPolygon: polygons[0], betaPolygon: polygons[1] };
}

/**
 * Where the plane touches, worded as the drawing press words it: an edge is named by the
 * project's one display rule, so the sentence says «AB» whichever way the walk met its ends.
 */
function touchedPlace(input: SolveInput, section: Exclude<SectionResult, { kind: 'polygon' }>): string {
  if (section.kind === 'segment' && input.scene) {
    const named = section.endpoints.map((end) => (input.allPoints ?? []).find((point) => vEq(point.position, end)));
    if (named.every((point): point is Pt => point !== undefined)) {
      const byId = new Map(named.map((point) => [point.id, point]));
      const ids = faceRefsForDisplay(
        input.scene,
        named.map((point) => point.id),
      );
      return tr('по ребру {{0}}', [ids.map((id) => displayName((byId.get(id) as Pt).name)).join('')]);
    }
  }
  return contactPlace(input, section);
}

/** A step or a list of cues drawn in the colour of its section: the result colour is the section's own. */
export function recoloured<T extends { color: CueColor }>(cues: readonly T[], from: CueColor, to: CueColor): T[] {
  return cues.map((cue) => (cue.color === from ? { ...cue, color: to } : cue));
}

/** `step` with its result-coloured cues drawn in the colour of one section of the pair. */
export function retinted(step: SolutionStep, color: CueColor, from: CueColor = 'result'): SolutionStep {
  return { ...step, cues: recoloured(step.cues, from, color) };
}

/** How the plane step of a pair is named; the two normals are told apart by their index. */
export function pairPlaneStep(
  given: GivenPlane,
  second: boolean,
): { id: string; title: string; pointsNote: string; normal: 'n_1' | 'n_2' } {
  return {
    id: second ? 'beta-cutting-plane' : 'cutting-plane',
    title: pairPlaneTitle(given, second),
    pointsNote: '',
    normal: second ? 'n_2' : 'n_1',
  };
}

/** «Плоскость α через AB параллельно CD». */
export function pairPlaneTitle(given: GivenPlane, second: boolean): string {
  const [p, q] = given.through;
  const [c, d] = given.lines[0];
  return tr('Плоскость {{0}} через {{1}}{{2}} параллельно {{3}}{{4}}', [
    second ? 'β' : 'α',
    displayName(p.name),
    displayName(q.name),
    displayName(c.name),
    displayName(d.name),
  ]);
}

/**
 * The corners of the first section as points the second one's names must not reuse: a corner
 * the scene has no letter for is numbered `P₁, P₂, …`, and the other section would number its
 * own from one again.
 */
export function alphaCorners(polygon: readonly V3[], labels: readonly PolygonLabel[]): Pt[] {
  return polygon.map((position, index) => ({ id: `section-alpha-${index}`, name: plainName(labels[index].display), position }));
}

/** The letters of the two sections, named by the one rule: the second sees the first's corners. */
export function pairLabels(
  input: SolveInput,
  pair: ParallelSectionPair,
  extra: readonly Pt[] = [],
): { alpha: PolygonLabel[]; beta: PolygonLabel[] } {
  const alpha = sectionLabels(pair.alphaPolygon, input.allPoints);
  return {
    alpha,
    beta: sectionLabels(pair.betaPolygon, [...(input.allPoints ?? []), ...alphaCorners(pair.alphaPolygon, alpha), ...extra]),
  };
}

/** «Сечения ACD₁ и A₁BC₁ лежат в параллельных плоскостях» — the answer of every method. */
export function constructedPair(
  alphaLabels: readonly PolygonLabel[],
  betaLabels: readonly PolygonLabel[],
): { answerText: string; answerTex: string } {
  return {
    answerText: tr('Сечения {{0}} и {{1}} лежат в параллельных плоскостях', [
      abbreviatedLabel(alphaLabels.map((label) => label.display)),
      abbreviatedLabel(betaLabels.map((label) => label.display)),
    ]),
    answerTex: `(${abbreviatedName(alphaLabels.map((label) => label.tex))})\\parallel(${abbreviatedName(betaLabels.map((label) => label.tex))})`,
  };
}

/** The two polygons of the pair with their corners: the first in the colour `a`, the second in `b`. */
export function pairCues(
  alphaPolygon: readonly V3[],
  alphaLabels: readonly PolygonLabel[],
  betaPolygon: readonly V3[],
  betaLabels: readonly PolygonLabel[],
): Cue[] {
  const section = (polygon: readonly V3[], labels: readonly PolygonLabel[], color: CueColor): Cue[] => [
    { kind: 'polygon', points: [...polygon], color, filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color })),
  ];
  return [...section(alphaPolygon, alphaLabels, 'a'), ...section(betaPolygon, betaLabels, 'b')];
}

/**
 * «Плоскости параллельны»: the normals are proportional, and a point of the second plane is not
 * in the first, so the planes do not coincide. Both normals are those the plane steps found.
 */
export function parallelPlanesStep(
  alpha: GivenPlane,
  beta: GivenPlane,
  alphaNormal: V3,
  betaNormal: V3,
  alphaCue: Cue,
  betaCue: Cue,
  polygons: Cue[],
): SolutionStep {
  const [a] = alpha.through;
  const [c] = beta.through;
  const axis = (['x', 'y', 'z'] as const).find((name) => !radIsZero(alphaNormal[name]));
  const factor = axis === undefined ? null : radDiv(betaNormal[axis], alphaNormal[axis]);
  const proportional = factor !== null && vIsZero(vCross(alphaNormal, betaNormal));
  const outside = vDot(alphaNormal, vSub(c.position, a.position));
  return {
    id: 'planes-parallel',
    title: tr('Плоскости параллельны'),
    lines: [
      proportional ? `\\vec{n_2}=${valueInContextTex(factor, 'factor')}\\cdot\\vec{n_1}` : '\\vec{n_2}\\parallel\\vec{n_1}',
      `\\vec{n_1}\\cdot${vectorTex(a, c)}=${radToTex(outside)}\\ne 0`,
    ],
    note: tr(
      'Нормали плоскостей пропорциональны, значит, плоскости параллельны или совпадают. Точка {{0}} плоскости β не лежит в α: скалярное произведение не равно нулю, плоскости различны.',
      [displayName(c.name)],
    ),
    cues: [alphaCue, betaCue, ...polygons],
  };
}
