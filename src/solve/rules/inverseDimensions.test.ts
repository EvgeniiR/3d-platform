import { describe, expect, it } from 'vitest';
import { radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { factKey, freezeSnapshot } from '../claim/identity';
import type { Claim, SnapshotInput } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { boxAxes, inverseBoxEdge, inverseBoxInputs } from './inverseDimensions';
import { orthogonal, sameLine } from './pilotIncidence';

function data(snapshot: NonNullable<ReturnType<typeof createFigureSnapshot>>): SnapshotInput {
  const { id: _id, ...input } = snapshot;
  return input;
}
function premises(snapshot: NonNullable<ReturnType<typeof createFigureSnapshot>>) {
  const box = snapshot.figure;
  if (box?.kind !== 'box') throw new Error('Box required');
  const [x, y, z] = boxAxes(box);
  return [
    orthogonal(x, y),
    orthogonal(x, z),
    orthogonal(y, z),
    ...inverseBoxInputs(box).map((segment) => {
      const source = Object.values(snapshot.sources).find((s) => s.claim.kind === 'length-sq' && sameLine(s.claim.segment, segment));
      if (!source) throw new Error('Actual source length required');
      return source.claim;
    }),
  ];
}
describe('inverse box dimensions', () => {
  it('admits only active stated lengths and derives every recovered edge over exact dimension grids', () => {
    for (const scale of ['1/3', '1', 'sqrt(2)']) {
      const product = (value: string) => `(${scale})*(${value})`;
      for (const a of [2, 3])
        for (const b of [3, 4])
          for (const c of [5, 12]) {
            const variants: readonly [string, Record<string, string>, readonly number[]][] = [
              ['cube', { definition: 'face-diagonal', faceDiagonal: product(`${a}*sqrt(2)`) }, [a, a, a]],
              ['cube', { definition: 'space-diagonal', spaceDiagonal: product(`${a}*sqrt(3)`) }, [a, a, a]],
              [
                'box',
                {
                  definition: 'space-diagonal',
                  a: product(`${a}`),
                  b: product(`${b}`),
                  spaceDiagonal: product(`sqrt(${a * a + b * b + c * c})`),
                },
                [a, b, c],
              ],
              [
                'box',
                {
                  definition: 'face-diagonals',
                  baseDiagonal: product(`sqrt(${a * a + b * b})`),
                  faceDiagonalAB: product(`sqrt(${a * a + c * c})`),
                  faceDiagonalAD: product(`sqrt(${b * b + c * c})`),
                },
                [a, b, c],
              ],
            ];
            for (const [id, params, edges] of variants) {
              const scene = templateScene(id, params);
              Object.assign(scene.template!.params, {
                ...(id === 'cube' || params.definition === 'face-diagonals' ? { a: 'inactive invalid', b: 'inactive invalid' } : {}),
                c: 'inactive invalid',
              });
              const snapshot = createFigureSnapshot(scene, [], {}, {});
              expect(snapshot, `${id}/${JSON.stringify(params)}`).not.toBeNull();
              if (!snapshot || snapshot.figure?.kind !== 'box') continue;
              expect(Object.values(snapshot.sources)).toHaveLength(id === 'cube' ? 1 : 3);
              const facts = premises(snapshot);
              for (const axis of [0, 1, 2] as const) {
                if (params.definition === 'space-diagonal' && id === 'box' && axis !== 2) continue;
                const binding = { kind: 'inverse.box-edge' as const, axis };
                const result = inverseBoxEdge.check(snapshot, binding, facts);
                expect(result).not.toBeNull();
                const expected = radSquare(radMul(parseExact(scale), radFromInt(edges[axis])));
                expect(result!.outputs).toHaveLength(4);
                for (const claim of result!.outputs) expect(claim.kind === 'length-sq' && radEq(claim.value, expected)).toBe(true);
                for (let omitted = 0; omitted < facts.length; omitted++)
                  expect(
                    inverseBoxEdge.check(
                      snapshot,
                      binding,
                      facts.filter((_, i) => i !== omitted),
                    ),
                  ).toBeNull();
                const altered = facts.map((claim, i): Claim =>
                  i === facts.length - 1 && claim.kind === 'length-sq' ? { ...claim, value: radFromInt(1) } : claim,
                );
                expect(inverseBoxEdge.check(snapshot, binding, altered)).toBeNull();
              }
            }
          }
    }
  });
  it('rejects fresh-identity forgeries of geometry metadata, givens, source clauses and source provenance', () => {
    const scene = templateScene('cube', { definition: 'face-diagonal', faceDiagonal: '4*sqrt(2)' });
    const snapshot = createFigureSnapshot(scene, [], {}, {})!;
    const input = data(snapshot),
      figure = snapshot.figure!;
    if (figure.kind !== 'box' || figure.mode !== 'cube-face-diagonal') throw new Error('Expected inverse cube');
    const [key, source] = Object.entries(input.sources)[0];
    const forged: SnapshotInput[] = [
      {
        ...input,
        figure: {
          ...figure,
          edges: [radFromInt(5), ...figure.edges.slice(1)] as [
            ReturnType<typeof radFromInt>,
            ReturnType<typeof radFromInt>,
            ReturnType<typeof radFromInt>,
          ],
        },
      },
      { ...input, figure: { ...figure, given: { ...figure.given, diagonal: radFromInt(4) } } },
      {
        ...input,
        figure: { ...figure, mode: 'cube-space-diagonal', given: { mode: 'cube-space-diagonal', diagonal: figure.given.diagonal } },
      },
      { ...input, sources: { [key]: { ...source, origin: { kind: 'template', clause: 'stated-box-edge' } } } },
      {
        ...input,
        sources: {
          [key]: {
            claim: { kind: 'length-sq', segment: ['A', 'B'], value: radFromInt(16) },
            origin: { kind: 'template', clause: 'stated-box-edge' },
          },
        },
      },
      { ...input, admission: { ...input.admission!, scene: templateScene('cube', { a: '4' }) } },
    ];
    for (const fake of forged) expect(FIGURE_AUTHORITY.validate(freezeSnapshot(fake))).toBe(false);
    expect(inverseBoxEdge.check(snapshot, { kind: 'inverse.box-edge', axis: 7 as 0 }, premises(snapshot))).toBeNull();
    const direct = createFigureSnapshot(templateScene('box', { a: '4', b: '4', c: '4' }), [], {}, {})!;
    expect(inverseBoxEdge.check(direct, { kind: 'inverse.box-edge', axis: 0 }, [])).toBeNull();
    expect(factKey(source.claim)).not.toBe(factKey({ kind: 'length-sq', segment: ['A', 'B'], value: radFromInt(16) }));
  });
  it('rejects stale coordinates, invalid diagonal lengths and unsupported modes before search', () => {
    for (const [id, params] of [
      ['cube', { definition: 'face-diagonal', faceDiagonal: '4*sqrt(2)' }],
      ['box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' }],
    ] as const) {
      const scene = templateScene(id, params),
        point = scene.points[0];
      if (point.def.kind !== 'coords') throw new Error('Native coordinates required');
      point.def.x = `(${point.def.x})+1/7`;
      expect(checkedFigureSource(scene)).toBeNull();
    }
    const scene = templateScene('cube', { definition: 'face-diagonal', faceDiagonal: '4*sqrt(2)' });
    for (const diagonal of ['0', '-2', 'invalid'])
      expect(
        checkedFigureSource({
          ...scene,
          template: { ...scene.template!, params: { definition: 'face-diagonal', faceDiagonal: diagonal } },
        }),
      ).toBeNull();
    expect(checkedFigureSource({ ...scene, template: { ...scene.template!, params: { definition: 'unknown', a: '4' } } })).toBeNull();
  });
});
