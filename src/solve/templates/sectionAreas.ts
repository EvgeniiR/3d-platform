/** Goal-independent area fragments read only checked applications and their premises. */
import { tr } from '../../i18n/messages';
import { exactValue, radToTex, rootValue } from '../../math/format';
import { RAD_ZERO, radAdd, radFromInt, radSqrt } from '../../math/rad';
import type { Application, Claim, Cycle, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import {
  abbreviatedLabel,
  abbreviatedName,
  productSubstitutionTex,
  ratioSubstitutionTex,
  substitutedTerm,
  substitutionLines,
  sumLines,
  sumOfPieces,
} from '../helpers';
import type { AngleFragmentProfile, AngleFragmentRenderer, AngleMathFragment, MathRuntime } from './angleTypes';
import { createMathNames } from './math';
import { areaIdentityParent } from '../claim/teachingMotifs';

/** Only an earlier producer in this block can supply an identity's already printed area. */
export function sectionAreaIdentityFold(app: Application, proof: ReplayedProof, preceding: ReadonlySet<string>): boolean {
  const b = app.binding;
  if ((b.kind !== 'section.area-goal' && !(b.kind === 'section.area-fan' && b.triangles.length === 1)) || !app.premises.length)
    return false;
  const parent = areaIdentityParent(proof, app);
  return !!parent && preceding.has(parent.app);
}

/** Includes every symbolic/substitution row; wide partitions remain honestly over budget. */
export const sectionAreaProfile: AngleFragmentProfile = (app) => {
  switch (app.binding.kind) {
    case 'section.area-rectangle':
      return 4;
    case 'section.area-perpendicular-diagonals':
      return 6;
    case 'section.area-fan':
      if (app.binding.triangles.length === 1) return 1;
      return 2 * Math.ceil(app.binding.triangles.length / 2) + 3;
    case 'section.area-corner-cuts':
      return 2 * Math.ceil((app.binding.cuts.length + 1) / 2) + 3;
    case 'section.area-projection':
      return 9;
    case 'section.area-goal':
      return 1;
    default:
      return null;
  }
};
export function createSectionAreaTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context): AngleMathFragment | null => {
    if (sectionAreaProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Section area fragment application is outside its checked proof');
    const names = createMathNames(context.naming, context.onUse),
      { plain, tex, line, plane, plainPlane } = names;
    const lines: string[] = [],
      notes: string[] = [],
      segments: LineRef[] = [],
      planes: string[] = [];
    const inputs = math.premises(app),
      binding = app.binding;
    const identityFolded = () =>
      sectionAreaIdentityFold(
        app,
        proof,
        new Set(context.block.applications.slice(0, context.block.applications.indexOf(app)).map((entry) => entry.id)),
      );
    let title = context.title ?? '';
    const label = (cycle: Cycle) => abbreviatedName(cycle.map(tex));
    const plainLabel = (cycle: Cycle) => abbreviatedLabel(cycle.map(plain));
    const area = (cycle: Cycle) => `S_{${label(cycle)}}`;
    const cue = (cycle: Cycle) => {
      for (let i = 0; i < cycle.length; i++) segments.push([cycle[i], cycle[(i + 1) % cycle.length]]);
      cycle.forEach(plain);
    };
    const outputArea = () => {
      const c = app.outputs.find(
        (c): c is Extract<Claim, { kind: 'polygon-area-sq' | 'section-area-sq' }> =>
          c.kind === 'polygon-area-sq' || c.kind === 'section-area-sq',
      );
      if (!c) throw new Error('Section area fragment needs its checked area output');
      return c;
    };
    const triangleArea = (cycle: Cycle) => {
      const c = inputs.find(
        (c): c is Extract<Claim, { kind: 'triangle-area-sq' }> =>
          c.kind === 'triangle-area-sq' && c.triangle.length === cycle.length && cycle.every((p) => c.triangle.includes(p)),
      );
      if (!c) throw new Error('Section area fragment needs a checked triangle area');
      const root = radSqrt(c.value);
      if (!root) throw new Error('Section area fragment needs a supported exact area root');
      return root;
    };
    switch (binding.kind) {
      case 'section.area-rectangle': {
        const [a, b, c] = binding.cycle;
        title ||= tr('Площадь прямоугольника {{0}}', [plainLabel(binding.cycle)]);
        const first = inputs[1],
          second = inputs[2];
        if (first?.kind !== 'length-sq' || second?.kind !== 'length-sq')
          throw new Error('Rectangle fragment needs its two checked adjacent lengths');
        const lhs = area(binding.cycle),
          out = outputArea();
        lines.push(
          `${lhs}=${line([a, b])}\\cdot ${line([b, c])}`,
          `${lhs}=${productSubstitutionTex([rootValue(first.value), rootValue(second.value)])}`,
          `${lhs}=${rootValue(out.value).tex}`,
        );
        notes.push(tr('Площадь доказанного прямоугольника равна произведению длин двух смежных сторон.'));
        cue(binding.cycle);
        break;
      }
      case 'section.area-perpendicular-diagonals': {
        const [a, b, c, d] = binding.cycle;
        title ||= tr('Площадь многоугольника {{0}}', [plainLabel(binding.cycle)]);
        const first = inputs[2],
          second = inputs[3];
        if (first?.kind !== 'length-sq' || second?.kind !== 'length-sq')
          throw new Error('Perpendicular-diagonal fragment needs both checked diagonal lengths');
        const lhs = area(binding.cycle),
          out = outputArea(),
          ac = line([a, c]),
          bd = line([b, d]);
        lines.push(
          `${ac}\\perp ${bd}`,
          `${lhs}=\\dfrac{${ac}\\cdot ${bd}}{2}`,
          `${lhs}^{2}=\\dfrac{${ac}^{2}\\cdot ${bd}^{2}}{4}`,
          `${lhs}^{2}=${ratioSubstitutionTex([first.value, second.value], exactValue(radFromInt(4)))}`,
          `${lhs}^{2}=${radToTex(out.value)}`,
          `${lhs}=${rootValue(out.value).tex}`,
        );
        notes.push(
          tr(
            'Диагонали выпуклого четырёхугольника перпендикулярны. Сумма площадей четырёх прямоугольных треугольников равна половине произведения диагоналей.',
          ),
        );
        cue(binding.cycle);
        segments.push([a, c], [b, d]);
        break;
      }
      case 'section.area-fan': {
        title ||= tr('Площадь многоугольника {{0}}', [plainLabel(binding.cycle)]);
        const lhs = area(binding.cycle),
          out = outputArea();
        if (binding.triangles.length === 1) {
          if (!identityFolded()) {
            lines.push(`${lhs}=${rootValue(out.value).tex}`);
            notes.push(tr('Контур является этим треугольником; его площадь уже доказана.'));
          }
          cue(binding.cycle);
          break;
        }
        lines.push(
          ...sumLines(
            lhs,
            binding.triangles.map((t) => area(t)),
            null,
          ),
        );
        lines.push(
          ...sumOfPieces(
            lhs,
            binding.triangles.map((t) => exactValue(triangleArea(t))),
            rootValue(out.value).tex,
          ),
        );
        notes.push(
          tr(
            'Диагонали выпуклого многоугольника разбивают его на указанные треугольники без перекрытий и пропусков; складываем их доказанные площади.',
          ),
        );
        cue(binding.cycle);
        binding.triangles.forEach(cue);
        break;
      }
      case 'section.area-corner-cuts': {
        title ||= tr('Площадь после отсечения углов {{0}}', [plainLabel(binding.outline)]);
        const whole = inputs[1],
          out = outputArea();
        if (whole?.kind !== 'polygon-area-sq') throw new Error('Corner-cut fragment needs its checked rectangle area');
        const root = radSqrt(whole.value);
        if (!root) throw new Error('Corner-cut fragment needs a supported rectangle area root');
        const triangles = binding.cuts.map((cut) => [cut.incoming, binding.rectangle[cut.corner], cut.outgoing]);
        const lhs = area(binding.outline);
        const removed = triangles.map(triangleArea),
          removedTotal = removed.reduce(radAdd, RAD_ZERO);
        lines.push(
          ...sumLines(
            'S_{-}',
            triangles.map((t) => area(t)),
            null,
          ),
        );
        lines.push(`${lhs}=${area(binding.rectangle)}-S_{-}`);
        lines.push(...sumOfPieces('S_{-}', removed.map(exactValue), radToTex(removedTotal)));
        lines.push(
          ...substitutionLines(lhs, [substitutedTerm(root), substitutedTerm(removedTotal, radFromInt(-1))], rootValue(out.value).tex),
        );
        notes.push(
          tr(
            'Доказанные доли на сторонах задают непересекающиеся угловые треугольники и весь оставшийся контур. Из площади прямоугольника вычитаем их площади.',
          ),
        );
        cue(binding.rectangle);
        cue(binding.outline);
        triangles.forEach(cue);
        break;
      }
      case 'section.area-projection': {
        title ||= tr('Площадь по ортогональной проекции {{0}}', [plainLabel(binding.cycle)]);
        const projected = inputs.at(-2),
          angle = inputs.at(-1),
          out = outputArea();
        if (projected?.kind !== 'polygon-area-sq' || angle?.kind !== 'angle')
          throw new Error('Projection-area fragment needs its checked projected area and plane angle');
        const lhs = area(binding.cycle),
          projectedLabel = area(binding.projected);
        lines.push(
          `\\alpha=(${plane(binding.first)})`,
          `\\beta=(${plane(binding.second)})`,
          '\\varphi=\\angle(\\alpha,\\beta)',
          `\\cos^{2}\\varphi=${radToTex(angle.value.cosSquared)}`,
        );
        lines.push(`${projectedLabel}=${lhs}\\cdot\\cos\\varphi`);
        lines.push(`${lhs}^{2}=${projectedLabel}^{2}:\\left(\\cos^{2}\\varphi\\right)`);
        lines.push(
          `${lhs}^{2}=${ratioSubstitutionTex([projected.value], exactValue(angle.value.cosSquared))}`,
          `${lhs}^{2}=${radToTex(out.value)}`,
          `${lhs}=${rootValue(out.value).tex}`,
        );
        notes.push(
          tr(
            'Каждая вершина ортогонально спроектирована на ({{0}}); оба контура выпуклы. Площадь проекции равна площади исходного многоугольника, умноженной на косинус угла между плоскостями; он положителен.',
            [plainPlane(binding.second)],
          ),
        );
        cue(binding.cycle);
        cue(binding.projected);
        planes.push(binding.first, binding.second);
        for (let i = 0; i < binding.cycle.length; i++)
          if (binding.cycle[i] !== binding.projected[i]) segments.push([binding.cycle[i], binding.projected[i]]);
        break;
      }
      case 'section.area-goal': {
        title ||= tr('Площадь сечения {{0}}', [plainLabel(binding.cycle)]);
        const out = outputArea();
        if (!identityFolded()) {
          lines.push(`${area(binding.cycle)}=${rootValue(out.value).tex}`);
          notes.push(tr('Доказанный замкнутый контур является полным сечением; найденная площадь многоугольника даёт площадь сечения.'));
        }
        cue(binding.cycle);
        planes.push(binding.plane);
        plane(binding.plane);
        break;
      }
      default:
        return null;
    }
    for (const segment of segments) segment.forEach(plain);
    planes.forEach(plane);
    return { title, lines, notes, segments, planes, uses: names.uses() };
  };
}
