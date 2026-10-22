/** A complete midline and directed-angle write-up over a checked convex midpoint contour. */
import { RAD_ONE, radAbs, radDiv, radEq, radFromInt } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Application, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { sectionCapability } from '../rules/sectionSources';
import { directedScaleValue } from '../rules/sectionRatios';
import { checkedTraceTeaching, sameLine } from './retainedTraceTeachingCore';
import type { SectionTeachingModel, TeachingRow } from './teachingModel';
import type { NamedWitnesses } from '../templates/witnesses';

export function structuralMidpointTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  const cap = sectionCapability(snapshot);
  if (
    cap?.family !== 'midpoint-section' ||
    cap.orbit !== 'cube-midpoint-hexagon' ||
    !snapshot.section ||
    (snapshot.section.kind !== 'section-kind' && !proof.applications.some((a) => a.rule === 'area.regular-fan')) ||
    !proof.applications.some((a) => a.rule === 'angle.scaled-rays')
  )
    return null;
  try {
    const b = checkedTraceTeaching(snapshot, proof, [
      'angle.equilateral',
      'angle.scaled-rays',
      'metric.congruent-right-triangles',
      'section.kind-goal',
      'regular.centre',
      'section.parallelogram-bimedian',
      'regular.radius',
      'area.equilateral',
      'area.regular-fan',
    ]);
    const { one, row, root, literal } = b;
    const goal = one('section.kind-goal');
    if (goal.binding.value !== 'regular-polygon' || goal.binding.cycle.length !== 6) return null;
    const { A, B, C, A1, C1, D1, M, N, K } = cap.roles;
    const midpoint = (a: string, c: string) => one('construction.midpoint', (app) => sameLine([app.binding.a, app.binding.b], [a, c]));
    const p = midpoint(C1, D1),
      q = midpoint(A1, D1),
      r = midpoint(A, A1),
      o = midpoint(A, C1);
    const P = p.binding.point,
      Q = q.binding.point,
      R = r.binding.point,
      O = o.binding.point;
    const membership = (point: string) =>
      one('section.parallel-membership', (app) => app.binding.point === point && app.binding.plane === snapshot.section!.plane);
    const pm = membership(P),
      om = membership(O),
      qm = membership(Q),
      rm = membership(R);
    const diagonal = one('section.diagonal-midpoints', (app) => app.binding.point === O),
      boundary = one('section.boundary');
    const cycle = boundary.binding.cycle;
    if (factKey({ kind: 'convex-polygon', cycle }) !== factKey({ kind: 'convex-polygon', cycle: goal.binding.cycle })) return null;
    b.stage(
      'structural-midpoint-opposite',
      'Середина противоположного ребра',
      'Даны середины трёх рёбер куба. Средняя линия грани задаёт направление в секущей плоскости. Диагональные сечения куба — параллелограммы; отрезок между серединами их противоположных сторон параллелен двум другим сторонам.',
      340,
      [pm],
      [
        b.intro(p),
        row(pm, (n) => `${n.line([N, K])}\\parallel ${n.line([B, C1])}\\parallel ${n.line([A, D1])}`),
        row(pm, (n) => `${n.line([M, P])}\\parallel ${n.line([A, D1])},\\quad ${n.tex(P)}\\in (${n.plane(snapshot.section!.plane)})`),
      ],
    );
    b.stage(
      'structural-midpoint-boundary',
      'Граница шестиугольного сечения',
      'Диагонали параллелограмма делятся пополам. Средние линии треугольников и перенос середин дают направления остальных отрезков. Через известную точку секущей плоскости прямая такого направления лежит в ней. На каждой из шести граней получаем полный отрезок сечения.',
      340,
      [boundary],
      [
        b.intro(o),
        b.intro(q),
        b.intro(r),
        row(diagonal, (n) => `${n.line([B, O])}=${n.line([O, D1])}`),
        row(om, (n) => `${n.line([M, O])}\\parallel ${n.line([B, C1])},\\quad ${n.tex(O)}\\in\\alpha`),
        row(rm, (n) => `${n.line([M, N])}\\parallel ${n.line([A, C])}\\parallel ${n.line([K, R])}`),
        row(qm, (n) => `${n.line([N, O])}\\parallel ${n.line([C, D1])}\\parallel ${n.line([B, A1])}\\parallel ${n.line([O, Q])}`),
        row(boundary, (n) => `\\Sigma=${cycle.map(n.tex).join('')}`),
      ],
    );
    const lengths = b.topological().filter((app) => app.rule.startsWith('metric.') || app.rule === 'section.scale-length');
    const lengthRows = (app: Application): TeachingRow[] => {
      const d = app.binding;
      if (d.kind === 'metric.pythagoras') return [b.pythagorasRow(app as Parameters<typeof b.pythagorasRow>[0])];
      if (d.kind === 'metric.congruent-right-triangles')
        return [
          row(
            app,
            (n) =>
              `\\triangle ${d.first.map(n.tex).join('')}\\cong\\triangle ${d.second.map(n.tex).join('')},\\quad ${n.line([d.first[1], d.first[2]])}=${n.line([d.second[1], d.second[2]])}`,
          ),
        ];
      if (d.kind === 'metric.equal-segment')
        return [row(app, (n) => `${n.line(d.second)}=${n.line(d.first)}=${root(b.claim(app, 'length-sq').value)}`)];
      if (d.kind === 'section.scale-length') {
        const relation = b.inputs(app).find((claim) => claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments');
        if (!relation || (relation.kind !== 'directed-scale' && relation.kind !== 'equal-directed-segments'))
          throw Error('Missing midline reading');
        const scale = directedScaleValue(relation, d.first, d.second);
        if (!scale) throw Error('Mismatched midline reading');
        return [
          row(
            app,
            (n) =>
              `${n.line(d.first)}=${literal(radAbs(scale))}\\cdot ${n.line(d.second)}=${literal(radAbs(scale))}\\cdot ${root(b.inputLength(app, d.second))}=${root(b.claim(app, 'length-sq').value)}`,
          ),
        ];
      }
      throw Error('Unreviewed structural metric');
    };
    let chunk = 0;
    for (let start = 0; start < lengths.length; start += 9) {
      const batch = lengths.slice(start, start + 9);
      b.stage(
        `structural-midpoint-lengths-${chunk}`,
        chunk++ === 0 ? 'Общая длина диагоналей граней' : 'Длины средних линий сечения',
        'У прямоугольных треугольников в гранях куба соответствующие катеты равны, поэтому гипотенузы равны. Одну диагональ находим по Пифагору. Доказанные средние линии равны половинам соответствующих диагоналей; равные отрезки и направленные коэффициенты переносят уже найденную длину.',
        340,
        batch,
        batch.flatMap(lengthRows),
      );
    }
    const equilateral = b.topological().filter((app) => app.binding.kind === 'angle.equilateral');
    b.stage(
      'structural-midpoint-reference',
      'Углы опорного равностороннего треугольника',
      'Три стороны опорного треугольника — доказанно равные диагонали граней куба. Поэтому треугольник равносторонний и каждый его угол равен 60°. Эти углы переносим на стороны сечения, учитывая направления лучей.',
      340,
      equilateral,
      equilateral.map((app) =>
        row(app, (n) => {
          if (app.binding.kind !== 'angle.equilateral') throw Error('Expected equilateral angle');
          const { at, a, b } = app.binding;
          return `\\angle ${n.tex(a)}${n.tex(at)}${n.tex(b)}=60^\\circ`;
        }),
      ),
    );
    const transfers = b.topological().filter((app) => app.binding.kind === 'angle.scaled-rays');
    if (transfers.length !== cycle.length) return null;
    for (const point of cycle)
      if (!transfers.some((app) => app.binding.kind === 'angle.scaled-rays' && app.binding.at === point)) return null;
    for (let start = 0; start < transfers.length; start += 2) {
      const batch = transfers.slice(start, start + 2),
        last = start + 2 >= transfers.length;
      const rows = batch.flatMap((app) => {
        if (app.binding.kind !== 'angle.scaled-rays') throw Error('Expected directed angle transfer');
        const {
          at,
          a,
          b: end,
          reference: [o, u, v],
        } = app.binding;
        const relations = [
          [at, a],
          [o, u],
          [at, end],
          [o, v],
        ] as const;
        const pairRows = [0, 2].map((i) =>
          row(app, (n) => {
            const first = relations[i],
              second = relations[i + 1];
            const scales = b
              .inputs(app)
              .flatMap((claim) =>
                claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments'
                  ? [directedScaleValue(claim, first, second)]
                  : [],
              )
              .filter((t) => t !== null);
            if (scales.length !== 1) throw Error('Missing signed ray correspondence');
            return `\\overrightarrow{${n.line(first)}}=${literal(scales[0])}\\,\\overrightarrow{${n.line(second)}}`;
          }),
        );
        const angle = b.claim(app, 'angle');
        if (angle.value.cosSign !== -1 || !radEq(angle.value.cosSquared, radDiv(RAD_ONE, radFromInt(4))!))
          throw Error('Expected checked supplement of sixty degrees');
        return [...pairRows, row(app, (n) => `\\angle ${n.tex(a)}${n.tex(at)}${n.tex(end)}=180^\\circ-60^\\circ=120^\\circ`)];
      });
      if (last)
        rows.push(
          row(goal, (n) => `${n.line([cycle[0], cycle[1]])}=\\cdots=${n.line([cycle.at(-1)!, cycle[0]])},\\quad \\alpha_i=120^\\circ`),
        );
      b.stage(
        `structural-midpoint-angles-${start}`,
        last ? 'Правильный шестиугольник сечения' : 'Углы сечения при вершинах {{0}} и {{1}}',
        last
          ? 'Средние линии и равные параллельные стороны дают направленные равенства. Коэффициенты разных знаков обращают один луч: угол смежный с углом 60° равен 120°. Полный выпуклый контур имеет шесть равных сторон и шесть равных углов, поэтому это правильный шестиугольник.'
          : 'Средние линии и равные параллельные стороны диагональных параллелограммов дают указанные направленные равенства. Два коэффициента имеют разные знаки: один луч обращён. Поэтому внутренний угол сечения смежный с углом опорного равностороннего треугольника 60° и равен 120°.',
        340,
        last ? [goal] : batch,
        rows,
      );
    }
    if (snapshot.section.kind === 'section') {
      const centre = one('regular.centre'),
        radii = b.topological().filter((a) => a.rule === 'regular.radius');
      const area = one('area.equilateral'),
        fan = one('area.regular-fan'),
        answer = one('section.area-goal');
      const H = centre.binding.centre,
        central = area.binding.triangle;
      if (fan.binding.centre !== H || !central.includes(H) || radii.length !== 2) return null;
      const bimedian = proof.applications.find(
        (a): a is import('./retainedTraceTeachingCore').AppOf<'section.parallelogram-bimedian'> =>
          a.binding.kind === 'section.parallelogram-bimedian' && a.binding.centre === H,
      );
      const intro = bimedian ? null : one('construction.midpoint', (app) => app.binding.point === H);
      const side = [cycle[0], cycle[1]] as const,
        R = b.inputLength(radii[0], side);
      b.stage(
        'structural-midpoint-centre',
        'Центр правильного шестиугольника',
        'Центральная симметрия параллелограмма переводит середины противоположных сторон друг в друга. Поэтому уже построенный центр делит пополам диагональ шестиугольника и является его центром. Центральный угол равен 60°; центральный треугольник равносторонний, поэтому радиус равен стороне.',
        340,
        [...radii],
        [
          ...(bimedian
            ? [
                row(
                  bimedian,
                  (n) =>
                    `${n.tex(H)}\\in ${n.line([bimedian.binding.first, bimedian.binding.second])},\\quad ${n.line([bimedian.binding.first, H])}=${n.line([H, bimedian.binding.second])}`,
                ),
              ]
            : [b.intro(intro!)]),
          row(centre, (n) => `\\angle ${n.tex(cycle[0])}${n.tex(H)}${n.tex(cycle[1])}=360^\\circ:6=60^\\circ`),
          ...radii.map((app) =>
            row(app, (n) => {
              if (app.binding.kind !== 'regular.radius') throw Error('Expected radius');
              return `${n.line([H, app.binding.vertex])}=${n.line(side)}=${root(R)}`;
            }),
          ),
        ],
      );
      const centralArea = b.claim(area, 'triangle-area-sq').value,
        polygonArea = b.claim(fan, 'polygon-area-sq').value;
      b.stage(
        'structural-midpoint-area',
        'Площадь правильного шестиугольника',
        'Отрезки от центра ко всем вершинам разбивают полный выпуклый контур на шесть равных равносторонних треугольников. Находим площадь одного по стороне и складываем шесть равных площадей.',
        340,
        [answer],
        [
          row(area, (n) => `S_{${central.map(n.tex).join('')}}=\\dfrac{\\sqrt3}{4}\\cdot \\left(${root(R)}\\right)^2=${root(centralArea)}`),
          row(fan, () => `S=6\\cdot ${root(centralArea)}`),
          row(answer, () => `S=${root(polygonArea)}`),
        ],
      );
    }
    const model = b.finish(snapshot.section.kind === 'section' ? 11 : 9);
    const segments = (lines: readonly LineRef[], color: 'a' | 'b' | 'aux') => lines.map((line) => ({ line, color }));
    return {
      ...model,
      stages: model.stages.map((stage) => {
        let witnesses: NamedWitnesses | undefined;
        const apps = stage.applications.map((id) => b.archive.get(id)!);
        if (stage.id === 'structural-midpoint-centre' || stage.id === 'structural-midpoint-area') {
          const fan = one('area.regular-fan');
          witnesses = {
            polygons: [
              { cycle, color: 'result', filled: true },
              ...(stage.id === 'structural-midpoint-centre'
                ? proof.applications.flatMap(({ binding }) =>
                    binding.kind === 'section.parallelogram-bimedian' ? [{ cycle: binding.cycle, color: 'aux' as const }] : [],
                  )
                : []),
            ],
            segments: [
              ...cycle.map((p) => ({ line: [fan.binding.centre, p] as LineRef, color: 'aux' as const })),
              ...(stage.id === 'structural-midpoint-centre'
                ? proof.applications.flatMap(({ binding }) =>
                    binding.kind === 'section.parallelogram-bimedian'
                      ? [
                          { line: [binding.cycle[0], binding.cycle[2]] as LineRef, color: 'a' as const },
                          { line: [binding.first, binding.second] as LineRef, color: 'b' as const },
                        ]
                      : [],
                  )
                : []),
            ],
          };
        } else if (stage.id === 'structural-midpoint-opposite')
          witnesses = {
            segments: [
              ...segments(
                [
                  [C, N],
                  [C, K],
                  [B, C1],
                  [A, D1],
                ],
                'aux',
              ),
              ...segments(
                [
                  [N, K],
                  [M, P],
                ],
                'a',
              ),
            ],
          };
        else if (stage.id === 'structural-midpoint-boundary')
          witnesses = {
            polygons: [{ cycle, color: 'result', filled: true }],
            segments: segments(
              [
                [A, C1],
                [B, D1],
                [M, O],
                [N, O],
                [O, Q],
              ],
              'aux',
            ),
          };
        else if (stage.id.startsWith('structural-midpoint-lengths')) {
          const congruence = apps.find((app) => app.binding.kind === 'metric.congruent-right-triangles');
          const measured = apps.flatMap((app) => app.outputs.flatMap((claim) => (claim.kind === 'length-sq' ? [claim.segment] : [])));
          if (congruence?.binding.kind === 'metric.congruent-right-triangles') {
            const d = congruence.binding;
            witnesses = {
              polygons: [
                { cycle: d.first, color: 'a' },
                { cycle: d.second, color: 'b' },
              ],
              segments: segments(measured, 'aux'),
              angles: [
                { at: d.first[0], first: d.first[1], second: d.first[2], color: 'a' },
                { at: d.second[0], first: d.second[1], second: d.second[2], color: 'b' },
              ],
            };
          }
        } else if (stage.id === 'structural-midpoint-reference') {
          const app = equilateral[0];
          if (app.binding.kind !== 'angle.equilateral') throw Error('Expected reference triangle');
          witnesses = { polygons: [{ cycle: [app.binding.at, app.binding.a, app.binding.b], color: 'b' }] };
        } else if (stage.id.startsWith('structural-midpoint-angles')) {
          const bindings = apps.flatMap((app) => (app.binding.kind === 'angle.scaled-rays' ? [app.binding] : []));
          witnesses = {
            polygons: [
              { cycle, color: lastStage(stage.id, transfers.length) ? 'result' : 'aux', filled: lastStage(stage.id, transfers.length) },
            ],
            segments: bindings.flatMap((d) => [
              ...segments(
                [
                  [d.at, d.a],
                  [d.at, d.b],
                ],
                'a',
              ),
              ...segments(
                [
                  [d.reference[0], d.reference[1]],
                  [d.reference[0], d.reference[2]],
                ],
                'b',
              ),
            ]),
            angles: bindings.flatMap((d) => [
              { at: d.at, first: d.a, second: d.b, color: 'a' as const },
              { at: d.reference[0], first: d.reference[1], second: d.reference[2], color: 'b' as const },
            ]),
          };
        }
        const titlePoints =
          stage.id.startsWith('structural-midpoint-angles') && !lastStage(stage.id, transfers.length)
            ? apps.flatMap((app) => (app.binding.kind === 'angle.scaled-rays' ? [app.binding.at] : []))
            : undefined;
        return { ...stage, ...(witnesses ? { witnesses } : {}), ...(titlePoints ? { titlePoints } : {}) };
      }),
    };
  } catch {
    return null;
  }
}
function lastStage(id: string, count: number) {
  return id === `structural-midpoint-angles-${Math.floor((count - 1) / 2) * 2}`;
}
