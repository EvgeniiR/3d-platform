import { appendPrismPartitionTeaching } from './prismPartitionTeaching';
import { appendPrismProjectionTeaching } from './prismProjectionTeaching';
import { sectionCapability } from '../rules/sectionSources';
/** Face traces and signed chord intersections feed the same checked prism strip stages. */
import { productSubstitutionTex, quotientSubstitutionTex } from '../helpers';
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { factKey } from '../claim/identity';
import { regularTransversalFactors } from '../rules/regularTransversal';
import { parallelogramTraceCarriers } from '../rules/sectionParallelogramTrace';
import { checkedTraceTeaching, sameLine } from './retainedTraceTeachingCore';
import { appendPrismStripTeaching } from './prismStripTeaching';
import { prismStripWitnesses } from './prismAreaWitnesses';
import type { SectionTeachingModel, TeachingRow } from './teachingModel';
import type { NamedWitnesses } from '../templates/witnesses';

export function tracePrismAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (
    !proof.applications.some((a) =>
      ['section.area-trapezoid-strip', 'section.area-projection', 'section.area-partition'].includes(a.rule),
    ) ||
    !proof.applications.some((a) => a.rule === 'regular.transversal-division')
  )
    return null;
  try {
    const b = checkedTraceTeaching(snapshot, proof, [
      'regular.transversal-direction',
      'regular.transversal-division',
      'regular.parallel-chords',
      'regular.side-altitude',
      'section.parallelogram-trace-direction',
      'section.parallelogram-trace-division',
      'section.polygon-partition',
      'section.area-partition',
      'section.area-trapezoid-strip',
      'area.equilateral',
      'area.regular-fan',
      'angle.right-ratio',
      'angle.linear-dihedral',
      'angle.planes',
      'section.area-projection',
      'polygon.projection-convex',
      'projection.division',
      'regular.radius',
      'regular.centre',
    ]);
    const { one, row, literal } = b;
    const boundary = one('section.boundary');
    const area = proof.applications.find((app) =>
      ['section.area-trapezoid-strip', 'section.area-projection', 'section.area-partition'].includes(app.rule),
    )!;
    if (
      area.binding.kind !== 'section.area-trapezoid-strip' &&
      area.binding.kind !== 'section.area-projection' &&
      area.binding.kind !== 'section.area-partition'
    )
      return null;
    const bases =
      area.binding.kind === 'section.area-trapezoid-strip'
        ? [area.binding.bases[0], area.binding.bases[2]]
        : boundary.binding.cycle.flatMap((point, i) => {
            const line = [point, boundary.binding.cycle[(i + 1) % boundary.binding.cycle.length]] as const;
            return snapshot.figure?.kind === 'regular-prism' &&
              [snapshot.figure.bottom, snapshot.figure.top].some((cycle) => line.every((p) => cycle.includes(p)))
              ? [line]
              : [];
          });
    if (snapshot.figure?.kind !== 'regular-prism' || snapshot.figure.bottom.length !== 6 || boundary.binding.cycle.length !== 6)
      return null;
    if (
      factKey({ kind: 'convex-polygon', cycle: area.binding.cycle }) !== factKey({ kind: 'convex-polygon', cycle: boundary.binding.cycle })
    )
      return null;
    const faces = b.topological().filter((app) => app.binding.kind === 'section.parallelogram-trace-division');
    if (faces.length !== 2) return null;
    const traces = faces.map((face) => {
      if (face.binding.kind !== 'section.parallelogram-trace-division') throw Error('Expected face trace');
      const d = face.binding,
        [first, second, target] = parallelogramTraceCarriers(d);
      if (d.second !== second[1] || target.includes(d.point)) throw Error('Trace motif needs a full lateral-edge share');
      const chord = one('regular.transversal-division', (app) => app.binding.point === d.first && sameLine(app.binding.second, first));
      const c = chord.binding;
      const reversed = c.second[0] !== first[0];
      const factors = regularTransversalFactors(c.cycle, c.first, c.second);
      if (!factors || radIsZero(factors.t) || radEq(factors.t, RAD_ONE)) throw Error('Trace needs an exterior chord intersection');
      const direction = one(
        'regular.transversal-direction',
        (app) => sameLine(app.binding.first, c.first) && sameLine(app.binding.second, c.second),
      );
      const meet = one('construction.line-intersection', (app) => app.binding.point === c.point);
      const corner = one('construction.line-intersection', (app) => app.binding.point === d.point);
      if (
        ![meet.binding.first, meet.binding.second].some((line) => sameLine(line, c.first)) ||
        ![meet.binding.first, meet.binding.second].some((line) => sameLine(line, c.second))
      )
        throw Error('Chord construction has different carriers');
      if (
        ![corner.binding.first, corner.binding.second].some((line) => sameLine(line, [d.first, d.second])) ||
        ![corner.binding.first, corner.binding.second].some((line) => sameLine(line, target))
      )
        throw Error('Corner construction has different carriers');
      const member = one(
        'incidence.point-on-contained-line',
        (app) => app.binding.point === d.point && app.binding.plane === boundary.binding.plane,
      );
      return { face, d, first, second, target, chord, c, factors, direction, meet, corner, member, reversed };
    });
    if (
      !traces.every((t) => bases.some((line) => sameLine(line, t.c.first))) ||
      !traces.every((t) => boundary.binding.cycle.includes(t.d.point))
    )
      return null;
    const otherBase = bases.find((line) => !sameLine(line, traces[0].c.first));
    if (!otherBase) return null;
    const parallel = b
      .topological()
      .find((app) =>
        app.outputs.some(
          (claim) =>
            claim.kind === 'parallel-directions' &&
            ((sameLine(claim.first, traces[0].c.first) && sameLine(claim.second, otherBase)) ||
              (sameLine(claim.second, traces[0].c.first) && sameLine(claim.first, otherBase))),
        ),
      );
    if (!parallel && area.binding.kind === 'section.area-trapezoid-strip') return null;
    const lineInPlane = b
      .topological()
      .find((app) =>
        app.outputs.some(
          (claim) => claim.kind === 'line-in-plane' && sameLine(claim.line, traces[0].c.first) && claim.plane === boundary.binding.plane,
        ),
      );
    if (!lineInPlane) throw Error('The lower trace lacks its retained plane incidence');
    for (const [i, t] of traces.entries()) {
      const { c, factors, meet, chord, d, corner, face, target } = t,
        [a, v, r, s] = factors.degrees,
        [uVal, vVal, rVal, sVal] = factors.sines;
      const baseRows: TeachingRow[] = [];
      if (i === 0 && parallel)
        baseRows.push(
          row(
            lineInPlane,
            (n) =>
              `${n.line(c.first)}\\parallel ${n.line(otherBase)},\\quad ${n.line(c.first)}\\subset (${n.plane(boundary.binding.plane)})`,
          ),
        );
      baseRows.push(row(meet, (n) => `|\\sin ${s}^\\circ|>0,\\quad ${n.tex(c.point)}=${n.line(c.first)}\\cap ${n.line(c.second)}`));
      baseRows.push(
        row(chord, () => `u_{${i + 1}}=\\sin(${a}^\\circ)=${literal(uVal)},\\quad r_{${i + 1}}=\\sin(${r}^\\circ)=${literal(rVal)}`),
      );
      baseRows.push(
        row(chord, () => `v_{${i + 1}}=\\sin(${v}^\\circ)=${literal(vVal)},\\quad s_{${i + 1}}=\\sin(${s}^\\circ)=${literal(sVal)}`),
      );
      baseRows.push(
        row(chord, (n) => `\\dfrac{${n.line([c.second[0], c.first[0]])}}{${n.line(c.second)}}=\\dfrac{|u_{${i + 1}}|}{|r_{${i + 1}}|}`),
        row(chord, (n) => {
          const angle = (first: string) => `\\angle(\\overrightarrow{${first}},\\overrightarrow{${n.line(c.first)}})`;
          return `q_{${i + 1}}=\\dfrac{\\sin ${angle(n.line([c.second[0], c.first[0]]))}}{\\sin ${angle(n.line(c.second))}}=\\operatorname{sgn}(u_{${i + 1}}/r_{${i + 1}})\\dfrac{v_{${i + 1}}}{s_{${i + 1}}}`;
        }),
        row(
          chord,
          (n) =>
            `\\dfrac{\\overline{${n.line([c.second[0], c.point])}}}{\\overline{${n.line(c.second)}}}=\\dfrac{${n.line([c.second[0], c.first[0]])}}{${n.line(c.second)}}q_{${i + 1}}`,
        ),
      );
      baseRows.push(
        row(
          chord,
          (n) =>
            `p_{${i + 1}}=\\dfrac{\\overline{${n.line([c.second[0], c.point])}}}{\\overline{${n.line(c.second)}}}=\\dfrac{u_{${i + 1}}v_{${i + 1}}}{r_{${i + 1}}s_{${i + 1}}}`,
        ),
      );
      baseRows.push(
        row(
          chord,
          () =>
            `p_{${i + 1}}=${quotientSubstitutionTex([{ tex: productSubstitutionTex([uVal, vVal]) }], [productSubstitutionTex([rVal, sVal])])}=${literal(factors.t)}`,
        ),
      );
      b.stage(
        `prism-trace-base-${i}`,
        'Точка пересечения: {{0}}',
        'Ненулевой синус исключает параллельность прямых. Вписанные углы определяют отношения хорд; направленная теорема синусов в указанном треугольнике даёт произведение со знаком.',
        340,
        [...(i === 0 && parallel ? [lineInPlane, parallel] : []), chord],
        baseRows,
      );
      const [f, g, , e] = d.cycle;
      const triangles =
        d.mode === 'adjacent'
          ? [
              [d.first, g, d.point],
              [d.first, f, d.second],
            ]
          : [
              [d.point, f, d.first],
              [d.point, e, d.second],
            ];
      const value = b.claim(face, 'division');
      const share = t.reversed ? radSub(RAD_ONE, factors.t) : factors.t;
      const pSymbol = t.reversed ? `p_{${i + 1}}^{\\prime}` : `p_{${i + 1}}`;
      const faceRows = [
        ...(t.reversed ? [row(face, () => `${pSymbol}=1-p_{${i + 1}}=1-(${literal(factors.t)})=${literal(share)}`)] : []),
        b.intro(corner),
        row(face, (n) => `\\triangle ${triangles[0].map(n.tex).join('')}\\sim\\triangle ${triangles[1].map(n.tex).join('')}`),
        row(face, (n) => `x_{${i + 1}}=\\dfrac{\\overline{${n.line([target[0], d.point])}}}{\\overline{${n.line(target)}}}`),
        row(
          face,
          (n) =>
            `x_{${i + 1}}=${quotientSubstitutionTex([{ tex: d.mode === 'adjacent' ? `${literal(share)}-1` : literal(share) }], [d.mode === 'adjacent' ? literal(share) : `${literal(share)}-1`])}=${literal(value.t)},\\quad ${n.tex(d.point)}\\in (${n.plane(boundary.binding.plane)})`,
        ),
      ];
      faceRows.splice(
        faceRows.length - 1,
        0,
        row(
          face,
          () => `x_{${i + 1}}=${d.mode === 'adjacent' ? `\\dfrac{${pSymbol}-1}{${pSymbol}}` : `\\dfrac{${pSymbol}}{${pSymbol}-1}`}`,
        ),
      );
      if (i === traces.length - 1) faceRows.push(row(boundary, (n) => `\\Sigma=${boundary.binding.cycle.map(n.tex).join('')}`));
      b.stage(
        `prism-trace-corner-${i}`,
        'Вершина на боковом ребре: {{0}}',
        'Грань — параллелограмм: параллельные стороны дают указанные подобные треугольники. Вторая доля равна 1 в вершине. Ненулевой знаменатель исключает параллельность. След соединяет две точки секущей плоскости. Полные следы на гранях замыкают всё сечение по выпуклости.',
        340,
        [face, t.member, ...(i === traces.length - 1 ? [boundary] : [])],
        faceRows,
      );
    }
    const capability = sectionCapability(snapshot);
    const fan = b.topological().find((app) => app.binding.kind === 'area.regular-fan');
    const model =
      area.binding.kind === 'section.area-partition'
        ? appendPrismPartitionTeaching(b)
        : area.binding.kind === 'section.area-projection'
          ? capability?.family === 'midpoint-section' && fan?.binding.kind === 'area.regular-fan'
            ? appendPrismProjectionTeaching(
                b,
                { ...capability.roles, O: fan.binding.centre } as Record<'A' | 'B' | 'D' | 'E' | 'A1' | 'O', string>,
                true,
              )
            : null
          : appendPrismStripTeaching(b);
    if (!model) return null;
    return prismStripWitnesses(
      {
        ...model,
        stages: model.stages.map((stage) => {
          for (const [i, t] of traces.entries()) {
            if (stage.id === `prism-trace-base-${i}`) {
              const triangle = [t.c.second[0], t.c.first[0], t.c.point];
              const witnesses: NamedWitnesses = {
                polygons: [{ cycle: triangle, color: 'a' }],
                segments: [{ line: t.c.second, color: 'b' }],
              };
              return { ...stage, titlePoints: [t.c.point], witnesses };
            }
            if (stage.id === `prism-trace-corner-${i}`) {
              const [a, c, , e] = t.d.cycle;
              const triangles =
                t.d.mode === 'adjacent'
                  ? [
                      [t.d.first, c, t.d.point],
                      [t.d.first, a, t.d.second],
                    ]
                  : [
                      [t.d.point, a, t.d.first],
                      [t.d.point, e, t.d.second],
                    ];
              const witnesses: NamedWitnesses = {
                polygons: [
                  ...triangles.map((cycle, j) => ({ cycle, color: j === 0 ? ('a' as const) : ('b' as const) })),
                  ...(i === traces.length - 1 ? [{ cycle: boundary.binding.cycle, color: 'result' as const }] : []),
                ],
              };
              return { ...stage, titlePoints: [t.d.point], witnesses };
            }
          }
          return stage;
        }),
      },
      b,
    );
  } catch {
    return null;
  }
}
