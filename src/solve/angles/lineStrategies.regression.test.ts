import { describe, expect, it } from 'vitest';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { parseExact } from '../../math/parse';
import { radIsZero } from '../../math/rad';
import { vEq } from '../../math/vec3';
import type { LineRef } from '../claim/types';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { prepareAngle } from './prepare';
import { assertRetainedAngleEvidence, lineAngleInput, proveOrdinaryLines } from './ordinaryAngleProof.testSupport';

// The authored definition of a point is retained either as the admitted source itself or as the division of its segment that the
// checker reads from the same definition: the two forms tie in cost and both replay from the original source.
const retainsDefinition = (result: ReturnType<typeof proveOrdinaryLines>, id: string, a: string, b: string) =>
  result.proof.applications.some(
    (app) =>
      (app.binding.kind === 'source.admit' && app.binding.source === `definition.${id}`) ||
      (app.binding.kind === 'construction.division' && app.binding.point === id && app.binding.a === a && app.binding.b === b),
  );
const noTranslation = (result: ReturnType<typeof proveOrdinaryLines>) =>
  expect(result.proof.applications.some((app) => app.rule === 'construction.translation' || app.rule === 'metric.translation-length')).toBe(
    false,
  );
const perpendicular = (result: ReturnType<typeof proveOrdinaryLines>) => {
  expect(radIsZero(result.value.cosSquared)).toBe(true);
  expect(result.proof.applications.some((app) => app.rule === 'angle.cosine')).toBe(false);
};

describe('ordinary source-owned line angle matrix', () => {
  it.each(LIBRARY.filter((task) => task.kind === 'angle-lines'))('replays the original book source $id', (task) => {
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots } = loaded.loaded;
    if (!Array.isArray(slots.l1) || !Array.isArray(slots.l2)) throw Error('Expected line slots');
    proveOrdinaryLines(scene, slots.l1 as unknown as LineRef, slots.l2 as unknown as LineRef);
  });
  it('keeps elementary parallel readings in both endpoint orders', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    for (const [first, second] of [
      [
        ['A', 'B'],
        ['B', 'A'],
      ],
      [
        ['A', 'B'],
        ['C', 'D'],
      ],
      [
        ['B', 'A'],
        ['D', 'C'],
      ],
    ] as const) {
      const proof = proveOrdinaryLines(scene, first, second);
      expect(proof.proof.applications.some((app) => app.rule === 'angle.lines-directions')).toBe(true);
      expect(proof.proof.applications.some((app) => app.rule === 'angle.cosine')).toBe(false);
    }
  });
  it('retains authored signed shares across external, endpoint and interior positions', () => {
    for (const share of sweepSize(['-2', '1/3', '1'], ['-2', '0', '1/3', '1/2', '1', '3'])) {
      const scene = templateScene('cube', { a: 'sqrt(2)' });
      scene.points.push({ id: 'TeacherPoint', name: 'Teacher point', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'C1', t: share } });
      const result = proveOrdinaryLines(scene, ['A', 'TeacherPoint'], ['B1', 'B']);
      expect(retainsDefinition(result, 'TeacherPoint', 'C', 'C1')).toBe(true);
    }
  });
  it.each([
    ['1/4', '9/34'],
    ['1/2', '36/61'],
    ['3/4', '81/106'],
  ])('uses the original edge to read a line direction at share %s', (share, cosineSquared) => {
    const scene = templateScene('box', { a: '3', b: '4', c: '12' });
    scene.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'C1', t: share } });
    const result = proveOrdinaryLines(scene, ['A', 'X'], ['B1', 'B']);
    const introduced = result.proof.applications.flatMap((app) => app.introduces);
    expect(introduced.filter((id) => result.snapshot.points[id]?.origin === 'auxiliary')).toEqual([]);
    expect(result.proof.applications.map((app) => app.rule)).not.toContain('perpendicular.three');
    expect(result.value.cosSquared).toEqual(parseExact(cosineSquared));
  });
  it('keeps method, route and authored-definition admission separate from geometry', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    const input = lineAngleInput(scene, ['A', 'C1'], ['B', 'D']);
    expect(prepareAngle('angle-lines', { ...input, method: 'volume' }).status).toBe('outside-framework');
    expect(prepareAngle('angle-lines', { ...input, route: 'angle-lines.general' as never }).status).toBe('outside-framework');
    scene.points.push({ id: 'Alien', name: 'Alien', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '1' } });
    expect(prepareAngle('angle-lines', lineAngleInput(scene, ['A', 'Alien'], ['B', 'D'])).status).toBe('outside-framework');
    for (const params of [
      { a: '2', b: '3', c: '4' },
      { a: 'sqrt(2)', b: '7/3', c: '5' },
    ])
      proveOrdinaryLines(templateScene('box', params), ['A', 'C1'], ['B', 'D']);
  });
  it('keeps octagonal and dodecagonal roles and renamed affine definitions', () => {
    for (const n of ['8', '12'])
      proveOrdinaryLines(
        templateScene('prism', { n, a: 'sqrt(2)', h: '5/3', origin: n === '8' ? 'vertex' : 'center' }),
        ['A', 'C1'],
        ['A', 'B'],
      );
    const scene = templateScene('cube', { a: '3/2' }),
      ids = new Map(scene.points.map((point) => [point.id, `renamed-${point.id}`]));
    scene.points = scene.points.map((point) => ({ ...point, id: ids.get(point.id)! }));
    scene.points.push({
      id: 'teacher-midpoint',
      name: 'Authored midpoint',
      role: 'aux',
      def: { kind: 'midpoint', a: ids.get('C')!, b: ids.get('C1')! },
    });
    proveOrdinaryLines(scene, [ids.get('A')!, 'teacher-midpoint'], [ids.get('B')!, ids.get('B1')!]);
  });
});

