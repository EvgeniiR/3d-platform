/** Frozen S1 source data, transcribed from authored inputs; no expected strings or proof archives. */
import type { LibraryTask } from '../../tasks/library';
import type { ProofContext } from '../claim/types';

export type SolidQualityId =
  'box-surface' | 'cube-surface' | 'prism6-volume' | 'prism6-surface-area' | 'school-octahedron-volume' | 'pyramid8-surface';
export interface SolidQualityFixture {
  readonly source: LibraryTask;
  readonly context: ProofContext;
  readonly origin: 'template-probe' | 'library';
}
function fixture(
  id: SolidQualityId,
  template: LibraryTask['template'],
  kind: LibraryTask['kind'],
  statement: string,
  origin: SolidQualityFixture['origin'],
  chapter: ProofContext['chapter'],
): SolidQualityFixture {
  return {
    source: {
      id,
      title: statement,
      statement,
      template,
      kind,
      slots: {},
      method: 'synthetic',
      methods: ['synthetic'],
      ...(chapter === 'volumes' ? { topic: 'volumes' } : {}),
    },
    context: { chapter, method: 'synthetic', allowBeyondSyllabus: false },
    origin,
  };
}
export const SOLID_QUALITY_FIXTURES: Readonly<Record<SolidQualityId, SolidQualityFixture>> = {
  'box-surface': fixture(
    'box-surface',
    { id: 'box', params: { a: '2', b: '3', c: '5' } },
    'solid-surface-area',
    'Find the complete surface area of a rectangular box with adjacent edges 2, 3 and 5.',
    'template-probe',
    'perpendicularity',
  ),
  'cube-surface': fixture(
    'cube-surface',
    { id: 'cube', params: { a: '2' } },
    'solid-surface-area',
    'Find the complete surface area of a cube of edge 2.',
    'template-probe',
    'perpendicularity',
  ),
  'prism6-volume': fixture(
    'prism6-volume',
    { id: 'prism', params: { n: '6', a: '3', h: '4' } },
    'solid-volume',
    'Find the volume of a right regular hexagonal prism of base side 3 and height 4.',
    'library',
    'perpendicularity',
  ),
  'prism6-surface-area': fixture(
    'prism6-surface-area',
    { id: 'prism', params: { n: '6', a: '2', h: '5' } },
    'solid-surface-area',
    'Find the complete surface area of a right regular hexagonal prism of base side 2 and height 5.',
    'library',
    'perpendicularity',
  ),
  'school-octahedron-volume': fixture(
    'school-octahedron-volume',
    { id: 'octahedron', params: { a: '3' } },
    'solid-volume',
    'Find the volume of a regular octahedron of edge 3.',
    'library',
    'volumes',
  ),
  'pyramid8-surface': fixture(
    'pyramid8-surface',
    { id: 'pyramid', params: { n: '8', a: '2', h: '3' } },
    'solid-surface-area',
    'Find the complete surface area of a regular octagonal pyramid of base side 2 and height 3.',
    'template-probe',
    'perpendicularity',
  ),
};
