/** Frozen task inputs, read from original definitions. No answers or generated steps are imported. */
import type { PlaneRef } from '../../model/planeRef';
import type { PointDef } from '../../model/types';

export interface CoordinateC2Fixture {
  readonly id: string;
  readonly historicalTask?: string;
  readonly template: { readonly id: 'cube' | 'box' | 'prism' | 'pyramid'; readonly params: Readonly<Record<string, string>> };
  readonly extras: readonly {
    readonly name: string;
    readonly def: Extract<PointDef, { kind: 'midpoint' | 'ratio' | 'on-line'; axis?: undefined }>;
  }[];
  readonly plane: PlaneRef;
}
type Extra = CoordinateC2Fixture['extras'][number];
const mid = (name: string, a: string, b: string): Extra => ({ name, def: { kind: 'midpoint', a, b } });
const ratio = (name: string, a: string, b: string, m: string, n: string): Extra => ({ name, def: { kind: 'ratio', a, b, m, n } });
const cube = (a: string): CoordinateC2Fixture['template'] => ({ id: 'cube', params: { a } });
const box = (a: string, b: string, c: string): CoordinateC2Fixture['template'] => ({ id: 'box', params: { a, b, c } });
const points = (...refs: string[]): PlaneRef => ({ refs });
const line = (...refs: string[]): PlaneRef => ({ refs, form: 'parallel-line' });
const parallel = (...refs: string[]): PlaneRef => ({ refs, form: 'parallel-plane' });
const historical = (
  id: string,
  template: CoordinateC2Fixture['template'],
  plane: PlaneRef,
  extras: readonly Extra[] = [],
): CoordinateC2Fixture => ({ id, historicalTask: id, template, plane, extras });

/** Exact fixed 12-cube/4-box historical mapping; inclusion is not a claim of production admission. */
export const COORDINATE_C2_HISTORICAL_INPUTS: readonly CoordinateC2Fixture[] = [
  historical('cube-section-triangle', cube('4'), points('B', 'D', 'A1')),
  historical('cube-section-hexagon', cube('4'), points('M', 'N', 'K'), [mid('M', 'A', 'B'), mid('N', 'B', 'C'), mid('K', 'C', 'C1')]),
  historical('school-box-diagonal-section', box('3', '4', '12'), points('A', 'C', 'A1')),
  historical('school-box-triangular-section', box('3', '4', '12'), points('B', 'D', 'A1')),
  historical('supplement1-box-a1d1k', box('4', '3', '6'), points('A1', 'D1', 'K'), [mid('K', 'C', 'C1')]),
  historical('supplement1-cube-klm', cube('6'), points('K', 'L', 'M'), [
    ratio('K', 'A1', 'D1', '2', '1'),
    ratio('L', 'D1', 'C1', '2', '1'),
    mid('M', 'C', 'D'),
  ]),
  historical('supplement1-cube-hexagon', cube('6'), points('K', 'L', 'M'), [
    ratio('K', 'A', 'B', '1', '2'),
    ratio('L', 'A', 'A1', '1', '2'),
    mid('M', 'C1', 'D1'),
  ]),
  historical('supplement1-cube-abc1d1', cube('4'), points('A', 'B', 'C1')),
  historical('supplement1-box-adc1b1', box('4', '3', '6'), points('A', 'D', 'C1')),
  historical('supplement1-cube-kl-parallel-bd1', cube('6'), line('K', 'L', 'B', 'D1'), [
    mid('K', 'B', 'B1'),
    ratio('L', 'D1', 'C1', '2', '1'),
  ]),
  historical('supplement1-cube-parallel-bc1', cube('4'), line('A1', 'M', 'B', 'C1'), [mid('M', 'D1', 'C1')]),
  historical('supplement1-cube-nm-parallel-ab1', cube('6'), line('N', 'M', 'A', 'B1'), [
    ratio('N', 'A1', 'D1', '1', '2'),
    mid('M', 'A1', 'B1'),
  ]),
  historical('supplement1-cube-mc1-parallel-bd1', cube('4'), line('C1', 'M', 'B', 'D1'), [mid('M', 'C', 'D')]),
  historical('supplement1-cube-parallel-aa1c1c', cube('4'), parallel('K', 'A', 'A1', 'C1', 'C'), [mid('K', 'A1', 'B')]),
  historical('supplement1-cube-parallel-d1cek', cube('4'), parallel('D1', 'C', 'E', 'K'), [mid('E', 'A', 'B'), mid('K', 'D', 'D1')]),
  historical('supplement1-cube-parallel-a1bc1', cube('6'), parallel('K', 'A1', 'B', 'C1'), [ratio('K', 'A', 'A1', '1', '2')]),
];

const horizontal: readonly PlaneRef[] = [
  points('M', 'N', 'P'),
  line('M', 'N', 'A', 'D'),
  { form: 'parallel-lines', refs: ['M', 'A', 'B', 'A', 'D'] },
  parallel('M', 'A', 'B', 'C', 'D'),
];
const smallForms = [cube('4'), box('6', '8', '10')].flatMap((template) =>
  horizontal.map((plane, i): CoordinateC2Fixture => ({
    id: `c2-${template.id}-horizontal-${i}`,
    template,
    plane,
    extras: [mid('M', 'A', 'A1'), mid('N', 'B', 'B1'), mid('P', 'C', 'C1')],
  })),
);
const regular = (['vertex', 'center'] as const).flatMap((origin) => [
  ...[
    ['6', '8'],
    ['4', '10'],
  ].map(([a, h]): CoordinateC2Fixture => ({
    id: `c2-prism3-${a}-${h}-${origin}`,
    template: { id: 'prism', params: { n: '3', a, h, origin, baseMeasure: 'side' } },
    extras: [mid('M', 'A', 'A1')],
    plane: parallel('M', 'A', 'B', 'C'),
  })),
  ...[
    ['6', '4'],
    ['8', '6'],
  ].map(([a, h]): CoordinateC2Fixture => ({
    id: `c2-pyramid4-${a}-${h}-${origin}`,
    template: { id: 'pyramid', params: { n: '4', a, h, origin, baseMeasure: 'side', heightMode: 'height' } },
    extras: [mid('M', 'S', 'A'), mid('N', 'S', 'B'), mid('P', 'S', 'C')],
    plane: points('M', 'N', 'P'),
  })),
]);

export const COORDINATE_C2_FIXTURES: readonly CoordinateC2Fixture[] = [
  ...COORDINATE_C2_HISTORICAL_INPUTS,
  ...smallForms,
  ...regular,
  { id: 'c2-contained-face', template: box('6', '8', '10'), extras: [], plane: points('A', 'B', 'C') },
  ...['-1', '0', '1', '2', '√2/2'].map((t, i): CoordinateC2Fixture => ({
    id: `c2-on-line-${i}`,
    template: cube('4'),
    extras: [{ name: 'P', def: { kind: 'on-line', a: 'A', b: 'A1', t } }],
    plane: points('P', 'B', 'D'),
  })),
  { id: 'c2-nested-midpoints', template: cube('4'), extras: [mid('Q', 'A', 'B'), mid('P', 'Q', 'B')], plane: points('P', 'D', 'A1') },
];
