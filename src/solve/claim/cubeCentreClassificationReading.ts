import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import type { SemanticExplanationNode } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef, RuleBinding, Triple } from './types';

type EdgeWork = Extract<RuleBinding, { kind: 'classification.cube-centre-edges' }>;

// Each edge joins centres of adjacent faces. The two radii of this representative edge are its legs.
export function cubeCentreEdgeTriangle(binding: EdgeWork): Triple {
  return [binding.poles[0], binding.centre, binding.equator[0]];
}

export function isDisplayedClassificationEdge(binding: RuleBinding, claim: Claim): boolean {
  if (binding.kind !== 'classification.cube-centre-edges' || claim.kind !== 'length-sq') return true;
  const [pole, , side] = cubeCentreEdgeTriangle(binding);
  return claim.segment.includes(pole) && claim.segment.includes(side);
}

export function cubeCentreClassificationReading(
  node: SemanticExplanationNode,
  root: EvidenceRef | undefined,
  names: { plain: (ids: readonly string[]) => string; polygon: (ids: readonly string[]) => string; line: (ids: LineRef) => string },
) {
  for (const inference of node.inferences) {
    const binding = inference.binding;
    switch (binding.kind) {
      case 'classification.cube-equator': {
        const [a, b, c, d] = binding.equator;
        const first = names.line([a, c]),
          second = names.line([b, d]);
        return {
          title: tr('Квадрат через центры боковых граней'),
          note: tr(
            'Среднее сечение, параллельное основаниям, — квадрат. Его центр посередине между центрами оснований. Центры боковых граней — середины сторон сечения. Соединяющие противоположные середины отрезки равны стороне сечения, перпендикулярны и делятся пополам.',
          ),
          lines: [
            `${first}=${second},\\quad ${first}\\perp ${second}`,
            `${first}\\cap ${second}=${names.polygon([binding.centre])}`,
            `${names.polygon(binding.equator)}\\text{ — ${tr('квадрат')}}`,
          ],
        };
      }
      case 'classification.cube-poles':
        return {
          title: tr('Две пирамиды с общим основанием {{0}}', [names.plain(binding.equator)]),
          note: tr(
            'Отрезок {{0}} параллелен боковым рёбрам, поэтому перпендикулярен плоскости квадрата {{1}} и пересекает квадрат внутри, в точке {{2}}. Его концы лежат по разные стороны от квадрата. Выпуклая оболочка шести точек — две пирамиды с этим общим основанием.',
            [names.plain(binding.poles), names.plain(binding.equator), names.plain([binding.centre])],
          ),
          lines: [`${names.line(binding.poles)}\\perp (${names.polygon(binding.equator.slice(0, 3))})`],
        };
      case 'classification.bipyramid-boundary': {
        const boundary = node.assertions.find(
          ({ evidence, claim }) => evidence.app === inference.owner && claim.kind === 'square-bipyramid-boundary',
        )?.claim;
        if (boundary?.kind !== 'square-bipyramid-boundary') return;
        return {
          title: tr('Восемь треугольных граней'),
          note: tr(
            'Пирамиды соединены по квадрату {{0}}, поэтому внешнюю поверхность образуют их боковые грани. Каждая сторона квадрата образует одну грань с вершиной {{1}} и одну с вершиной {{2}}.',
            [names.plain(binding.equator), names.plain([binding.poles[0]]), names.plain([binding.poles[1]])],
          ),
          lines: [`${binding.equator.length}+${binding.equator.length}=${boundary.faces.length}`],
        };
      }
      case 'classification.cube-centre-edges': {
        const edge = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
        const representative = node.assertions.find(
          ({ evidence, claim }) => evidence.app === inference.owner && isDisplayedClassificationEdge(binding, claim),
        )?.claim;
        if (edge?.kind !== 'length-sq' || representative?.kind !== 'length-sq') return;
        const [p, o, a] = cubeCentreEdgeTriangle(binding);
        const [firstLeg, secondLeg, hypotenuse, given] = [[p, o], [o, a], [p, a], edge.segment].map((segment) => names.polygon(segment));
        return {
          title: tr('Равенство рёбер'),
          note: tr(
            'Три отрезка между центрами противоположных граней равны ребру куба, попарно перпендикулярны и делятся пополам в {{0}}. Концы каждого ребра многогранника лежат на разных отрезках. По теореме Пифагора, как в треугольнике {{1}}, все двенадцать рёбер равны.',
            [names.plain([o]), names.plain([p, o, a])],
          ),
          lines: [
            `${firstLeg}=${secondLeg}=\\dfrac{${given}}{2}`,
            `${hypotenuse}^{2}=${firstLeg}^{2}+${secondLeg}^{2}=\\dfrac{${given}^{2}}{2}`,
            `${hypotenuse}=${rootValue(representative.value).tex}`,
          ],
        };
      }
      case 'classification.regular-octahedron':
        if (inference.owner !== root?.app) return;
        return {
          title: tr('Тело — правильный октаэдр'),
          note: tr(
            'Все восемь граней равносторонние, так как все рёбра равны. В каждой вершине сходятся четыре грани. У вершин пирамид это четыре боковые грани, у вершин общего квадрата — по две от каждой пирамиды.',
          ),
          lines: [`${names.polygon([...binding.equator, ...binding.poles])}\\text{ — ${tr('правильный октаэдр')}}`],
        };
    }
  }
}
