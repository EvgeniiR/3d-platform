/** Original structured givens, copied independently of book answers and solver output. */
import type { LibraryTask } from '../../tasks/library';

const section = (id: string, template: LibraryTask['template'], extras: LibraryTask['extras'], plane: string[]): LibraryTask => ({
  id,
  title: 'General solid section reference',
  statement: 'Find the area of the section {field:plane} of {figure}.',
  template,
  extras,
  kind: 'section',
  slots: { plane },
  methods: ['traces', 'coordinate'],
});

export const GENERAL_BOOK_FIXTURES: readonly LibraryTask[] = [
  section(
    'supplement1-parallelogram-pyramid-abk',
    { id: 'parallelogram-pyramid', params: { a: '6', b: '4', angle: '60', h: '6', foot: 'center' } },
    [{ name: 'K', def: { kind: 'ratio', a: 'S', b: 'C', m: '1', n: '2' } }],
    ['A', 'B', 'K'],
  ),
  section(
    'supplement1-parallelepiped-a1d1-midpoint',
    { id: 'parallelepiped', params: { a: '4', b: '3', angle: '60', h: '4', foot: 'A' } },
    [{ name: 'K', def: { kind: 'midpoint', a: 'C', b: 'C1' } }],
    ['A1', 'D1', 'K'],
  ),
  section(
    'supplement1-prism-kb1c1-oblique-base',
    { id: 'general-prism', params: { a: '5', b: '10', angle: '60', h: '4', foot: 'A' } },
    [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'B', m: '2', n: '3' } }],
    ['K', 'B1', 'C1'],
  ),
  section(
    'supplement1-tetrahedron-mnk',
    { id: 'general-tetrahedron', params: { a: '6', b: '4', angle: '90', h: '9', foot: 'A' } },
    [
      { name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { name: 'N', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } },
      { name: 'K', def: { kind: 'midpoint', a: 'C', b: 'D' } },
    ],
    ['M', 'N', 'K'],
  ),
  {
    id: 'supplement1-tetrahedron-face-centres-volume',
    title: 'Face centroid tetrahedron reference',
    statement: 'K,L,M,N are the median intersections of faces BCD,ACD,ABD,ABC of {figure}. Find the volume of {field:tetra}.',
    template: { id: 'general-tetrahedron', params: { a: '6', b: '4', angle: '90', h: '9', foot: 'A' } },
    extras: [
      { name: 'K', def: { kind: 'face-center', refs: ['B', 'C', 'D'] } },
      { name: 'L', def: { kind: 'face-center', refs: ['A', 'C', 'D'] } },
      { name: 'M', def: { kind: 'face-center', refs: ['A', 'B', 'D'] } },
      { name: 'N', def: { kind: 'face-center', refs: ['A', 'B', 'C'] } },
    ],
    kind: 'tetrahedron-volume',
    slots: { tetra: ['K', 'L', 'M', 'N'] },
    methods: ['synthetic', 'coordinate'],
  },
];

/** These identities are bench probes, never invented book entries or product method offers. */
export function generalMeasureFixture(
  id: string,
  template: LibraryTask['template'],
  kind: LibraryTask['kind'],
  slots: LibraryTask['slots'],
): LibraryTask {
  return {
    id: `general-source-probe-${id}`,
    title: 'Independent general-source measure probe',
    statement: 'Determine the requested measure of {figure} from its stated givens.',
    template,
    kind,
    slots,
    methods: ['synthetic'],
  };
}
