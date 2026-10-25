import { describe, expect, it } from 'vitest';
import { ANGLE_RENDER_POLICY } from '../../../angles/renderPolicy';
import { techniquePartition } from '../presentation';
import { midpointSectionProof, pyramidFootProof, stageRules } from './proofs.testSupport';

/** What a stage is made of, regardless of the order inside it and of the letters on the figure. */
const signature = (rules: readonly (readonly string[])[]) => rules.map((stage) => [...stage].sort().join(' '));
const rows = () => 0;

describe('dihedral.foot-perpendicular: the section through the midpoints of a base side and a diagonal', () => {
  const anchors = [
    'square.centre',
    'square.midpoint-radius',
    'section.thales-converse',
    'perpendicular.plane-direction',
    'perpendicular.three',
    'angle.dihedral-realization',
  ];
  const cases = [
    { edge: ['A', 'B'], first: 'D', second: 'S' },
    { edge: ['B', 'C'], first: 'A', second: 'S' },
    { edge: ['C', 'D'], first: 'B', second: 'S' },
    { edge: ['D', 'A'], first: 'C', second: 'S' },
    { edge: ['A', 'B'], first: 'S', second: 'C' },
    { edge: ['C', 'B'], first: 'S', second: 'D' },
  ] as const;

  it('tells the same six steps on every base side, with either order of the planes and of the edge', () => {
    const signatures = cases.map(({ edge, first, second }) => {
      const proof = midpointSectionProof(edge, first, second);
      const stages = techniquePartition(proof);
      expect(stages, `${edge.join('')} ${first}/${second}`).not.toBeNull();
      // The family hook gives the same stages, and this argument needs no row count.
      expect(ANGLE_RENDER_POLICY.partition!(proof)).toEqual(stages);
      const rules = stageRules(proof, stages!);
      expect(rules).toHaveLength(anchors.length);
      anchors.forEach((anchor, at) => expect(rules[at], `${edge.join('')}: step ${at + 1}`).toContain(anchor));
      return signature(rules);
    });
    for (const found of signatures) expect(found).toEqual(signatures[0]);
  });

  it('keeps the centre alone in its step and the side facts in the step that uses them', () => {
    const proof = midpointSectionProof(['A', 'B'], 'D', 'S');
    const rules = stageRules(proof, techniquePartition(proof)!);
    expect(rules[0]).toEqual(['source.admit', 'construction.midpoint', 'square.centre']);
    expect(rules[2]).toEqual(['section.native-face', 'section.noncollinear', 'section.thales-converse']);
    expect(rules[4]).toEqual(['projection.foot-plane', 'incidence.line-in-plane', 'perpendicular.three']);
    expect(rules[5]).toEqual(['pyramid.stated-height', 'angle.right-ratio', 'angle.dihedral-realization']);
  });
});

describe('dihedral.foot-perpendicular: the angle read at the foot of the height', () => {
  const sides: readonly (readonly [number, readonly [string, string]])[] = [
    [3, ['A', 'B']],
    [3, ['B', 'C']],
    [4, ['A', 'B']],
    [4, ['B', 'C']],
    [4, ['C', 'D']],
    [4, ['D', 'A']],
    [6, ['A', 'B']],
    [6, ['D', 'E']],
  ];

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
    expect(at('metric.isosceles-altitude', 'parallel.perpendicular-transfer')).toBe(1);
    expect(at('perpendicular.three')).toBe(2);
    expect(at('angle.right-ratio', 'angle.right-tangent')).toBe(3);
    expect(at('angle.planes')).toBe(4);
    // A step introduces at most one point.
    expect(stages.every((stage) => proof.applications.filter((app) => stage.includes(app.id)).flatMap((app) => app.introduces).length <= 1)).toBe(true);
  });

  it('puts the theorem of three perpendiculars before the right triangle that gives the angle, on every face', () => {
    for (const [n, side] of sides) {
      const proof = pyramidFootProof(n, side);
      const stages = techniquePartition(proof, { rows });
      const label = `${n} ${side.join('')}`;
      expect(stages, label).not.toBeNull();
      const rules = stageRules(proof, stages!);
      const at = (...names: string[]) => rules.findIndex((stage) => names.some((name) => stage.includes(name)));
      expect(at('perpendicular.three'), `${label}: three perpendiculars`).toBeGreaterThanOrEqual(0);
      expect(at('perpendicular.three'), label).toBeLessThan(at('angle.right-ratio', 'angle.right-tangent'));
      expect(rules.at(-1), label).toContain('angle.planes');
    }
  });
});
