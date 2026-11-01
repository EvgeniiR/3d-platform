import { describe, expect, it } from 'vitest';
import { ANGLE_RENDER_POLICY } from '../../../angles/renderPolicy';
import { techniquePartition } from '../presentation';
import { pyramidFootProof, stageRules } from './proofs.testSupport';

// Equivalent carrier triples can obtain the same source normal from an admitted
// given or its centre definition; compare the mathematical stages after that closure.
const rows = () => 0;

describe('dihedral.foot-perpendicular: the angle read at the foot of the height', () => {
  
  it('declines without a row measure, which the family supplies', () => {
    const proof = pyramidFootProof(4, ['A', 'B']);
    expect(techniquePartition(proof)).toBeNull();
    expect(techniquePartition(proof, { rows })).not.toBeNull();
  });

  it('tells a pyramid face and its base in the order of the board: the height, the foot on the edge, three perpendiculars, the triangle, the angle', () => {
    const proof = pyramidFootProof(4, ['A', 'B']);
    const stages = ANGLE_RENDER_POLICY.partition!(proof)!;
    const rules = stageRules(proof, stages);
    const at = (...names: string[]) => rules.findIndex((stage) => names.some((name) => stage.includes(name)));
    expect(rules).toHaveLength(5);
    expect(at('projection.foot-plane')).toBe(0);
    expect(rules[0]).toContain('pyramid.height-direction');
    expect(at('metric.isosceles-altitude', 'parallel.perpendicular-transfer', 'regular.radius')).toBe(1);
    expect(at('perpendicular.three')).toBe(2);
    expect(at('angle.right-ratio', 'angle.right-tangent')).toBe(3);
    expect(at('angle.planes')).toBe(4);
    // A step introduces at most one point.
    expect(
      stages.every((stage) => proof.applications.filter((app) => stage.includes(app.id)).flatMap((app) => app.introduces).length <= 1),
    ).toBe(true);
  });
});
