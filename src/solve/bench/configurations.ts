/** Finite declared configurations independent of task-book membership; enumeration never solves. */
import type { LibraryTask, LibrarySlotValue } from '../../tasks/library';
import type { TaskKind } from '../types';
import {
  enumerateInverseVolumeConfigurations,
  enumerateSectionPartConfigurations,
  EXTENDED_CONFIGURATION_DOMAIN,
} from './configurationExtensions';

export const CONFIGURATION_DOMAIN = {
  version: 2,
  extensions: EXTENDED_CONFIGURATION_DOMAIN,
  figures: ['cube', 'box', 'tetrahedron', 'prism-3', 'prism-4', 'prism-6', 'pyramid-3', 'pyramid-4', 'pyramid-6'],
  dimensions: ['baseline', 'alternative'],
  ratios: [
    [1, 2],
    [1, 1],
    [2, 1],
  ],
  points: ['native vertices', 'segment ratios at one vertex', 'edge midpoints', 'base face centre'],
  boundary:
    'The base matrix enumerates all listed figure, dimension, ratio and recipe combinations; extensions use their own representative domains, without a claim of exhaustive convex-polyhedron coverage.',
} as const;
export interface ConfigurationSelection {
  figures?: readonly string[];
  dimensions?: readonly ('baseline' | 'alternative')[];
  ratios?: readonly (readonly [number, number])[];
}
function selected<T>(requested: readonly T[] | undefined, available: readonly T[], label: string): readonly T[] {
  if (requested === undefined) return available;
  if (!requested.length || requested.some((value) => !available.includes(value)) || new Set(requested).size !== requested.length)
    throw new Error(`Invalid configuration ${label}`);
  return requested;
}
export function enumerateConfigurations(selection: ConfigurationSelection = {}): LibraryTask[] {
  const figures = selected(selection.figures, CONFIGURATION_DOMAIN.figures, 'figures');
  const dimensions = selected(selection.dimensions, CONFIGURATION_DOMAIN.dimensions, 'dimensions');
  const ratios = selection.ratios ?? CONFIGURATION_DOMAIN.ratios;
  if (
    !ratios.length ||
    ratios.some(([m, n]) => !CONFIGURATION_DOMAIN.ratios.some(([a, b]) => a === m && b === n)) ||
    new Set(ratios.map((ratio) => ratio.join(':'))).size !== ratios.length
  )
    throw new Error('Invalid configuration ratios');
  const tasks: LibraryTask[] = [];
  for (const figure of figures)
    for (const dimension of dimensions)
      for (const [m, n] of ratios) {
        const [template, count] = figure.split('-');
        const equal = dimension === 'baseline';
        const params: Record<string, string> =
          template === 'box'
            ? { a: '3', b: equal ? '3' : '4', c: equal ? '3' : '5' }
            : template === 'prism' || template === 'pyramid'
              ? { n: count, a: '3', h: equal ? '3' : '5', origin: 'vertex' }
              : { a: equal ? '3' : '5' };
        const apex = template === 'pyramid' ? 'S' : template === 'tetrahedron' ? 'D' : 'A1';
        const baseCount = template === 'tetrahedron' ? 3 : template === 'cube' || template === 'box' ? 4 : Number(count);
        const base = Array.from({ length: baseCount }, (_, index) => String.fromCharCode(65 + index));
        const shared: Omit<LibraryTask, 'id' | 'kind' | 'slots'> = {
          title: `Configuration ${figure}, ${dimension}, ratio ${m}:${n}`,
          statement: 'Explore the selected exact geometric configuration.',
          template: { id: template, params },
          extras: [
            { name: 'M', def: { kind: 'ratio', a: 'A', b: 'B', m: String(m), n: String(n) } },
            { name: 'N', def: { kind: 'ratio', a: 'A', b: 'C', m: String(m), n: String(n) } },
            { name: 'K', def: { kind: 'ratio', a: 'A', b: apex, m: String(m), n: String(n) } },
            { name: 'P', def: { kind: 'midpoint', a: 'B', b: apex } },
            { name: 'Q', def: { kind: 'midpoint', a: 'C', b: apex } },
            { name: 'O', def: { kind: 'face-center', refs: base } },
          ],
          polyhedra: [
            ['A', 'M', 'N', 'K'],
            ['A', 'B', 'O', apex],
          ],
          methods: ['synthetic', 'traces', 'volume', 'coordinate'],
        };
        const add = (kind: TaskKind, slots: Record<string, LibrarySlotValue>, recipe: string = kind) =>
          tasks.push({
            ...shared,
            id: `configuration/${figure}/${dimension}/${m}-${n}/${recipe}`,
            kind,
            slots,
          });
        add('section', { plane: ['M', 'N', 'K'] });
        add('section-kind', { plane: ['M', 'N', 'K'] });
        add('construct-section', { plane: ['M', 'N', 'K'] });
        add('segment-ratio', { s1: ['M', 'N'], s2: ['B', 'C'] });
        add('segment-plane-ratio', { plane: ['M', 'N', 'K'], from: ['A'], to: [apex] });
        add('lines-position', { l1: ['M', 'N'], l2: ['B', 'C'] });
        add('prove-lines-parallel', { l1: ['M', 'N'], l2: ['B', 'C'] });
        add('prove-lines-skew', { l1: ['B', 'K'], l2: ['C', 'M'] });
        const foot = template === 'tetrahedron' || template === 'pyramid' ? 'O' : 'A';
        add('prove-lines-perpendicular', { l1: [foot, apex], l2: ['A', 'B'] });
        add('prove-line-plane-perpendicular', { line: [foot, apex], plane: ['A', 'B', 'C'] });
        add('prove-planes-parallel', { plane1: ['M', 'N', 'K'], plane2: ['B', 'C', apex] });
        add('distance-point-plane', { point: ['O'], plane: ['M', 'N', 'K'] });
        add('distance-point-line', { point: ['O'], line: ['M', 'K'] });
        add('triangle-area', { tri: ['M', 'N', 'K'] });
        add('solid-volume', { body: ['polyhedron-1'] });
        add('solid-volume', { body: ['polyhedron-2'] }, 'face-centre-volume');
        add('solid-surface-area', { body: ['polyhedron-1'] });
        add('polyhedron-kind', { body: ['polyhedron-1'] });
        add('volume-ratio', { numerator: ['polyhedron-1'], denominator: ['figure'] });
      }
  return tasks;
}

/** All current generated source families; the matrix selector remains independently usable. */
export function enumerateCoverageConfigurations() {
  return [...enumerateConfigurations(), ...enumerateInverseVolumeConfigurations(), ...enumerateSectionPartConfigurations()];
}
