import { sectionBoundaryInventory } from './sectionBoundaryInventory';
import { sectionStrategyCapability } from './sectionSources';
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { holds } from '../claim/truth';
import { parseExact as q } from '../../math/parse';
import { radFromInt } from '../../math/rad';
import { auxiliaryId, semanticPlaneId } from '../claim/identity';
import { planeAnchors, planeDependencies } from '../claim/planes';
import { application, candidate } from '../claim/core.testSupport';
import { sourceAdmit } from './pilotSources';
import { sectionPlaneDefinition } from './sectionIncidence';
import { proofContext } from '../claim/policy';
import { replay, searchLimits } from '../claim/replay';
import { goalCornerRoles } from '../claim/sectionRoles';
import type { PointDefinition } from '../claim/types';
import { rebuild, sectionBase, sectionInput, sectionSnapshot } from '../sections/prepare.testSupport';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { SECTION_AUTHORITY, sectionCapability, parallelFaceSectionCycle } from './sectionSources';

/** Strategy recognition is an optimization; original-source eligibility follows the exact cut. */
function expectGeneralSource(snapshot: Parameters<typeof sectionCapability>[0]) {
  expect(sectionStrategyCapability(snapshot)).toBeNull();
  const inventory = sectionBoundaryInventory(snapshot);
  expect(sectionCapability(snapshot)).toEqual(inventory);
  expect(SECTION_AUTHORITY.validate(snapshot)).toBe(inventory !== null);
}
describe('section source authority', () => {
  it('admits the declared midpoint role orbits and retains original-source replay independently of their future shape proofs', () => {
    for (const [id, orbit, count, kind] of [
      ['cube-section-hexagon', 'cube-midpoint-hexagon', 3, 'section'],
      ['school-tetrahedron-midpoint-square-section', 'tetrahedron-midpoint-square', 1, 'section'],
      ['supplement1-hexprism-a1b1d', 'prism6-opposite-edge-hexagon', 2, 'section'],
      ['supplement1-cube-kind-klm', 'cube-midpoint-hexagon', 3, 'section-kind'],
    ] as const) {
      const original = sectionBase(libraryInput(LIBRARY.find((task) => task.id === id)!).input);
      const base = rebuild(original, {
        admission: { ...original.admission!, question: { ...original.admission!.question!, kind } },
        section: { ...original.section!, kind },
      });
      const cap = sectionCapability(base);
      expect(cap, id).toMatchObject({ family: 'midpoint-section', orbit, goalCorners: count, auxiliaries: 3 });
      if (cap?.family !== 'midpoint-section') throw new Error(id);
      expect(SECTION_AUTHORITY.validate(base)).toBe(true);
      expect(cap.anchors).toEqual(base.admission!.question!.plane.refs);
      expect(cap.boundary.filter((slot) => 'edge' in slot)).toHaveLength(count);
      expect(base.sources).toEqual(createFigureSnapshot(base.admission!.scene, base.admission!.selected, base.planes, {})!.sources);
      const context = proofContext({ method: 'synthetic', chapter: 'parallelism', allowBeyondSyllabus: false });
      for (const [source, entry] of Object.entries(base.sources)) {
        const app = application(base, { kind: 'source.admit', source }, [], [entry.claim]),
          graph = candidate([app]);
        expect(
          replay(base, graph.candidate, graph.store, [sourceAdmit], undefined, SECTION_AUTHORITY, {
            context,
            goalPolicy: {
              id: 'M-source-only',
              accept: (_snapshot, proof) => proof.applications.length === 1 && proof.applications[0].rule === 'source.admit',
            },
          }).ok,
        ).toBe(true);
      }
      expect(SECTION_AUTHORITY.validate(rebuild(base, { admission: undefined }))).toBe(false);
      expect(
        SECTION_AUTHORITY.validate(
          rebuild(base, {
            sources: {
              ...base.sources,
              invented: {
                claim: { kind: 'regular-polygon', cycle: ['M', 'N', 'K', 'P', 'Q', 'R'] },
                origin: { kind: 'template', clause: 'derived-section-regularity' },
              },
            },
          }),
        ),
      ).toBe(false);
      if (cap.orbit === 'prism6-opposite-edge-hexagon') {
        expect(cap.anchors).not.toContain(cap.roles.E);
        expect(cap.boundary).toContainEqual({ point: cap.roles.E });
        expect(Object.values(base.sources).some(({ claim }) => claim.kind === 'directed-scale')).toBe(false);
      }
    }
  });
  it('keeps M exact-half semantics over dimensions, endpoint orientation and finite native rotations', () => {
    for (const size of ['1/3', '6', 'sqrt(2)'])
      for (const reverse of [false, true]) {
        for (const [shape, edges, params] of [
          [
            'cube',
            [
              ['A', 'B'],
              ['B', 'C'],
              ['C', 'C1'],
            ],
            { a: size },
          ],
          [
            'tetrahedron',
            [
              ['A', 'B'],
              ['A', 'C'],
              ['C', 'D'],
            ],
            { a: size },
          ],
        ] as const) {
          const scene = templateScene(shape, params);
          edges.forEach(([a, b], i) =>
            scene.points.push({
              id: ['M', 'N', 'K'][i],
              name: ['M', 'N', 'K'][i],
              role: 'aux',
              def: { kind: 'on-line', a: reverse ? b : a, b: reverse ? a : b, t: '1/2' },
            }),
          );
          for (const refs of [
            ['M', 'N', 'K'],
            ['K', 'M', 'N'],
            ['N', 'K', 'M'],
          ]) {
            const base = sectionBase(assembleSolveInput({ scene, slots: { plane: refs } }));
            expect(SECTION_AUTHORITY.validate(base)).toBe(true);
            expect(sectionCapability(base)).toMatchObject({ family: 'midpoint-section', anchors: refs });
          }
        }
        const scene = templateScene('prism', { n: '6', a: size, h: '7/3', origin: reverse ? 'center' : 'vertex' }),
          ring = ['A', 'B', 'C', 'D', 'E', 'F'];
        for (let at = 0; at < 6; at++)
          for (const step of [1, -1]) {
            const [A, B, D] = [0, 1, 3].map((i) => ring[(at + step * i + 6) % 6]);
            const refs = reverse ? [A, B, `${D}1`] : [`${A}1`, `${B}1`, D];
            const base = sectionBase(assembleSolveInput({ scene, slots: { plane: refs } }));
            expect(SECTION_AUTHORITY.validate(base)).toBe(true);
            expect(sectionCapability(base)).toMatchObject({
              family: 'midpoint-section',
              orbit: 'prism6-opposite-edge-hexagon',
              anchors: refs,
              goalCorners: 2,
            });
          }
      }
  });
  it('keeps midpoint strategy roles strict while admitting other original-source cuts', () => {
    for (const [shape, edges] of [
      [
        'cube',
        [
          ['A', 'B'],
          ['B', 'C'],
          ['C', 'C1'],
        ],
      ],
      [
        'tetrahedron',
        [
          ['A', 'B'],
          ['A', 'C'],
          ['C', 'D'],
        ],
      ],
    ] as const)
      for (const t of ['-1', '0', '1/3', '2/3', '1', '2']) {
        const scene = templateScene(shape, { a: '6' });
        edges.forEach(([a, b], i) =>
          scene.points.push({
            id: ['M', 'N', 'K'][i],
            name: ['M', 'N', 'K'][i],
            role: 'aux',
            def: { kind: 'on-line', a, b, t: i === 1 ? t : '1/2' },
          }),
        );
        const base = sectionBase(assembleSolveInput({ scene, slots: { plane: ['M', 'N', 'K'] } }));
        expectGeneralSource(base);
      }
    const unequal = templateScene('box', { a: '6', b: '7', c: '6' });
    [
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'C1'],
    ].forEach(([a, b], i) =>
      unequal.points.push({ id: ['M', 'N', 'K'][i], name: ['M', 'N', 'K'][i], role: 'aux', def: { kind: 'midpoint', a, b } }),
    );
    const unequalBase = sectionBase(assembleSolveInput({ scene: unequal, slots: { plane: ['M', 'N', 'K'] } }));
    expect(sectionCapability(unequalBase)).toMatchObject({ family: 'midpoint-section', orbit: 'box-midpoint-hexagon' });
    expect(SECTION_AUTHORITY.validate(unequalBase)).toBe(true);
    expect(
      Object.values(unequalBase.sources).some(({ claim }) =>
        ['regular-polygon', 'section-boundary', 'section-area-sq'].includes(claim.kind),
      ),
    ).toBe(false);
    const tetra = templateScene('tetrahedron', { a: '6' });
    ['B', 'C', 'D'].forEach((b, i) =>
      tetra.points.push({ id: ['M', 'N', 'K'][i], name: ['M', 'N', 'K'][i], role: 'aux', def: { kind: 'midpoint', a: 'A', b } }),
    );
    expectGeneralSource(sectionBase(assembleSolveInput({ scene: tetra, slots: { plane: ['M', 'N', 'K'] } })));
    for (const [n, refs] of [
      ['6', ['A1', 'B1', 'C']],
      ['8', ['A1', 'B1', 'D']],
      ['12', ['A1', 'B1', 'D']],
    ] as const) {
      const scene = templateScene('prism', { n, a: '6', h: '5' });
      expectGeneralSource(sectionBase(assembleSolveInput({ scene, slots: { plane: [...refs] } })));
    }
  });
  it('retains the affine box midpoint orbit across unequal dimensions and authored endpoint and anchor orders', () => {
    for (const [a, b, c] of [
      ['3', '4', '12'],
      ['2', '3', '5'],
      ['3', '3', '5'],
      ['6', '6', '6'],
      ['1/2', '2/3', '2'],
    ] as const)
      for (const reverse of [false, true]) {
        const scene = templateScene('box', { a, b, c });
        [
          ['A', 'B'],
          ['B', 'C'],
          ['C', 'C1'],
        ].forEach(([first, second], at) =>
          scene.points.push({
            id: ['M', 'N', 'K'][at],
            name: ['M', 'N', 'K'][at],
            role: 'aux',
            def: { kind: 'on-line', a: reverse ? second : first, b: reverse ? first : second, t: '1/2' },
          }),
        );
        for (const plane of [
          ['M', 'N', 'K'],
          ['K', 'M', 'N'],
          ['N', 'M', 'K'],
        ]) {
          const base = sectionBase(assembleSolveInput({ scene, slots: { plane } }));
          expect(sectionCapability(base)).toMatchObject({
            family: 'midpoint-section',
            orbit: a === b && b === c ? 'cube-midpoint-hexagon' : 'box-midpoint-hexagon',
            anchors: plane,
            goalCorners: 3,
          });
          expect(SECTION_AUTHORITY.validate(base)).toBe(true);
          expect(base.sources).toEqual(createFigureSnapshot(scene, base.admission!.selected, base.planes, {})!.sources);
        }
      }
  });
  it('admits the first five F rows from original definitions and independently replays their source clauses', () => {
    const rows = [
      ['school-pyramid4-trapezoid-section', 'pyramid-edge-level', 1],
      ['supplement1-pyramid-abk', 'pyramid-edge-level', 1],
      ['supplement1-box-a1d1k', 'box-opposite-face', 1],
      ['supplement1-prism-kb1c1', 'prism-edge-level', 1],
      ['supplement1-prism-klm', 'prism-interior-anchor', 0],
    ] as const;
    for (const [id, orbit, goalCorners] of rows) {
      const base = sectionBase(libraryInput(LIBRARY.find((t) => t.id === id)!).input),
        cap = sectionCapability(base);
      expect(cap, id).toMatchObject({ family: 'parallel-face-section', orbit, goalCorners, auxiliaries: 3 });
      if (cap?.family !== 'parallel-face-section') throw new Error(id);
      expect(SECTION_AUTHORITY.validate(base)).toBe(true);
      expect(cap.anchors).toEqual(base.admission!.question!.plane.refs);
      expect(planeDependencies(base, base.section!.plane)).toEqual(cap.anchors);
      const context = proofContext({ method: 'traces', chapter: 'parallelism', allowBeyondSyllabus: false });
      // Source-only replay checks original authority; it is not an area/boundary policy or an activation gate.
      const options = {
        context,
        goalPolicy: {
          id: 'F-source-only',
          accept: (_snapshot: typeof base, proof: { applications: readonly { rule: string }[] }) =>
            proof.applications.length === 1 && proof.applications[0].rule === 'source.admit',
        },
      };
      for (const [source, entry] of Object.entries(base.sources)) {
        const app = application(base, { kind: 'source.admit', source }, [], [entry.claim]);
        const graph = candidate([app]);
        expect(replay(base, graph.candidate, graph.store, [sourceAdmit], undefined, SECTION_AUTHORITY, options).ok, source).toBe(true);
      }
      expect(
        Object.values(base.sources).some(
          ({ claim }) =>
            ['section-boundary', 'polygon-area-sq', 'section-area-sq'].includes(claim.kind) ||
            (claim.kind === 'in-plane' && claim.plane === base.section!.plane),
        ),
      ).toBe(false);
      expect(base.sources).toEqual(createFigureSnapshot(base.admission!.scene, base.admission!.selected, base.planes, {})!.sources);
      expect(SECTION_AUTHORITY.validate(rebuild(base, { admission: undefined }))).toBe(false);
      expect(
        SECTION_AUTHORITY.validate(
          rebuild(base, {
            sources: {
              ...base.sources,
              invented: {
                claim: { kind: 'division', point: 'imaginary', a: 'A', b: 'B', t: q('1/2') },
                origin: { kind: 'template', clause: 'derived-corner' },
              },
            },
          }),
        ),
      ).toBe(false);
      if (orbit === 'prism-interior-anchor') {
        const cycle = parallelFaceSectionCycle(cap, [])!;
        expect(cycle).not.toContain('M');
        expect(new Set(cycle)).toEqual(new Set(['K', 'L', 'C1', 'A1']));
        expect(holds(base, { kind: 'section-boundary', plane: base.section!.plane, cycle })).toBe(true); // Truth guard only.
        const binding = { kind: 'section.plane-definition' as const, plane: base.section!.plane };
        const output = sectionPlaneDefinition.check(base, binding, []);
        expect(output?.outputs).toContainEqual({ kind: 'in-plane', point: 'M', plane: base.section!.plane });
        expect(planeAnchors(base, base.section!.plane)).toContain('M');
        expect(base.sources['definition.M'].claim).toMatchObject({ kind: 'division', point: 'M' });
        const corrupted = rebuild(base, {
          points: { ...base.points, M: { origin: 'given', definition: { kind: 'division', a: 'A1', b: 'B1', t: q('1/2') } } },
        });
        expect(SECTION_AUTHORITY.validate(corrupted)).toBe(false);
      }
    }
  });
  it('keeps F interval admission exact under endpoint reversals, dimensions and ordered anchor permutations', () => {
    for (const orbit of ['pyramid', 'box', 'prism', 'interior'] as const)
      for (const t of ['1/100', '1/3', '1/2', 'sqrt(2)/2', '99/100'])
        for (const reverse of [false, true]) {
          const scene = templateScene(
            orbit === 'pyramid' ? 'pyramid' : orbit === 'box' ? 'box' : 'prism',
            orbit === 'box'
              ? { a: '7/3', b: 'sqrt(2)', c: '5' }
              : { n: orbit === 'pyramid' ? '4' : '3', a: '7/3', h: 'sqrt(2)', origin: reverse ? 'center' : 'vertex' },
          );
          const add = (id: string, a: string, b: string, u: string) =>
            scene.points.push({
              id,
              name: id,
              role: 'aux',
              def: { kind: 'on-line', a: reverse ? b : a, b: reverse ? a : b, t: reverse ? `1-(${u})` : u },
            });
          const refs =
            orbit === 'pyramid'
              ? ['A', 'B', 'K']
              : orbit === 'box'
                ? ['A1', 'D1', 'K']
                : orbit === 'prism'
                  ? ['K', 'B1', 'C1']
                  : ['K', 'L', 'M'];
          if (orbit === 'interior') {
            add('K', 'B', 'A', t);
            add('L', 'B', 'C', t);
            add('M', 'A1', 'C1', reverse ? '1/7' : 'sqrt(2)/2');
          } else
            add('K', orbit === 'pyramid' ? 'S' : orbit === 'box' ? 'C' : 'A', orbit === 'pyramid' ? 'C' : orbit === 'box' ? 'C1' : 'B', t);
          const base = sectionBase(assembleSolveInput({ scene, slots: { plane: reverse ? [...refs].reverse() : refs } })),
            cap = sectionCapability(base);
          expect(SECTION_AUTHORITY.validate(base), `${orbit}:${t}:${reverse}`).toBe(true);
          expect(cap?.family).toBe('parallel-face-section');
          if (cap?.family === 'parallel-face-section') expect(cap.anchors).toEqual(reverse ? [...refs].reverse() : refs);
        }
  });
  it('keeps parallel-face strategy roles strict while source eligibility follows the cut', () => {
    for (const [id, point, a, b] of [
      ['school-pyramid4-trapezoid-section', 'M', 'S', 'C'],
      ['supplement1-box-a1d1k', 'K', 'C', 'C1'],
      ['supplement1-prism-kb1c1', 'K', 'A', 'B'],
      ['supplement1-prism-klm', 'M', 'A1', 'C1'],
    ]) {
      const original = libraryInput(LIBRARY.find((t) => t.id === id)!).input;
      const refs = original.slots.plane.map((p) => p.id);
      for (const t of ['-1', '0', '1', '2']) {
        const scene = structuredClone(original.scene!);
        scene.points.find((p) => p.id === point)!.def = { kind: 'on-line', a, b, t };
        const base = sectionBase(assembleSolveInput({ scene, slots: { plane: refs } }));
        expectGeneralSource(base);
      }
    }
    const original = libraryInput(LIBRARY.find((t) => t.id === 'supplement1-prism-klm')!).input;
    for (const def of [
      { kind: 'on-line', a: 'B', b: 'C', t: '1/3' },
      { kind: 'on-line', a: 'A', b: 'C', t: '2/3' },
    ] as const) {
      const scene = structuredClone(original.scene!);
      scene.points.find((p) => p.id === 'L')!.def = def;
      expectGeneralSource(sectionBase(assembleSolveInput({ scene, slots: { plane: ['K', 'L', 'M'] } })));
    }
    for (const [kind, n, refs, a, b] of [
      ['prism', '6', ['K', 'B1', 'C1'], 'A', 'B'],
      ['pyramid', '6', ['A', 'B', 'K'], 'S', 'C'],
      ['prism', '3', ['K', 'A1', 'B1'], 'A', 'B'],
    ] as const) {
      const scene = templateScene(kind, { n, a: '6', h: '5' });
      scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a, b } });
      expectGeneralSource(sectionBase(assembleSolveInput({ scene, slots: { plane: [...refs] } })));
    }
  });
  it('admits only the five bounded H source orbits without deriving any image shares', () => {
    const rows = [
      ['school-pyramid4-parallel-midsection', 'pyramid-base-level', 1],
      ['school-pyramid6-parallel-section', 'pyramid-base-level', 3],
      ['supplement1-pyramid-mn-parallel-sa', 'pyramid-face-parallel-line', 1],
      ['supplement1-pyramid-parallel-ak-bk', 'pyramid-reference-directions', 2],
      ['supplement1-pyramid-parallel-sab', 'pyramid-face-parallel-plane', 2],
    ] as const;
    for (const [id, orbit, goals] of rows) {
      const base = sectionBase(libraryInput(LIBRARY.find((t) => t.id === id)!).input);
      const cap = sectionCapability(base);
      expect(cap, id).toMatchObject({ family: 'homothetic-section', orbit, goalCorners: goals, auxiliaries: 3 });
      if (cap?.family !== 'homothetic-section') throw new Error(id);
      expect(SECTION_AUTHORITY.validate(base), id).toBe(true);
      expect(cap.rays.filter((r) => r.given === null)).toHaveLength(goals);
      expect(cap.reference).toHaveLength(cap.rays.length);
      expect(
        Object.values(base.sources).some(({ claim }) =>
          ['polygon-area-sq', 'section-boundary', 'parallel-plane-directions', 'parallel-triangles'].includes(claim.kind),
        ),
      ).toBe(false);
      expect(SECTION_AUTHORITY.validate(rebuild(base, { admission: undefined }))).toBe(false);
      expect(
        SECTION_AUTHORITY.validate(
          rebuild(base, {
            sources: {
              ...base.sources,
              invented: {
                claim: { kind: 'polygon-area-sq', cycle: cap.reference, value: q('1') },
                origin: { kind: 'template', clause: 'derived-area' },
              },
            },
          }),
        ),
      ).toBe(false);
      if (orbit === 'pyramid-reference-directions') {
        expect(cap.reference).toContain('K');
        expect(cap.rays.some((r) => r.given === 'K')).toBe(false);
      }
    }
  });
  it('keeps the equal-level family strict, consecutive and orientation independent across its interval', () => {
    for (const n of [4, 6])
      for (const t of ['1/100', '1/3', '1/2', 'sqrt(2)/2', '99/100'])
        for (const reverse of [false, true]) {
          const scene = templateScene('pyramid', { n: String(n), a: '7/3', h: 'sqrt(2)' });
          for (const [id, end] of [
            ['M', 'A'],
            ['N', 'B'],
            ['K', 'C'],
          ])
            scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: reverse ? end : 'S', b: reverse ? 'S' : end, t } });
          const base = sectionBase(assembleSolveInput({ scene, slots: { plane: ['K', 'M', 'N'] } }));
          expect(SECTION_AUTHORITY.validate(base)).toBe(true);
          expect(sectionCapability(base)).toMatchObject({ family: 'homothetic-section', goalCorners: n - 3 });
        }
    for (const [n, ends, shares] of [
      [4, ['A', 'B', 'C'], ['1/2', '1/3', '1/2']],
      [6, ['A', 'C', 'E'], ['1/2', '1/2', '1/2']],
      [8, ['A', 'B', 'C'], ['1/2', '1/2', '1/2']],
      [4, ['A', 'B', 'C'], ['0', '0', '0']],
      [4, ['A', 'B', 'C'], ['1', '1', '1']],
      [6, ['A', 'B', 'C'], ['2', '2', '2']],
    ] as const) {
      const scene = templateScene('pyramid', { n: String(n), a: '6', h: '6' });
      ['M', 'N', 'K'].forEach((id, i) =>
        scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b: ends[i], t: shares[i] } }),
      );
      // A zero-level plane is degenerate; source recognition can still inspect its semantic request.
      const plane = { triple: ['M', 'N', 'K'] as const };
      const original = sectionBase(libraryInput(LIBRARY.find((t) => t.id === 'school-pyramid4-parallel-midsection')!).input);
      const figure = createFigureSnapshot(scene, ['M', 'N', 'K'], { [semanticPlaneId(plane)]: plane }, {});
      if (!figure) continue;
      const base = rebuild(figure, {
        admission: { ...figure.admission!, question: { kind: 'section', plane: { refs: ['M', 'N', 'K'] } } },
        section: { ...original.section!, plane: semanticPlaneId(plane), goalCorners: [] },
      });
      expectGeneralSource(base);
    }
  });
  it('keeps triangular homothety strategy roles strict under other valid cuts', () => {
    for (const id of ['supplement1-pyramid-mn-parallel-sa', 'supplement1-pyramid-parallel-ak-bk', 'supplement1-pyramid-parallel-sab']) {
      const original = libraryInput(LIBRARY.find((t) => t.id === id)!).input;
      const base = sectionBase(original),
        cap = sectionCapability(base);
      expect(cap?.family).toBe('homothetic-section');
      const scene = structuredClone(original.scene!);
      const p = scene.points.find((p) => p.id === (id.includes('ak-bk') ? 'K' : id.includes('mn-') ? 'N' : 'K'))!;
      p.def = id.includes('ak-bk')
        ? { kind: 'on-line', a: 'S', b: 'C', t: '1/3' }
        : id.includes('mn-')
          ? { kind: 'on-line', a: 'C', b: 'B', t: '1/3' }
          : { kind: 'on-line', a: 'S', b: 'C', t: '2' };
      const changed = assembleSolveInput({
        scene,
        slots: {
          plane: base.admission!.question!.plane.form
            ? { form: base.admission!.question!.plane.form, refs: [...base.admission!.question!.plane.refs] }
            : [...base.admission!.question!.plane.refs],
        },
      });
      expectGeneralSource(sectionBase(changed));
    }
  });
  it('recognizes exactly the requested native book inventories without source boundary or metric facts', () => {
    const rows = [
      ['cube-section-triangle', 'box-corner-triangle'],
      ['school-box-diagonal-section', 'box-diagonal-rectangle'],
      ['school-box-triangular-section', 'box-corner-triangle'],
      ['school-prism6-long-diagonal-section', 'prism6-long-rectangle'],
      ['school-prism6-short-diagonal-section', 'prism6-short-rectangle'],
      ['school-octahedron-equatorial-section', 'octahedron-central-square'],
      ['school-pyramid12-axial-section', 'pyramid12-axial-triangle'],
      ['supplement1-cube-abc1d1', 'box-opposite-edge-rectangle'],
      ['supplement1-box-adc1b1', 'box-opposite-edge-rectangle'],
      ['supplement1-cube-kind-a1bc1', 'box-corner-triangle'],
      ['supplement1-cube-kind-abc1', 'box-opposite-edge-rectangle'],
      ['supplement1-cube-kind-bdm', 'box-edge-point-triangle'],
    ];
    for (const [id, orbit] of rows) {
      const entry = LIBRARY.find((t) => t.id === id)!;
      expect(entry, id).toBeDefined();
      const base = sectionBase(libraryInput(entry).input),
        cap = sectionCapability(base);
      expect(cap, id).toMatchObject({ family: 'native-section', orbit, goalCorners: 0 });
      if (cap?.family !== 'native-section') throw new Error(id);
      expect(SECTION_AUTHORITY.validate(base), id).toBe(true);
      expect(goalCornerRoles(base, SECTION_AUTHORITY).size).toBe(0);
      // Selected truth guard only; recognition is not a theorem proof or area/kind acceptance.
      expect(holds(base, { kind: 'section-boundary', plane: base.section!.plane, cycle: cap.cycle }), id).toBe(true);
      expect(
        Object.values(base.sources).some(({ claim }) =>
          ['section-boundary', 'section-area-sq', 'section-kind', 'polygon-area-sq', 'in-plane'].includes(claim.kind),
        ),
      ).toBe(false);
      expect(
        SECTION_AUTHORITY.validate(
          rebuild(base, { section: { ...base.section!, goalCorners: [{ point: cap.cycle[0], edge: [cap.cycle[0], cap.cycle[1]] }] } }),
        ),
      ).toBe(false);
      expect(SECTION_AUTHORITY.validate(rebuild(base, { admission: undefined }))).toBe(false);
    }
  });
  it('keeps native requests finite under dimensions and anchor permutations', () => {
    for (const dimensions of [
      { a: '1/3', b: '7', c: 'sqrt(2)' },
      { a: '6', b: '6', c: '6' },
    ]) {
      const scene = templateScene('box', dimensions);
      let expected: readonly string[] | undefined;
      for (const refs of [
        ['A', 'C', 'A1'],
        ['C', 'A1', 'A'],
        ['A1', 'C', 'A'],
      ]) {
        const cap = sectionCapability(sectionBase(assembleSolveInput({ scene, slots: { plane: refs } })));
        expect(cap).toMatchObject({ family: 'native-section', anchors: refs, goalCorners: 0 });
        if (cap?.family !== 'native-section') throw new Error('Expected native inventory');
        if (expected) expect(cap.cycle).toEqual(expected);
        expected = cap.cycle;
      }
    }
    for (const [shape, params, refs] of [
      ['cube', { a: '6' }, ['A', 'B', 'C']],
      ['prism', { a: '6', h: '5', n: '6' }, ['A', 'B', 'C1']],
      ['prism', { a: '6', h: '5', n: '8' }, ['A', 'C', 'A1']],
      ['pyramid', { a: '6', h: '5', n: '12' }, ['S', 'A', 'F']],
      ['pyramid', { a: '6', h: '5', n: '4' }, ['S', 'A', 'C']],
      ['octahedron', { a: '6' }, ['A', 'B', 'S']],
    ] as const) {
      const base = sectionBase(assembleSolveInput({ scene: templateScene(shape, params), slots: { plane: [...refs] } }));
      expectGeneralSource(base);
    }
  });
  it('retains authored point identity while classifying interior, endpoint and continuation cuts', () => {
    for (const t of ['-1/3', '0', '1/100', '1/3', '1/2', 'sqrt(2)/2', '99/100', '1', '4/3'])
      for (const reverse of [false, true]) {
        const scene = templateScene('box', { a: '7/3', b: '5', c: 'sqrt(2)' });
        scene.points.push({
          id: 'M',
          name: 'M',
          role: 'aux',
          def: { kind: 'on-line', a: reverse ? 'C1' : 'C', b: reverse ? 'C' : 'C1', t },
        });
        scene.points.push({ id: 'unused', name: 'unused', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
        const base = sectionBase(assembleSolveInput({ scene, slots: { plane: ['B', 'D', 'M'] } }));
        const interior = !['-1/3', '0', '1', '4/3'].includes(t);
        expect(SECTION_AUTHORITY.validate(base)).toBe(sectionBoundaryInventory(base) !== null);
        expect(base.points.unused).toBeUndefined();
        if (interior) {
          expect(base.sources['definition.M'].claim.kind).toBe('division');
          const definition = base.points.M.definition;
          if (definition.kind !== 'division') throw Error('Expected authored division');
          expect(
            SECTION_AUTHORITY.validate(
              rebuild(base, {
                points: { ...base.points, M: { ...base.points.M, definition: { ...definition, t: q('5/7') } } },
              }),
            ),
          ).toBe(false);
          const source = base.sources['definition.M'];
          if (source.claim.kind !== 'division') throw Error('Expected source division');
          expect(
            SECTION_AUTHORITY.validate(
              rebuild(base, {
                sources: { ...base.sources, 'definition.M': { ...source, claim: { ...source.claim, t: q('5/7') } } },
              }),
            ),
          ).toBe(false);
          expect(
            SECTION_AUTHORITY.validate(rebuild(base, { points: { ...base.points, M: { ...base.points.M, origin: 'auxiliary' } } })),
          ).toBe(false);
        }
      }
  });
  it('composes original figure admission and keeps direction witnesses separate from anchors', () => {
    for (const family of ['cube', 'pyramid'] as const) {
      const snapshot = sectionSnapshot(family);
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
      expect(goalCornerRoles(snapshot, SECTION_AUTHORITY).size).toBe(family === 'cube' ? 5 : 2);
      expect(searchLimits({ auxiliaries: 99 }, snapshot).auxiliaries).toBe(99);
      expect(searchLimits({ auxiliaries: 1 }, snapshot).auxiliaries).toBe(1);
      expect(planeAnchors(snapshot, snapshot.section!.plane)).toEqual(family === 'cube' ? ['K'] : ['M', 'C']);
      expect(planeDependencies(snapshot, snapshot.section!.plane)).toHaveLength(4);
      expect(
        Object.values(snapshot.sources).some(
          (source) => source.claim.kind === 'section-boundary' || source.claim.kind === 'section-area-sq',
        ),
      ).toBe(false);
    }
    expect(searchLimits().goalCorners).toBe(0);
    expect(searchLimits().auxiliaries).toBe(3);
  });
  it('rejects corrupted retained requests, original givens and source metrics independently', () => {
    const snapshot = sectionSnapshot(),
      request = snapshot.section!,
      original = snapshot.admission!;
    const source = Object.keys(snapshot.sources)[0];
    for (const corrupted of [
      rebuild(snapshot, {
        admission: { ...original, question: { ...original.question!, plane: { form: 'parallel-plane', refs: ['K', 'A', 'B', 'C1'] } } },
      }),
      rebuild(snapshot, { admission: { ...original, question: { ...original.question!, plane: { refs: ['K', 'A1', 'B'] } } } }),
      rebuild(snapshot, { section: { ...request, kind: 'section-kind' } }),
      rebuild(snapshot, { admission: { ...original, selected: ['A', 'B', 'C'] } }),
      rebuild(snapshot, {
        sources: {
          ...snapshot.sources,
          forged: {
            claim: { kind: 'in-plane', point: 'A1', plane: request.plane },
            origin: { kind: 'template', clause: 'invented-direction-membership' },
          },
        },
      }),
      rebuild(snapshot, {
        sources: {
          ...snapshot.sources,
          [source]: { ...snapshot.sources[source], claim: { kind: 'length-sq', segment: ['A', 'B'], value: radFromInt(999) } },
        },
      }),
      rebuild(snapshot, {
        points: { ...snapshot.points, K: { ...snapshot.points.K, definition: { kind: 'division', a: 'A', b: 'A1', t: radFromInt(1) } } },
      }),
    ])
      expect(SECTION_AUTHORITY.validate(corrupted)).toBe(false);
  });
  it('rejects duplicate slots, non-edges, forged givens, endpoints and metric feet as goal corners', () => {
    const snapshot = sectionSnapshot(),
      request = snapshot.section!;
    const [first, second, ...rest] = request.goalCorners;
    const malformed = [
      rebuild(snapshot, { section: { ...request, goalCorners: [first, { ...second, edge: first.edge }, ...rest] } }),
      rebuild(snapshot, { section: { ...request, goalCorners: [{ ...first, edge: ['A', 'C'] }, second, ...rest] } }),
      rebuild(snapshot, { points: { ...snapshot.points, [first.point]: { ...snapshot.points[first.point], origin: 'given' } } }),
    ];
    for (const definition of [
      { kind: 'division', a: 'A', b: 'B', t: radFromInt(0) },
      { kind: 'division', a: 'A', b: 'B', t: radFromInt(1) },
      { kind: 'division', a: 'A', b: 'B', t: radFromInt(2) },
      { kind: 'foot-line', point: 'A1', line: ['A', 'B'] },
    ] satisfies PointDefinition[]) {
      const id = auxiliaryId(definition);
      malformed.push(
        rebuild(snapshot, {
          points: { ...snapshot.points, [id]: { origin: 'auxiliary', definition } },
          section: { ...request, goalCorners: [{ point: id, edge: ['A', 'B'] }, second, ...rest] },
        }),
      );
    }
    for (const candidate of malformed) {
      expect(SECTION_AUTHORITY.validate(candidate)).toBe(false);
      expect(SECTION_AUTHORITY.goalCorner!(candidate, first.point)).toBeNull();
    }
  });
  it('accepts derived planes through declared auxiliaries without admitting those planes as source claims', () => {
    const snapshot = sectionSnapshot();
    const point = snapshot.section!.goalCorners[0].point;
    const plane = { triple: [point, 'A', 'A1'] as const };
    const derived = rebuild(snapshot, { planes: { ...snapshot.planes, [semanticPlaneId(plane)]: plane } });
    expect(SECTION_AUTHORITY.validate(derived)).toBe(true);
    expect(derived.sources).toEqual(snapshot.sources);
  });
  it('retains the interior strategy and independently checks endpoint and continuation source cuts', () => {
    for (const t of ['1/100', '1/3', '1/2', '99/100']) {
      const base = sectionBase(sectionInput('cube', t, '7/3'));
      expect(SECTION_AUTHORITY.validate(base)).toBe(true);
      expect(sectionCapability(base)?.family).toBe('cube-parallel-triangle');
    }
    for (const t of ['-1', '0', '2']) expectGeneralSource(sectionBase(sectionInput('cube', t)));
  });
});