describe('structural line-angle arguments over native role orbits', () => {
  it.each([
    [
      ['A', 'C1'],
      ['A', 'F'],
      ['C', 'F'],
    ],
    [
      ['C', 'D'],
      ['F1', 'D'],
      ['C', 'F'],
    ],
  ] as const)('proves the projected right angle from hexagon sides for %j and %j', (first, second, diameter) => {
    const scene = templateScene('prism', { n: '6', a: '5', h: '7/3' });
    const result = proveOrdinaryLines(scene, first, second);
    const applications = result.proof.applications.map(({ rule }) => rule);
    expect(applications).toContain('regular.side-altitude');
    expect(applications).toContain('perpendicular.three');
    expect(radIsZero(result.value.cosSquared)).toBe(true);
    expect(result.proof.quality?.cost).toBeLessThanOrEqual(3);
    expect(result.solution.steps.map((step) => step.note).join(' ')).toContain('120° − 30° = 90°');
    const [a, b] = diameter.map((point) => result.proof.points[point]);
    expect(
      result.solution.steps
        .flatMap((step) => step.cues)
        .some((cue) => cue.kind === 'segment' && ((vEq(cue.from, a) && vEq(cue.to, b)) || (vEq(cue.from, b) && vEq(cue.to, a)))),
    ).toBe(false);
  });
  it('avoids translated geometry for native box diagonal transport over exact positive dimensions', () => {
    for (const [a, b, c, reverse] of [
      ['4', '4', '4', false],
      ['1/3', '1/3', '1/3', true],
      ['2', '3', '5', false],
    ] as const) {
      const result = proveOrdinaryLines(
        templateScene('box', { a, b, c }),
        reverse ? ['C1', 'B'] : ['A', 'B1'],
        reverse ? ['B1', 'A'] : ['B', 'C1'],
      );
      noTranslation(result);
      assertRetainedAngleEvidence(result);
    }
  });
  it.each([
    ['4', '3', '12', ['A', 'C1'], ['C', 'B1'], '2025/2873'],
    ['5/2', 'sqrt(3)', '7/2', ['C1', 'D'], ['D1', 'B'], '144/1591'],
  ] as const)('proves the angle between skew box diagonals with edges %s, %s and %s', (a, b, c, first, second, cosineSquared) => {
    const result = proveOrdinaryLines(templateScene('box', { a, b, c }), first, second);
    expect(result.value.cosSquared).toEqual(parseExact(cosineSquared));
  });
  it('reads antipodal directions of even bases without a metric chain', () => {
    for (const [n, a, origin, offset] of [
      [4, '1/3', 'vertex', 0],
      [6, '2', 'center', 0],
      [8, 'sqrt(2)', 'vertex', 1],
      [12, '3/2', 'center', 1],
    ] as const) {
      const scene = templateScene('prism', { n: String(n), a, h: '5/3', origin }),
        cycle = scene.points.slice(offset * n, (offset + 1) * n).map((point) => point.id);
      const first: LineRef = [cycle[n / 2], cycle[0]];
      const second: LineRef = [cycle[1], cycle[1 + n / 2]];
      const ordinary = proveOrdinaryLines(scene, first, second);
      const ordinaryRules = ordinary.proof.applications.map((app) => app.rule);
      const usesHexagonAltitude = n === 6 && ordinaryRules.includes('angle.right-ratio');
      // In a hexagon, parallel chords and a side altitude can give the angle in a right triangle.
      // Exercise the central-angle proof independently when that rival wins.
      if (usesHexagonAltitude) {
        expect(ordinaryRules).toContain('regular.parallel-chords');
        expect(ordinaryRules).toContain('regular.side-altitude');
        expect(ordinary.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
      }
      const result = usesHexagonAltitude ? proveOrdinaryLines(scene, first, second, ['angle.right-ratio']) : ordinary;
      const reading = n === 4 ? 'square.diagonal-directions' : 'regular.diameter-incidence';
      const rules = result.proof.applications.map((app) => app.rule);
      expect(rules, `Regular base with ${n} sides`).toContain(reading);
      expect(
        result.proof.applications.some(
          (app) => app.rule.startsWith('metric.') || app.rule === 'regular.radius' || app.rule === 'regular.chord',
        ),
      ).toBe(false);
    }
  });
  describe('a given antipodal midpoint and an unrelated coordinate alias', () => {
    const hexagon = () => {
      const scene = templateScene('prism', { n: '6', a: '2', h: '3', origin: 'center' });
      scene.points.push({ id: 'chosen-centre', name: 'Teacher O', role: 'aux', def: { kind: 'on-line', a: 'E', b: 'B', t: '1/2' } });
      scene.points.push({ id: 'coincident', name: 'Unrelated', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
      return scene;
    };
    const centres = (result: ReturnType<typeof proveOrdinaryLines>) =>
      result.proof.applications.flatMap((app) => (app.binding.kind === 'regular.centre' ? [app.binding.centre] : []));
    // The perpendicular diameters need no centre: the side altitude of the regular base proves the right angle by itself.
    it('introduces nothing and never names the alias', () => {
      const result = proveOrdinaryLines(hexagon(), ['A', 'D'], ['B', 'E']);
      expect(centres(result).every((centre) => centre === 'chosen-centre')).toBe(true);
      expect(result.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
      expect(stableKey(result.proof.applications)).not.toContain('coincident');
    });
    it('names the given point as the centre when the proof goes through the radius', () => {
      const result = proveOrdinaryLines(hexagon(), ['A', 'D'], ['B', 'E'], ['regular.side-altitude']);
      expect(centres(result)).toEqual(['chosen-centre']);
      expect(result.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
      expect(stableKey(result.proof.applications)).not.toContain('coincident');
    });
  });
  it('uses structural perpendicularity for square-base boxes under scale, height, reversal and native renaming', () => {
    for (const [a, c, rename, reverse] of [
      ['4', '4', false, false],
      ['1/3', '5', true, true],
      ['sqrt(2)', '1/4', false, true],
    ] as const) {
      const scene = templateScene('box', { a, b: a, c }),
        id = (point: string) => (rename ? `role-${point}` : point);
      if (rename) scene.points = scene.points.map((point) => ({ ...point, id: id(point.id) }));
      const result = proveOrdinaryLines(
        scene,
        reverse ? [id('D'), id('B')] : [id('A'), id('C1')],
        reverse ? [id('C1'), id('A')] : [id('B'), id('D')],
      );
      perpendicular(result);
      noTranslation(result);
    }
  });
  it('preserves renamed transport and an authored median in a perpendicular argument', () => {
    const scene = templateScene('cube', { a: 'sqrt(3)' });
    scene.points = scene.points.map((point) => ({ ...point, id: `native-${point.id}` }));
    noTranslation(proveOrdinaryLines(scene, ['native-C', 'native-D1'], ['native-C1', 'native-B']));
    scene.points.push({ id: 'median-M', name: 'Teacher M', role: 'aux', def: { kind: 'midpoint', a: 'native-D', b: 'native-B' } });
    const result = proveOrdinaryLines(scene, ['native-B', 'native-D'], ['native-A', 'native-C1']);
    perpendicular(result);
    expect(result.proof.quality!.auxiliaryPoints).toBe(0);
  });
  it('never applies an isosceles altitude where the relevant base is unequal', () => {
    for (const [a, b, c] of [
      ['2', '3', '4'],
      ['1/3', '1/2', '1/3'],
    ]) {
      const result = proveOrdinaryLines(templateScene('box', { a, b, c }), ['A', 'C1'], ['B', 'D']);
      expect(result.proof.applications.some((app) => app.rule === 'metric.isosceles-altitude')).toBe(false);
    }
  });
});

describe('regular tetrahedron opposite-edge arguments', () => {
  const pairs = [
    [
      ['A', 'B'],
      ['C', 'D'],
    ],
    [
      ['A', 'C'],
      ['B', 'D'],
    ],
    [
      ['A', 'D'],
      ['B', 'C'],
    ],
  ] as const;
  it('proves all opposite-edge roles over exact scales and arbitrary native names', () => {
    for (const [index, [one, two]] of pairs.entries()) {
      const scene = templateScene('tetrahedron', { a: ['1/3', 'sqrt(2)', '5/2'][index] }),
        names = new Map([
          ['A', 'native-Z'],
          ['B', 'native-Q'],
          ['C', 'native-B'],
          ['D', 'native-J'],
        ]);
      scene.points = scene.points.map((point) => ({ ...point, id: names.get(point.id)! }));
      const first: LineRef = [names.get(one[1])!, names.get(one[0])!],
        second: LineRef = [names.get(two[0])!, names.get(two[1])!];
      const result = proveOrdinaryLines(scene, second, first);
      perpendicular(result);
      noTranslation(result);
      assertRetainedAngleEvidence(result);
      for (const f of [first, [first[1], first[0]] as LineRef])
        for (const s of [second, [second[1], second[0]] as LineRef])
          expect(prepareAngle('angle-lines', lineAngleInput(scene, f, s)).status).toBe('ready');
    }
  });
  it('retains a selected midpoint or reversed half-division on either opposite edge', () => {
    for (const [a, b, ratio] of [
      ['B', 'A', false],
      ['D', 'C', true],
    ] as const) {
      const scene = templateScene('tetrahedron', { a: 'sqrt(3)' });
      scene.points.push({
        id: 'teacher-H',
        name: 'Teacher H',
        role: 'aux',
        def: ratio ? { kind: 'on-line', a, b, t: '1/2' } : { kind: 'midpoint', a, b },
      });
      const result = proveOrdinaryLines(scene, ['B', 'A'], ['D', 'C']);
      perpendicular(result);
      noTranslation(result);
      expect(result.proof.quality!.auxiliaryPoints).toBe(0);
      expect(result.snapshot.points['teacher-H'].definition).toMatchObject({ a, b });
      const half = factKey({ kind: 'division', point: 'teacher-H', a, b, t: parseExact('1/2') });
      const vertices = result.proof.applications.flatMap((app) => {
        if (app.binding.kind !== 'metric.isosceles-altitude') return [];
        // Reversing a half-division preserves its fact; both medians must consume this teacher's point.
        expect(app.binding.midpoint).toBe('teacher-H');
        expect(canonicalLine([app.binding.a, app.binding.b])).toEqual(canonicalLine([a, b]));
        expect(app.premises.map((ref) => ref.fact)).toContain(half);
        return [app.binding.vertex];
      });
      expect(vertices.sort()).toEqual(['A', 'B', 'C', 'D'].filter((point) => point !== a && point !== b));
    }
  });
  it('does not treat an unequal division as a median or add medians to adjacent edges', () => {
    const scene = templateScene('tetrahedron', { a: '2' });
    scene.points.push({ id: 'third', name: 'Third', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } });
    const opposite = proveOrdinaryLines(scene, ['A', 'B'], ['C', 'D']);
    perpendicular(opposite);
    expect(
      opposite.proof.applications.some((app) => app.binding.kind === 'metric.isosceles-altitude' && app.binding.midpoint === 'third'),
    ).toBe(false);
    const adjacent = proveOrdinaryLines(scene, ['A', 'B'], ['A', 'C']);
    expect(adjacent.proof.applications.some((app) => app.rule === 'metric.isosceles-altitude')).toBe(false);
  });
});

describe('parallelogram diagonal and elementary closure questions', () => {
  const sections = [
    ['A', 'B', 'C1', 'D1'],
    ['A', 'D', 'C1', 'B1'],
    ['B', 'C', 'D1', 'A1'],
    ['A', 'A1', 'C1', 'C'],
    ['A', 'B', 'C', 'D'],
  ];
  it.each(sections.filter((_section, at) => DEEP || [0, 3, 4].includes(at)))(
    'checks both diagonal directions of %s%s%s%s',
    (p, q, r, t) => {
      const scene = templateScene('box', { a: '2', b: '3', c: '5' });
      for (const [first, second] of [
        [
          [p, r],
          [q, t],
        ],
        [
          [r, p],
          [t, q],
        ],
        [
          [q, t],
          [p, r],
        ],
      ] as LineRef[][]) {
        const result = proveOrdinaryLines(scene, first, second);
        expect(result.proof.applications.some((app) => app.rule === 'section.diagonal-midpoints')).toBe(true);
        noTranslation(result);
      }
    },
  );
  it('does not invent a parallelogram-diagonal argument for other native line roles', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const [first, second] of [
      [
        ['A', 'C1'],
        ['A', 'B1'],
      ],
      [
        ['A', 'C1'],
        ['B', 'C1'],
      ],
      [
        ['A', 'B'],
        ['C1', 'D1'],
      ],
    ] as LineRef[][])
      expect(proveOrdinaryLines(scene, first, second).proof.applications.some((app) => app.rule === 'section.diagonal-midpoints')).toBe(
        false,
      );
  });
  it.each(['school-prism6-three-perpendiculars', 'school-tetrahedron-face-median'])('retains the actual closure source %s', (id) => {
    const task = LIBRARY.find((task) => task.id === id)!,
      loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const slots = loaded.loaded.slots;
    if (!Array.isArray(slots.l1) || !Array.isArray(slots.l2)) throw Error('Expected line slots');
    const result = proveOrdinaryLines(loaded.loaded.scene, slots.l1 as unknown as LineRef, slots.l2 as unknown as LineRef);
    expect(result.solution.answerTex).toBe(task.expected);
    expect(result.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
    assertRetainedAngleEvidence(result);
  });
  it('reads both half-angles of an equilateral face from its median', () => {
    const scene = templateScene('tetrahedron', { a: '3/2' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'D', b: 'C' } });
    for (const side of ['C', 'D']) {
      const result = proveOrdinaryLines(scene, [side, 'B'], ['B', 'K']);
      expect(result.proof.applications.some((app) => app.rule === 'angle.equilateral-median')).toBe(true);
      expect(result.proof.applications.some((app) => app.rule.startsWith('metric.'))).toBe(false);
      const rows = result.solution.steps.flatMap((step) => step.lines).join('\n');
      expect(rows).toContain('\\dfrac{60^\\circ}{2}=30^\\circ');
      expect(rows).not.toContain('\\cos');
    }
  });
  it('never turns a nonmedian source or an adjacent native role into the three-perpendiculars construction', () => {
    const prism = templateScene('prism', { n: '6', a: '2', h: '3', origin: 'vertex' });
    const result = proveOrdinaryLines(prism, ['A', 'B1'], ['A', 'F']);
    expect(result.proof.applications.some((app) => app.rule === 'perpendicular.three')).toBe(false);
    const tetra = templateScene('tetrahedron', { a: '2' });
    tetra.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'C', t: '1/3' } });
    expect(
      proveOrdinaryLines(tetra, ['A', 'M'], ['A', 'B']).proof.applications.some((app) => app.rule === 'metric.isosceles-altitude'),
    ).toBe(false);
  });
});
