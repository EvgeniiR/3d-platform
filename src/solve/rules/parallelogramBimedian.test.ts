import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { RAD_ONE, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { application, candidate, ref } from '../claim/core.testSupport';
import { applicationId, auxiliaryId, canonicalLine, factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, PointDefinition, Square } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { definitionBox } from './definitionBoxPrism';
import { constructionMidpoint } from './pilotSquarePyramid';
import { sectionParallelogramBimedian } from './sectionShapes';

const half = radFromRat(rat(1, 2));
describe('checked parallelogram centre reuse', () => {
  it('sweeps scale, native faces, cyclic orders and reversal without a second centre definition', () => {
    for (const scale of ['1/3', '4', 'sqrt(2)']) {
      const scene = templateScene('cube', { a: scale });
      const initial = createFigureSnapshot(scene, [], {}, {})!;
      if (initial.figure?.kind !== 'box') throw Error('Expected box');
      for (const original of [initial.figure.bottom, initial.figure.top])
        for (let start = 0; start < 4; start++)
          for (const direction of [1, -1]) {
            const cycle = original.map((_, i) => original[(start + direction * i + 4) % 4]) as unknown as Square;
            const definitions: PointDefinition[] = [
              { kind: 'midpoint', a: cycle[0], b: cycle[2] },
              { kind: 'midpoint', a: cycle[0], b: cycle[1] },
              { kind: 'midpoint', a: cycle[2], b: cycle[3] },
            ];
            const [centre, first, second] = definitions.map(auxiliaryId);
            const snapshot = createFigureSnapshot(
              scene,
              [],
              {},
              Object.fromEntries(definitions.map((definition) => [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }])),
            )!;
            const boxBinding = { kind: 'definition.box', source: 'figure' } as const;
            const box = application(snapshot, boxBinding, [], definitionBox.check(snapshot, boxBinding, [])!.outputs);
            const square = box.outputs.findIndex((c) => c.kind === 'square' && factKey(c) === factKey({ kind: 'square', cycle }));
            const mids = definitions.map((d) => {
              if (d.kind !== 'midpoint') throw Error('Expected midpoint');
              const binding = { kind: 'construction.midpoint', point: auxiliaryId(d), a: d.a, b: d.b } as const;
              const checked = constructionMidpoint.check(snapshot, binding, [])!;
              return application(snapshot, binding, [], checked.outputs, checked.introduces);
            });
            const binding = { kind: 'section.parallelogram-bimedian', cycle, centre, first, second } as const;
            const premises = [box.outputs[square], ...mids.map((a) => a.outputs[0])];
            const checked = sectionParallelogramBimedian.check(snapshot, binding, premises);
            expect(checked).not.toBeNull();
            expect(checked!.introduces).toEqual([]);
            expect(checked!.outputs).toEqual([
              { kind: 'division', point: centre, a: first, b: second, t: half },
              { kind: 'on-line', point: second, line: canonicalLine([first, centre]) },
            ]);
            expect(holds(snapshot, checked!.outputs[0])).toBe(true);
            for (let omitted = 0; omitted < premises.length; omitted++)
              expect(
                sectionParallelogramBimedian.check(
                  snapshot,
                  binding,
                  premises.filter((_, i) => i !== omitted),
                ),
              ).toBeNull();
            const payload = {
              snapshot: snapshot.id,
              rule: binding.kind,
              revision: sectionParallelogramBimedian.revision,
              binding,
              premises: [ref(box, square), ...mids.map((a) => ref(a))],
              outputs: checked!.outputs,
              introduces: checked!.introduces,
            };
            const derived = { ...payload, id: applicationId(payload) };
            const apps = [box, ...mids, derived],
              proof = candidate(apps, derived);
            const replayed = replay(
              snapshot,
              proof.candidate,
              proof.store,
              [definitionBox, constructionMidpoint, sectionParallelogramBimedian],
              undefined,
              FIGURE_AUTHORITY,
              { context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false } },
            );
            expect(replayed.ok, !replayed.ok ? replayed.error : '').toBe(true);
            const coincident = definitions[0],
              fake = auxiliaryId({ ...coincident, kind: 'division', t: half } as PointDefinition);
            expect(sectionParallelogramBimedian.check(snapshot, { ...binding, centre: fake }, premises)).toBeNull();
            const wrong: Claim = { kind: 'division', point: centre, a: cycle[0], b: cycle[2], t: RAD_ONE };
            expect(sectionParallelogramBimedian.check(snapshot, binding, [premises[0], wrong, ...premises.slice(2)])).toBeNull();
          }
    }
  });
});

it('enumerates concrete shape and diagonal witnesses without a global first-match choice', () => {
  const scene = templateScene('cube', { a: '2' }),
    definitions: PointDefinition[] = [
      { kind: 'midpoint', a: 'A', b: 'C' },
      { kind: 'midpoint', a: 'A', b: 'B' },
      { kind: 'midpoint', a: 'C', b: 'D' },
    ];
  const [centre, first, second] = definitions.map(auxiliaryId),
    cycle: Square = ['A', 'B', 'C', 'D'];
  const snapshot = createFigureSnapshot(
    scene,
    [],
    {},
    Object.fromEntries(definitions.map((definition) => [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }])),
  )!;
  const facts: Claim[] = [
    { kind: 'square', cycle },
    { kind: 'shape', cycle, property: 'parallelogram' },
    { kind: 'division', point: centre, a: 'A', b: 'C', t: half },
    { kind: 'division', point: centre, a: 'B', b: 'D', t: half },
    { kind: 'division', point: first, a: 'A', b: 'B', t: half },
    { kind: 'division', point: second, a: 'C', b: 'D', t: half },
  ];
  const binding = { kind: 'section.parallelogram-bimedian', cycle, centre, first, second } as const;
  const proposals = [
    ...sectionParallelogramBimedian.boundDiscovery!.propose(
      { snapshot, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true },
      binding,
    ),
  ];
  expect(proposals).toHaveLength(4);
  for (const proposal of proposals) {
    const premises = proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!);
    expect(premises.map((claim) => claim.kind)).toEqual([premises[0].kind, 'division', 'division', 'division']);
    const checked = sectionParallelogramBimedian.check(snapshot, binding, premises);
    expect(checked?.outputs).toEqual([
      { kind: 'division', point: centre, a: first, b: second, t: half },
      { kind: 'on-line', point: second, line: canonicalLine([first, centre]) },
    ]);
  }
});
