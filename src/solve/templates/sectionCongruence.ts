/** Literal equality and the SSS/share/SAS reason for checked corresponding cevians. */
import { tr } from '../../i18n/messages';
import type { Application, LineRef, Triple } from '../claim/types';
import { createMathNames } from './math';
import type { AngleFragmentRenderer } from './angleTypes';
const CONGRUENCE_NOTES = {
  'metric.congruent-right-triangles': 'Прямоугольные треугольники равны по двум катетам, поэтому равны и их гипотенузы.',
  'section.pyramid-lateral-congruence':
    'Все радиусы правильного основания равны. Прямоугольные треугольники с общей высотой имеют равные катеты, поэтому их гипотенузы равны; стороны основания также равны.',
  'section.congruent-cevians':
    'Треугольники равны по трём сторонам. Равные направленные доли дают равные отрезки из соответствующих вершин. Поэтому меньшие треугольники равны по двум сторонам и углу между ними; соответствующие стороны равны.',
} as const;
export const isEqualSegment = (app: Application): boolean => app.binding.kind === 'metric.equal-segment';
export const isCongruence = (app: Application): boolean => app.binding.kind === 'metric.congruent-right-triangles';

const refKey = (ref: LineRef) => [...ref].sort().join('\0');
const hypotenusesOf = (applications: readonly Application[]) =>
  applications.filter(isCongruence).flatMap((member) =>
    member.binding.kind === 'metric.congruent-right-triangles'
      ? [[member.binding.first, member.binding.second] as const].map(
          ([[, a, c], [, u, v]]) =>
            [
              [a, c],
              [u, v],
            ] as const,
        )
      : [],
  );
/** Whether the equal-segment transfers of the step already state every pair of hypotenuses its congruences equate. */
const hypotenusesTransferred = (applications: readonly Application[]): boolean => {
  const stated = new Set(
    applications.flatMap((member) =>
      member.binding.kind === 'metric.equal-segment' ? [refKey(member.binding.first) + '|' + refKey(member.binding.second)] : [],
    ),
  );
  return hypotenusesOf(applications).every(([x, y]) => stated.has(refKey(x) + '|' + refKey(y)) || stated.has(refKey(y) + '|' + refKey(x)));
};

/**
 * Rows the congruences of one step save by sharing their lines: the first prints three rows for all of them, and none for
 * the hypotenuses that the equal-segment transfers of the step state anyway.
 */
export const congruenceRowSavings = (applications: readonly Application[]): number => {
  const count = applications.filter(isCongruence).length;
  return count ? 3 * (count - 1) + (hypotenusesTransferred(applications) ? 1 : 0) : 0;
};

/** Rows the equal-segment transfers of one step save by printing one chain per length: all but the first take none. */
export const equalSegmentRowSavings = (applications: readonly Application[]): number =>
  Math.max(0, applications.filter(isEqualSegment).length - 1);

/** Equalities `x = y` joined into chains by their shared members: `AA₁=AB` and `AD=AB` give `AA₁, AB, AD`. */
function equalityChains(pairs: readonly (readonly [string, string])[]): string[][] {
  const chains: string[][] = [];
  for (const [x, y] of pairs) {
    const touching = chains.filter((chain) => chain.includes(x) || chain.includes(y));
    const joined = [...new Set(touching.flat().concat(x, y))];
    chains.splice(0, chains.length, ...chains.filter((chain) => !touching.includes(chain)), joined);
  }
  return chains;
}

export const sectionCongruenceProfile = (app: Application) =>
  app.rule in CONGRUENCE_NOTES
    ? app.rule === 'metric.congruent-right-triangles'
      ? 3
      : app.rule === 'section.pyramid-lateral-congruence'
        ? app.binding.kind === 'section.pyramid-lateral-congruence' && app.binding.cycle.length === 3
          ? 2
          : app.outputs.length
        : 5
    : null;
