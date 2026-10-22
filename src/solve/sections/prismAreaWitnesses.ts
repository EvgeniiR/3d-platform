/** Each compact prism stage owns the geometry of its explanation, including repeated visits. */
import type { LineRef } from '../claim/types';
import type { NamedWitnesses } from '../templates/witnesses';
import { sameLine, type TraceTeaching } from './retainedTraceTeachingCore';
import type { SectionTeachingModel } from './teachingModel';
import type { hexagonalPrismContour } from './hexagonalPrismTeaching';

export function prismAreaWitnesses(model: SectionTeachingModel, contour: ReturnType<typeof hexagonalPrismContour>): SectionTeachingModel {
  const { b, A, C, D, E, F, A1, B1, C1, F1, O, T, P, Q } = contour;
  const edges = (lines: readonly LineRef[], color: 'a' | 'b' | 'aux' = 'a') => lines.map((line) => ({ line, color }));
  const cycle = b.one('section.boundary').binding.cycle;
  return prismStripWitnesses(
    {
      ...model,
      stages: model.stages.map((stage) => {
        let witnesses: NamedWitnesses | undefined;
        if (stage.id === 'hexagonal-prism-centre')
          witnesses = {
            segments: [
              ...edges(
                [
                  [A1, B1],
                  [D, E],
                ],
                'b',
              ),
              ...edges(
                [
                  [A, D],
                  [A1, D],
                  [A, A1],
                  [O, C],
                  [C, C1],
                ],
                'aux',
              ),
              ...edges([
                [O, T],
                [T, P],
                [C, P],
                [O, C],
              ]),
            ],
          };
        else if (stage.id === 'hexagonal-prism-midpoints')
          witnesses = {
            polygons: [{ cycle, color: 'result', filled: true }],
            segments: [
              ...edges(
                [
                  [F, F1],
                  [O, F],
                  [O, T],
                ],
                'aux',
              ),
              ...edges(
                [
                  [F, Q],
                  [T, Q],
                ],
                'b',
              ),
            ],
          };

        return witnesses ? { ...stage, witnesses } : stage;
      }),
    },
    b,
  );
}

/** Strip witnesses depend only on the retained partition and metric applications. */
export function prismStripWitnesses(model: SectionTeachingModel, b: TraceTeaching): SectionTeachingModel {
  const edges = (lines: readonly LineRef[]) => lines.map((line) => ({ line, color: 'a' as const }));
  return {
    ...model,
    stages: model.stages.map((stage) => {
      let witnesses: NamedWitnesses | undefined;
      const applications = stage.applications.map((id) => b.archive.get(id)!);
      if (stage.id.startsWith('prism-projection-')) {
        const projection = b.one('section.area-projection').binding;
        if (stage.id === 'prism-projection-base') {
          const triangle = b.one('area.equilateral').binding.triangle;
          witnesses = {
            polygons: [
              { cycle: projection.projected, color: 'aux' },
              { cycle: triangle, color: 'a', filled: true },
            ],
          };
        } else if (stage.id === 'prism-projection-feet') {
          const feet = b.topological().flatMap((app) => (app.binding.kind === 'projection.foot-plane' ? [app.binding] : []));
          witnesses = {
            polygons: [
              { cycle: projection.cycle, color: 'a' },
              { cycle: projection.projected, color: 'b' },
            ],
            segments: feet.map((foot) => ({ line: [foot.point, foot.foot] as const, color: 'aux' })),
          };
        } else if (stage.id === 'prism-projection-area') {
          witnesses = {
            polygons: [
              { cycle: projection.cycle, color: 'a', filled: true },
              { cycle: projection.projected, color: 'b', filled: true },
            ],
          };
        } else {
          const three = b.one('perpendicular.three').binding;
          const other = three.line.find((point) => point !== three.foot)!;
          witnesses = {
            segments: [
              { line: [three.point, three.projection], color: 'aux' },
              { line: [three.projection, three.foot], color: 'b' },
              { line: [three.point, three.foot], color: 'a' },
              { line: three.line, color: 'a' },
            ],
            angles: [
              ...(stage.id === 'prism-projection-angle'
                ? [{ at: three.foot, first: three.projection, second: three.point, color: 'result' as const }]
                : [
                    { at: three.foot, first: three.projection, second: other, color: 'aux' as const },
                    { at: three.foot, first: three.point, second: other, color: 'aux' as const },
                  ]),
              { at: three.projection, first: three.point, second: three.foot, color: 'aux' },
            ],
          };
        }
      } else if (stage.id === 'prism-strip-partition' || stage.id === 'prism-strip-area') {
        const strip = b.one('section.area-trapezoid-strip').binding;
        witnesses = {
          polygons: strip.parts.map((part, i) => ({ cycle: part, color: i === 0 ? 'a' : 'b', filled: true })),
          ...(stage.id === 'prism-strip-area' ? { segments: [{ line: strip.transversal, color: 'aux' as const }] } : {}),
        };
      } else if (stage.id.startsWith('prism-strip-metric')) {
        const altitudes = applications.filter((app) => app.binding.kind === 'regular.side-altitude');
        const altitude = altitudes[0];
        if (altitude?.binding.kind === 'regular.side-altitude') {
          const lines: LineRef[] = [];
          const angles: NonNullable<NamedWitnesses['angles']>[number][] = [];
          for (const app of altitudes)
            if (app.binding.kind === 'regular.side-altitude') {
              const d = app.binding;
              lines.push([d.vertex, d.foot], d.side);
              const other = d.side.find((id) => id !== d.foot);
              if (other) angles.push({ at: d.foot, first: d.vertex, second: other, color: 'aux' });
            }
          for (const app of applications)
            if (app.binding.kind === 'metric.pythagoras') {
              const { at, a, b } = app.binding;
              lines.push([at, a], [at, b], [a, b]);
              angles.push({ at, first: a, second: b, color: 'aux' });
            }
          const three = applications.find((app) => app.binding.kind === 'perpendicular.three');
          if (three?.binding.kind === 'perpendicular.three') {
            const t = three.binding;
            lines.push([t.point, t.projection], [t.projection, t.foot], [t.point, t.foot], t.line);
            angles.push({ at: t.projection, first: t.point, second: t.foot, color: 'aux' });
          }
          const uniqueAngles = [
            ...new Map(
              angles.map((angle) => [JSON.stringify([angle.at, ...[angle.first, angle.second].sort(), angle.color]), angle]),
            ).values(),
          ];
          witnesses = {
            segments: edges(lines).map((edge) => {
              if (three?.binding.kind !== 'perpendicular.three') return edge;
              const t = three.binding;
              return {
                ...edge,
                color: sameLine(edge.line, [t.point, t.projection])
                  ? ('aux' as const)
                  : sameLine(edge.line, [t.projection, t.foot]) || sameLine(edge.line, t.line)
                    ? ('b' as const)
                    : edge.color,
              };
            }),
            angles: uniqueAngles,
          };
        }
      }
      return witnesses ? { ...stage, witnesses } : stage;
    }),
  };
}
