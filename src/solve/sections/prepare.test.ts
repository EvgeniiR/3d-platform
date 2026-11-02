/** Source admission stays independent of discovery catalogues and owns the complete initial plane domain. */
import { describe, expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { planeId } from '../claim/identity';
import type { Triple } from '../claim/types';
import { mathematicalPlane } from '../claim/sourceLifecycle';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSectionSource } from './prepare';

function input(id: string, kind: 'section' | 'section-kind' = 'section') {
  const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
  if (!loaded.ok) throw Error(loaded.error);
  return {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: kind, slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
}

describe('section source admission', () => {
  it.each([
    'cube-section-hexagon',
    'school-tetrahedron-midpoint-square-section',
    'supplement1-hexprism-a1b1d',
    'supplement1-cube-kind-klm',
    'school-pyramid4-trapezoid-section',
    'supplement1-pyramid-abk',
    'supplement1-box-a1d1k',
    'supplement1-prism-kb1c1',
    'supplement1-prism-klm',
  ])('authenticates %s and its native carriers before any theorem or construction', (id) => {
    const original = input(id),
      before = structuredClone(original);
    const source = prepareSectionSource(original, 'section');
    expect(source.status).toBe('ready');
    if (source.status !== 'ready') throw Error(source.status);
    expect(SECTION_AUTHORITY.validate(source.base)).toBe(true);
    expect(source.base.section?.goalCorners).toEqual([]);
    expect(source.base.constructors?.entries).toEqual([]);
    expect('plans' in source).toBe(false);
    for (const face of sectionNativeFaces(source.base.figure!))
      expect(source.base.planes[planeId(face.slice(0, 3) as unknown as Triple)]).toBeDefined();
    expect(original).toEqual(before);
  });
  it('keeps written plane order separate from mathematical source authority and ignores coincident foreign display IDs', () => {
    const original = {
      ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), taskKind: 'section-kind', slots: { plane: ['A1', 'B', 'C1'] } }),
      method: 'traces' as const,
    };
    const source = prepareSectionSource(original, 'section-kind');
    const reversed = [...original.slots.plane].reverse();
    const displayed = prepareSectionSource({ ...original, planeNames: [reversed] }, 'section-kind');
    const aliases = reversed.map((point, at) => ({ ...point, id: `foreign-${at}`, name: `Alias${at}` }));
    const ignored = prepareSectionSource({ ...original, planeNames: [aliases] }, 'section-kind');
    if (source.status !== 'ready' || displayed.status !== 'ready' || ignored.status !== 'ready') throw Error('Missing source');
    expect(displayed.base.sources).toEqual(source.base.sources);
    expect(mathematicalPlane(displayed.base.planes[source.question.plane])).toEqual(
      mathematicalPlane(source.base.planes[source.question.plane]),
    );
    expect(ignored.base.planes).toEqual(source.base.planes);
    expect(SECTION_AUTHORITY.validate(displayed.base)).toBe(true);
  });
  it('rejects missing scene, an ineligible method and task points that only coincide with source points', () => {
    const original = input('cube-section-triangle');
    expect(prepareSectionSource({ ...original, scene: undefined }, 'section')).toMatchObject({
      status: 'outside-framework',
      reason: 'source-mode',
    });
    expect(prepareSectionSource({ ...original, method: 'volume' }, 'section')).toMatchObject({
      status: 'outside-framework',
      reason: 'method',
    });
    const foreign = original.slots.plane.map((point, at) => ({ ...point, id: `foreign-${at}` }));
    expect(prepareSectionSource({ ...original, slots: { ...original.slots, plane: foreign } }, 'section').status).toBe('invalid-input');
    const changed = original.slots.plane.map((point, at) => (at ? point : { ...point, position: original.slots.plane[1].position }));
    expect(prepareSectionSource({ ...original, slots: { ...original.slots, plane: changed } }, 'section').status).toBe('invalid-input');
  });
});
