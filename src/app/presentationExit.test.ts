import { describe, expect, it } from 'vitest';
import { WORKSPACE } from '../present/topics/projection/story';
import { readShare } from './share';

/** The way out of a presentation is a stored address: a change of the format must keep it readable (D-076). */
describe('the address at the end of the projection presentation', () => {
  it('opens the regular triangular pyramid', () => {
    const incoming = readShare(WORKSPACE);
    if (incoming?.kind !== 'embedded') throw new Error(`The address does not open: ${JSON.stringify(incoming)}`);
    const { scene } = incoming.document;
    expect(scene.template).toMatchObject({ id: 'pyramid', params: { n: '3' } });
    expect(scene.points.map((point) => point.name).sort()).toEqual(['A', 'B', 'C', 'S']);
  });
});
