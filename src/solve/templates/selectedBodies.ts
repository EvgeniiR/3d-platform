/** The step that names a selected body as a right prism or a pyramid before its measures are used. */
import { tr } from '../../i18n/messages';
import type { Application, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { rootValue } from '../../math/format';
import { abbreviatedName, productSubstitutionTex, relationChain } from '../helpers';
import { createMathNames } from './math';

const PRISM_NOTE =
  'Основание — выпуклый многоугольник. Равные векторы сторон переносят его на верхнее основание, а боковое ребро перпендикулярно плоскости основания. Значит, тело — прямая призма.';
const PYRAMID_NOTE =
  'Основание — выпуклый многоугольник, а перпендикуляр из вершины пересекает его плоскость в данной точке. Значит, вершина лежит вне плоскости основания и тело — пирамида с этим основанием.';
const FACES_NOTE =
  'Верхнее основание призмы равно нижнему, поэтому их площади равны. Боковая грань прямой призмы — прямоугольник: его стороны — сторона основания и высота призмы.';
const TETRAHEDRON_NOTE =
  'Все шесть рёбер равны, поэтому каждая грань — равносторонний треугольник. Четыре точки с равными расстояниями не лежат в одной плоскости, и тело — правильный тетраэдр.';
const NOTES = {
  'body.prism': PRISM_NOTE,
  'body.pyramid': PYRAMID_NOTE,
  'body.regular-tetrahedron': TETRAHEDRON_NOTE,
  'area.prism-faces': FACES_NOTE,
} as const;

/** Printed rows: the translation (prism) or the foot (pyramid), then the perpendicular; one row per face of a prism. */
export const selectedBodyProfile = (app: Application): number | null =>
  app.binding.kind === 'area.prism-faces' ? app.binding.base.length + 1 : app.rule in NOTES ? 2 : null;
export const selectedBodyNoteProfile = (app: Application): number | null =>
  app.rule in NOTES
    ? Math.max(...(['ru', 'en'] as const).map((locale) => tr(NOTES[app.rule as keyof typeof NOTES], [], locale).length))
    : null;

export function createSelectedBodyTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'body.prism' && b.kind !== 'body.pyramid' && b.kind !== 'area.prism-faces' && b.kind !== 'body.regular-tetrahedron')
      return null;
    if (proof.snapshot !== snapshot.id || !proof.applications.includes(app)) throw Error('Unchecked selected-body paragraph');
    const n = createMathNames(context.naming, context.onUse),
      vector = (a: string, c: string) => `\\overrightarrow{${n.line([a, c])}}`,
      ring = (cycle: readonly string[]) => cycle.map((id, at): LineRef => [id, cycle[(at + 1) % cycle.length]]),
      plane = b.kind === 'area.prism-faces' || b.kind === 'body.regular-tetrahedron' ? '' : `(${n.plane(b.basePlane)})`;
    const segments: LineRef[] = b.kind === 'body.regular-tetrahedron' ? [] : ring(b.base);
    const lines: string[] = [];
    if (b.kind === 'body.regular-tetrahedron') {
      const edge = math.premises(app).find((claim) => claim.kind === 'length-sq');
      if (edge?.kind !== 'length-sq') throw Error('Missing checked tetrahedron edge');
      const edges = b.vertices.flatMap((id, at) => b.vertices.slice(at + 1).map((other): LineRef => [id, other]));
      lines.push(
        `${relationChain(
          edges.map((edge) => n.line(edge)),
          '=',
        )}=${rootValue(edge.value).tex}`,
      );
      segments.push(...edges);
    } else if (b.kind === 'area.prism-faces') {
      const premises = math.premises(app),
        label = (cycle: readonly string[]) => `S_{${abbreviatedName(cycle.map(n.tex))}}`,
        [, , ...rest] = premises,
        height = rest.pop();
      if (height?.kind !== 'length-sq') throw Error('Missing checked prism height');
      lines.push(`${label(b.top)}=${label(b.base)}`);
      app.outputs.slice(1).forEach((face, at) => {
        const side = rest[at];
        if (face.kind !== 'polygon-area-sq' || side?.kind !== 'length-sq') throw Error('Missing checked lateral face');
        const next = (at + 1) % b.base.length,
          sideName = n.line([b.base[at], b.base[next]]),
          heightName = n.line([b.base[0], b.top[0]]);
        lines.push(
          `${label(face.cycle)}=${sideName}\\cdot ${heightName}=${productSubstitutionTex([rootValue(side.value), rootValue(height.value)])}=${rootValue(face.value).tex}`,
        );
      });
      segments.push(...ring(b.top), ...b.base.map((id, at): LineRef => [id, b.top[at]]));
    } else if (b.kind === 'body.prism') {
      const sides = b.base.slice(0, -1).map((id, at) => `${vector(id, b.base[at + 1])}=${vector(b.top[at], b.top[at + 1])}`);
      // Every side is transferred, but a long ring is shown by its first two and its last equalities.
      lines.push(sides.length > 4 ? [...sides.slice(0, 2), '\\ldots', sides.at(-1)!].join(',\\quad ') : sides.join(',\\quad '));
      lines.push(`${n.line([b.top[0], b.base[0]])}\\perp ${plane}`);
      segments.push(...ring(b.top), ...b.base.map((id, at): LineRef => [id, b.top[at]]));
    } else {
      lines.push(`${n.tex(b.foot)}\\in ${plane}`, `${n.line([b.apex, b.foot])}\\perp ${plane}`);
      segments.push(...b.base.map((id): LineRef => [b.apex, id]), [b.apex, b.foot]);
    }
    return {
      title: tr(
        b.kind === 'area.prism-faces'
          ? 'Площади оснований и боковых граней'
          : b.kind === 'body.prism'
            ? 'Тело — прямая призма'
            : b.kind === 'body.regular-tetrahedron'
              ? 'Тело — правильный тетраэдр'
              : 'Тело — пирамида',
      ),
      lines,
      notes: [tr(NOTES[b.kind])],
      segments,
      planes: b.kind === 'area.prism-faces' || b.kind === 'body.regular-tetrahedron' ? [] : [b.basePlane],
      uses: n.uses(),
    };
  };
}
