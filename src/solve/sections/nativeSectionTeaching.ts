/** Complete contour, metric and area events over native-vertex section certificates. */
import { radEq } from '../../math/rad';
import type { LineRef, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { checkedTraceTeaching, sameLine, type AppOf } from './retainedTraceTeachingCore';
import type { SectionTeachingModel, TeachingRow } from './teachingModel';

const REVIEWED: readonly RuleBinding['kind'][] = [
  'metric.congruent-right-triangles',
  'area.equilateral',
  'area.base-altitude',
  'regular.centre',
  'regular.radius',
  'regular.central-angle',
  'regular.chord',
  'pyramid.height-direction',
  'pyramid.stated-height',
  'section.area-rectangle',
];
export function nativeSectionTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (!SECTION_AUTHORITY.validate(snapshot) || cap?.family !== 'native-section' || snapshot.section?.kind !== 'section') return null;
  if (!['box-corner-triangle', 'box-diagonal-rectangle', 'pyramid12-axial-triangle'].includes(cap.orbit)) return null;
  try {
    const b = checkedTraceTeaching(snapshot, proof, REVIEWED, 2),
      { one, row, root, literal } = b,
      boundary = one('section.boundary'),
      goal = one('section.area-goal'),
      cycle = boundary.binding.cycle;
    const planeRows: TeachingRow[] = [],
      transportLines: LineRef[] = [];
    if (cap.orbit === 'box-diagonal-rectangle')
      for (const point of cycle.filter((id) => !cap.anchors.includes(id))) {
        const matches = boundary.premises.filter((reference) => {
          const claim = b.output(reference);
          return claim.kind === 'in-plane' && claim.point === point && claim.plane === boundary.binding.plane;
        });
        if (matches.length !== 1) return null;
        const membership = b.archive.get(matches[0].app)!;
        if (membership.binding.kind !== 'section.parallel-membership' || membership.premises.length !== 3) return null;
        const d = membership.binding,
          [through, parallel, direction] = b.inputs(membership);
        const target: LineRef = [d.through, d.point];
        if (
          d.point !== point ||
          d.plane !== boundary.binding.plane ||
          through.kind !== 'in-plane' ||
          through.point !== d.through ||
          through.plane !== d.plane ||
          parallel.kind !== 'parallel-directions' ||
          !(
            (sameLine(parallel.first, target) && sameLine(parallel.second, d.direction)) ||
            (sameLine(parallel.second, target) && sameLine(parallel.first, d.direction))
          ) ||
          direction.kind !== 'direction-in-plane' ||
          direction.plane !== d.plane ||
          !sameLine(direction.line, d.direction)
        )
          return null;
        const directionProducer = b.archive.get(membership.premises[2].app)!;
        if (directionProducer.binding.kind !== 'section.direction-contained' || directionProducer.premises.length !== 1) return null;
        const contained = b.output(directionProducer.premises[0]);
        if (
          directionProducer.binding.plane !== d.plane ||
          !sameLine(directionProducer.binding.line, d.direction) ||
          contained.kind !== 'line-in-plane' ||
          contained.plane !== d.plane ||
          !sameLine(contained.line, d.direction)
        )
          return null;
        const throughProducer = b.archive.get(membership.premises[0].app)!,
          parallelProducer = b.archive.get(membership.premises[1].app)!,
          containedProducer = b.archive.get(directionProducer.premises[0].app)!;
        // Each clause owns its actual consumed producer/output, including multi-output native declarations.
        planeRows.push(
          row(throughProducer, (n) => `${n.tex(through.point)}\\in (${n.plane(through.plane)})`, [through]),
          row(containedProducer, (n) => `${n.line(contained.line)}\\subset (${n.plane(contained.plane)})`, [contained]),
          row(parallelProducer, (n) => `${n.line(target)}\\parallel ${n.line(d.direction)}`, [parallel]),
          row(membership, (n) => `${n.tex(point)}\\in (${n.plane(d.plane)})`, [b.output(matches[0])]),
        );
        transportLines.push(target, contained.line);
      }
    b.stage(
      'native-contour',
      'Полный контур сечения',
      planeRows.length
        ? 'Прямая через точку секущей плоскости, параллельная прямой этой плоскости, также лежит в ней. Поэтому указанная вершина принадлежит плоскости. Полные отрезки пересечения граней замыкают контур всего сечения выпуклого многогранника.'
        : 'Определяющие точки задают секущую плоскость. На каждой пересечённой грани получаем полный отрезок пересечения. Неколлинеарность вершин и замыкание этих отрезков доказывают, что указанный контур является всем сечением выпуклого многогранника.',
      300,
      [boundary],
      [
        ...planeRows,
        ...cycle.map((p, i) =>
          row(
            boundary,
            (n) =>
              `${n.line([p, cycle[(i + 1) % cycle.length]])}\\subset (${boundary.binding.faces[i].length > 6 ? `${n.tex(boundary.binding.faces[i][0])}${n.tex(boundary.binding.faces[i][1])}\\ldots ${n.tex(boundary.binding.faces[i].at(-1)!)}` : boundary.binding.faces[i].map(n.tex).join('')})`,
          ),
        ),
        row(boundary, (n) => `\\Sigma=${cycle.map(n.tex).join('')}`),
      ],
    );
    if (cap.orbit === 'pyramid12-axial-triangle') {
      const centre = one('regular.centre'),
        O = centre.binding.centre,
        midpoint = one('construction.midpoint', (a) => a.binding.point === O),
        height = one('pyramid.stated-height'),
        normal = one('pyramid.height-direction'),
        angles = b.topological().filter((a): a is AppOf<'regular.central-angle'> => a.binding.kind === 'regular.central-angle');
      b.stage(
        'native-axis',
        'Центр основания и высота',
        'Середина диаметра является центром правильного основания. Равные центральные углы делят полный угол на двенадцать частей. Высота правильной пирамиды проходит через центр основания и перпендикулярна его плоскости.',
        270,
        [centre, height, normal, ...angles],
        [
          b.intro(midpoint),
          ...angles.map((a) =>
            row(a, (n) => {
              const d = a.binding,
                gap = Math.abs(d.cycle.indexOf(d.first) - d.cycle.indexOf(d.second)),
                steps = Math.min(gap, d.cycle.length - gap);
              return `\\angle ${n.tex(d.first)}${n.tex(O)}${n.tex(d.second)}=${steps}\\cdot360^\\circ:12=${steps * 30}^\\circ`;
            }),
          ),
          row(height, (n) => `${n.line([height.binding.apex, O])}=${root(b.claim(height, 'length-sq').value)}`),
          row(normal, (n) => `${n.line([normal.binding.apex, O])}\\perp (${n.plane(normal.binding.base)})`),
        ],
      );
      const radius = one('regular.radius'),
        chord = one('regular.chord'),
        side = [radius.binding.cycle[0], radius.binding.cycle[1]] as const,
        r2 = b.claim(radius, 'length-sq').value,
        angle = b.input(radius, 'angle'),
        cosine = root(angle.value.cosSquared),
        diameter = [chord.binding.first, chord.binding.second] as const;
      b.stage(
        'native-diameter',
        'Радиус и диаметр основания',
        'Радиусы к соседним вершинам равны. Теорема косинусов с доказанным центральным углом выражает радиус через заданную сторону. Отрезок между противоположными вершинами является диаметром и равен двум радиусам.',
        280,
        [radius, chord],
        [
          row(radius, (n) => `${n.line(side)}^2=2\\cdot ${n.line([O, side[0]])}^2\\cdot(1-\\cos30^\\circ)`),
          row(
            radius,
            (n) => `${n.line([O, side[0]])}^2=${literal(b.inputLength(radius, side))}:\\left(2\\cdot\\left(1-${cosine}\\right)\\right)`,
          ),
          row(radius, (n) => `${n.line([O, side[0]])}^2=${literal(r2)},\\quad ${n.line([O, side[0]])}=${root(r2)}`),
          row(
            chord,
            (n) =>
              `${n.line(diameter)}=2\\cdot ${n.line([O, side[0]])}=2\\cdot\\left(${root(r2)}\\right)=${root(b.claim(chord, 'length-sq').value)}`,
          ),
        ],
      );
      const area = one('area.base-altitude'),
        orthogonal = one('perpendicular.plane-direction'),
        base = area.binding.triangle.filter((p) => p !== area.binding.vertex) as [string, string],
        base2 = b.inputLength(area, base),
        height2 = b.inputLength(area, [area.binding.vertex, area.binding.foot]);
      b.stage(
        'native-area',
        'Площадь сечения',
        'Высота пирамиды перпендикулярна диаметру в плоскости основания. Контур сечения является этим треугольником; его площадь равна половине произведения основания на доказанную высоту.',
        250,
        [goal],
        [
          row(orthogonal, (n) => `${n.line([area.binding.vertex, O])}\\perp ${n.line(base)}`),
          row(area, (n) => `S=\\dfrac{${n.line(base)}\\cdot ${n.line([area.binding.vertex, O])}}2`),
          row(
            area,
            () => `S=\\dfrac{\\left(${root(base2)}\\right)\\cdot ${root(height2)}}2=${root(b.claim(area, 'triangle-area-sq').value)}`,
          ),
        ],
      );
    } else {
      const metrics = b.topological().filter((a) => a.rule.startsWith('metric.') || a.rule === 'section.equal-length');
      const pythagoras = metrics.filter((a): a is AppOf<'metric.pythagoras'> => a.binding.kind === 'metric.pythagoras');
      if (
        pythagoras.length !== 1 ||
        metrics.some(
          (a) =>
            !['metric.pythagoras', 'metric.congruent-right-triangles', 'metric.equal-segment', 'section.equal-length'].includes(a.rule),
        )
      )
        return null;
      b.stage(
        'native-lengths',
        'Длины сторон сечения',
        metrics.some((app) => app.rule === 'metric.congruent-right-triangles')
          ? 'В прямоугольных треугольниках граней применяем теорему Пифагора. Треугольники с равными соответствующими катетами равны по двум сторонам и прямому углу; их соответствующие гипотенузы равны.'
          : 'При доказанном прямом угле применяем теорему Пифагора.',
        290,
        metrics,
        metrics.flatMap((a) => {
          const d = a.binding;
          if (d.kind === 'metric.pythagoras')
            return [
              b.pythagorasRow(a as AppOf<'metric.pythagoras'>),
              row(a, (n) => `${n.line([d.a, d.b])}=${root(b.claim(a, 'length-sq').value)}`),
            ];
          if (d.kind === 'metric.congruent-right-triangles')
            return [row(a, (n) => `\\triangle ${d.first.map(n.tex).join('')}\\cong\\triangle ${d.second.map(n.tex).join('')}`)];
          return [
            row(a, (n) => {
              const c = b.claim(a, 'length-sq');
              return `${n.line(c.segment)}=${root(c.value)}`;
            }),
          ];
        }),
      );
      const area = proof.applications.find(
        (a) => a.rule === 'area.equilateral' || a.rule === 'section.area-parallel-bases' || a.rule === 'section.area-rectangle',
      );
      if (!area) return null;
      const d = area.binding;
      if (d.kind === 'area.equilateral') {
        const side = [d.triangle[0], d.triangle[1]] as const,
          value = b.inputLength(area, side);
        b.stage(
          'native-area',
          'Площадь сечения',
          'Три доказанные стороны равны, поэтому контур является равносторонним треугольником. Его площадь равна √3/4 квадрата стороны.',
          180,
          [goal],
          [
            row(area, (n) => `${d.triangle.map((p, i) => n.line([p, d.triangle[(i + 1) % 3]])).join('=')}=${root(value)}`),
            row(area, (n) => `S=\\dfrac{\\sqrt3}{4}\\cdot ${n.line(side)}^2`),
            row(area, () => `S=\\dfrac{\\sqrt3}{4}\\cdot ${literal(value)}=${root(b.claim(area, 'triangle-area-sq').value)}`),
          ],
        );
      } else if (d.kind === 'section.area-parallel-bases') {
        const lengths = b.inputs(area).filter((c) => c.kind === 'length-sq');
        if (lengths.length !== 3 || !radEq(lengths[0].value, lengths[1].value)) return null;
        b.stage(
          'native-area',
          'Площадь сечения',
          'Противоположные основания параллельны и равны. Доказанный перпендикуляр задаёт высоту. В формуле полусуммы оснований равные основания сокращают множитель 2, поэтому площадь равна произведению основания на высоту.',
          290,
          [goal],
          [
            row(area, (n) => `${n.line(lengths[0].segment)}=${n.line(lengths[1].segment)}=${root(lengths[0].value)}`),
            row(area, (n) => `${n.line(lengths[2].segment)}\\perp ${n.line(lengths[0].segment)}`),
            row(
              area,
              (n) => `S=\\dfrac{(${n.line(lengths[0].segment)}+${n.line(lengths[1].segment)})\\cdot ${n.line(lengths[2].segment)}}2`,
            ),
            row(area, () => `S=${root(lengths[0].value)}\\cdot ${root(lengths[2].value)}=${root(b.claim(area, 'polygon-area-sq').value)}`),
          ],
        );
      } else if (d.kind === 'section.area-rectangle') {
        const shape = one('section.shape', (a) => a.binding.property === 'rectangle');
        const [a, c, e, f] = d.cycle;
        const rightAngles = shape.premises.flatMap((reference) => {
          const claim = b.output(reference);
          return claim.kind === 'orthogonal-directions' ? [{ reference, claim }] : [];
        });
        const rightAngle = rightAngles.length === 1 ? rightAngles[0] : undefined;
        const lengths = b.inputs(area).filter((c) => c.kind === 'length-sq');
        if (lengths.length !== 2) return null;
        b.stage(
          'native-area',
          'Площадь прямоугольника сечения',
          'Противоположные стороны сечения параллельны. Одна сторона перпендикулярна плоскости основания, поэтому перпендикулярна лежащей в ней соседней стороне. Параллелограмм с прямым углом является прямоугольником; его площадь равна произведению соседних сторон.',
          300,
          [goal],
          [
            row(shape, (n) => `${n.line([a, c])}\\parallel ${n.line([e, f])},\\quad ${n.line([c, e])}\\parallel ${n.line([f, a])}`),
            rightAngle
              ? row(
                  b.archive.get(rightAngle.reference.app)!,
                  (n) => `${n.line(rightAngle.claim.first)}\\perp ${n.line(rightAngle.claim.second)}`,
                  [rightAngle.claim],
                )
              : row(shape, (n) => `${n.line([a, c])}\\perp ${n.line([c, e])}`),
            row(area, (n) => `S=${n.line(lengths[0].segment)}\\cdot ${n.line(lengths[1].segment)}`),
            row(area, () => `S=${root(lengths[0].value)}\\cdot ${root(lengths[1].value)}=${root(b.claim(area, 'polygon-area-sq').value)}`),
          ],
        );
      } else return null;
    }
    const model = b.finish(4);
    return {
      ...model,
      stages: model.stages.map((stage) => {
        const segment = (line: LineRef, color: 'a' | 'b' | 'aux' = 'a') => ({ line, color });
        const triangle = (points: readonly string[], color: 'a' | 'b') => points.map((p, i) => segment([p, points[(i + 1) % 3]], color));
        if (stage.id === 'native-lengths')
          return {
            ...stage,
            witnesses: {
              segments: proof.applications.flatMap(({ binding: d }) =>
                d.kind === 'metric.congruent-right-triangles'
                  ? [...triangle(d.first, 'a'), ...triangle(d.second, 'b')]
                  : d.kind === 'metric.pythagoras'
                    ? triangle([d.at, d.a, d.b], 'a')
                    : [],
              ),
            },
          };
        if (stage.id === 'native-axis' || stage.id === 'native-diameter') {
          const centre = one('regular.centre').binding.centre,
            radius = one('regular.radius').binding,
            diameter = one('regular.chord').binding,
            height = one('pyramid.stated-height').binding;
          return {
            ...stage,
            witnesses: {
              polygons: [{ cycle: radius.cycle, color: 'aux' }],
              segments: [
                ...triangle([centre, radius.cycle[0], radius.cycle[1]], 'a'),
                segment([diameter.first, diameter.second], 'b'),
                segment([height.apex, centre], 'b'),
              ],
            },
          };
        }
        const altitude = proof.applications.find((a) => a.binding.kind === 'area.base-altitude');
        return {
          ...stage,
          witnesses: {
            polygons: [{ cycle, color: 'result', filled: true }],
            ...(stage.id === 'native-contour' && transportLines.length ? { segments: transportLines.map((line) => segment(line)) } : {}),
            ...(stage.id === 'native-area' && altitude?.binding.kind === 'area.base-altitude'
              ? { segments: [segment([altitude.binding.vertex, altitude.binding.foot], 'b')] }
              : {}),
          },
        };
      }),
    };
  } catch {
    return null;
  }
}