function congruenceRenderer(batched: boolean): AngleFragmentRenderer {
  return (app, context) => {
    const { naming, onUse } = context;
    const b = app.binding;
    if (b.kind === 'metric.congruent-right-triangles') {
      if (!batched) {
        const n = createMathNames(naming, onUse),
          [r, a, c] = b.first,
          [s, u, v] = b.second;
        // A leg both triangles share is the same segment twice; saying it equals itself adds nothing.
        const sameSegment = (x: readonly [string, string], y: readonly [string, string]) => x.includes(y[0]) && x.includes(y[1]);
        const legs = (
          [
            [
              [r, a],
              [s, u],
            ],
            [
              [r, c],
              [s, v],
            ],
          ] as const
        ).filter(([x, y]) => !sameSegment(x, y));
        return {
          title: `${tr('Равенство прямоугольных треугольников')}: ${n.plainLine(a, c)}=${n.plainLine(u, v)}`,
          lines: [
            ...(legs.length ? [legs.map(([x, y]) => `${n.line(x)}=${n.line(y)}`).join(',\\quad ')] : []),
            `\\angle ${[a, r, c].map(n.tex).join('')}=\\angle ${[u, s, v].map(n.tex).join('')}=90^\\circ`,
            `${n.line([a, c])}=${n.line([u, v])}`,
          ],
          notes: [tr(CONGRUENCE_NOTES[b.kind])],
          segments: [
            [r, a],
            [r, c],
            [a, c],
            [s, u],
            [s, v],
            [u, v],
          ],
          planes: [],
          uses: n.uses(),
          angles: [
            { at: r, first: a, second: c },
            { at: s, first: u, second: v },
          ],
        };
      }
      // The congruences of one step print together, the first carrying all: their legs, their right angles and their hypotenuses.
      const batch = context.block.applications.filter(isCongruence);
      if (batch.length > 1 && batch[0] !== app) return { title: '', lines: [], notes: [], segments: [], planes: [], uses: [], angles: [] };
      const n = createMathNames(naming, onUse);
      const pairs: (readonly [Triple, Triple])[] = (batch.length ? batch : [app]).flatMap((member) =>
        member.binding.kind === 'metric.congruent-right-triangles' ? [[member.binding.first, member.binding.second] as const] : [],
      );
      // A leg both triangles share is the same segment twice; saying it equals itself adds nothing.
      const sameSegment = (x: readonly [string, string], y: readonly [string, string]) => x.includes(y[0]) && x.includes(y[1]);
      const legs: (readonly [LineRef, LineRef])[] = pairs.flatMap(([[r, a, c], [s, u, v]]) =>
        (
          [
            [
              [r, a],
              [s, u],
            ],
            [
              [r, c],
              [s, v],
            ],
          ] as const
        ).filter(([x, y]) => !sameSegment(x, y)),
      );
      const hypotenuses = pairs.map(
        ([[, a, c], [, u, v]]) =>
          [
            [a, c],
            [u, v],
          ] as const,
      );
      const angleTexts = pairs.flatMap(([[r, a, c], [s, u, v]]) => [
        `\\angle ${[a, r, c].map(n.tex).join('')}`,
        `\\angle ${[u, s, v].map(n.tex).join('')}`,
      ]);
      const transferred = hypotenusesTransferred(context.block.applications);
      const chains = (equal: readonly (readonly [LineRef, LineRef])[], write: (ref: LineRef) => string) =>
        equalityChains(equal.map(([x, y]) => [write(x), write(y)] as const));
      return {
        title: `${tr('Равенство прямоугольных треугольников')}: ${chains(hypotenuses, (ref) => n.plainLine(...ref))
          .map((chain) => chain.join('='))
          .join(', ')}`,
        lines: [
          ...(legs.length
            ? [
                chains(legs, n.line)
                  .map((chain) => chain.join('='))
                  .join(',\\quad '),
              ]
            : []),
          `${[...new Set(angleTexts)].join('=')}=90^\\circ`,
          ...(transferred
            ? []
            : [
                chains(hypotenuses, n.line)
                  .map((chain) => chain.join('='))
                  .join(',\\quad '),
              ]),
        ],
        notes: [tr(CONGRUENCE_NOTES[b.kind])],
        segments: pairs.flatMap(([[r, a, c], [s, u, v]]) => [
          [r, a],
          [r, c],
          [a, c],
          [s, u],
          [s, v],
          [u, v],
        ]),
        planes: [],
        uses: n.uses(),
        angles: pairs.flatMap(([[r, a, c], [s, u, v]]) => [
          { at: r, first: a, second: c },
          { at: s, first: u, second: v },
        ]),
      };
    }
    if (b.kind !== 'section.pyramid-lateral-congruence' && b.kind !== 'section.congruent-cevians') return null;
    const n = createMathNames(naming, onUse),
      segments = app.outputs.flatMap((c) => (c.kind === 'equal-length' ? [c.first, c.second] : []));
    return {
      title: tr(b.kind === 'section.pyramid-lateral-congruence' ? 'Равенство боковых рёбер' : 'Равенство соответствующих отрезков'),
      lines:
        b.kind === 'section.pyramid-lateral-congruence' && b.cycle.length === 3
          ? [b.cycle.map((p) => n.line([b.apex, p])).join('='), b.cycle.map((p, i) => n.line([p, b.cycle[(i + 1) % 3]])).join('=')]
          : app.outputs.flatMap((c) => (c.kind === 'equal-length' ? [`${n.line(c.first)}=${n.line(c.second)}`] : [])),
      notes: [tr(CONGRUENCE_NOTES[b.kind])],
      segments,
      uses: segments.flat(),
      planes: [],
    };
  };
}

/** The rows a step saves by printing its congruences and equal-segment transfers together. */
export const sharedRowSavings = (applications: readonly Application[]): number =>
  congruenceRowSavings(applications) + equalSegmentRowSavings(applications);

/** Each congruence prints its own lines: a section proof is audited application by application. */
export const createSectionCongruenceTemplate = (): AngleFragmentRenderer => congruenceRenderer(false);
/** The congruences of one step print as one fragment, the first carrying all of them. */
export const createBatchedCongruenceTemplate = (): AngleFragmentRenderer => congruenceRenderer(true);
