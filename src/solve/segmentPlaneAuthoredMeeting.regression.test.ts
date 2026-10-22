/**
 * A plane that meets an edge segment at a point the statement itself authors (a division point of the segment that
 * is also a point of the plane) is argued from that point's definition, whatever the carrier of the plane.
 * Expected values come from the authored share and the resolved edge, never from the solver.
 */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radDiv, radEq, radFromInt, radMul, radSquare, radSub, RAD_ONE } from '../math/rad';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { sweepSize } from '../test/deep.testSupport';
import { AUTHORINGS, FRAMES, authored, frac, prepare, rootClaim } from './authoredCorner.testSupport';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));

// Sampled in the default tier (one share, every figure and authoring); DEEP=1 runs both shares.
const SHARES: readonly [number, number][] = sweepSize(
  [[1, 3]],
  [
    [1, 3],
    [2, 5],
  ],
);

for (const frame of FRAMES)
  for (const [p, q] of SHARES)
    it(`measures a corner plane at the authored point of the edge: ${frame.id}, share ${p}/${q}`, () => {
      for (const how of AUTHORINGS)
        for (const reversed of [false, true])
          for (const kind of ['segment-plane-ratio', 'segment-plane-length'] as const) {
            const x = frame.ring[1],
              y = frame.ring[frame.ring.length - 1],
              z = frame.top?.[0] ?? frame.apex!;
            const task: LibraryTask = {
              id: `p07/${frame.id}/${p}-${q}/${how}/${reversed}/${kind}`,
              title: 'authored meeting',
              statement: 'x',
              template: frame.template,
              extras: [
                { name: 'M', def: authored('A', x, p, q, how) },
                { name: 'N', def: authored('A', y, p, q, how) },
                { name: 'K', def: authored('A', z, p, q, how) },
              ],
              kind,
              slots: { plane: ['M', 'N', 'K'], from: [reversed ? x : 'A'], to: [reversed ? 'A' : x] },
              methods: ['synthetic', 'coordinate'],
            };
            const { input, sceneLength } = prepare(task);
            const result = solve(kind, input);
            const label = `${task.id}: ${result.ok ? '' : result.error}`;
            expect(result.ok, label).toBe(true);
            if (!result.ok) continue;
            expect(result.solution.argument, label).toBe('school');
            const { claim } = rootClaim(result);
            const share = reversed ? radSub(RAD_ONE, frac(p, q)) : frac(p, q);
            if (kind === 'segment-plane-ratio') {
              expect(claim.kind).toBe('length-ratio-sq');
              if (claim.kind === 'length-ratio-sq')
                expect(radEq(claim.value, radSquare(radDiv(share, radSub(RAD_ONE, share))!)), label).toBe(true);
            } else {
              expect(claim.kind).toBe('length-sq');
              if (claim.kind === 'length-sq') expect(radEq(claim.value, radMul(radSquare(share), sceneLength('A', x))), label).toBe(true);
            }
            expect(
              result.solution.steps.every((s) => !!s.note && s.cues.length > 0),
              label,
            ).toBe(true);
          }
    });

// The face diagonals from the corner: the far vertex of each face of the corner whose two sides are rays of the plane.
const DIAGONALS: Record<string, readonly string[]> = {
  cube: ['C', 'B1', 'D1'],
  box: ['C', 'B1', 'D1'],
  'prism-3': ['B1', 'C1'],
  'pyramid-4': ['C'],
};

for (const frame of FRAMES.filter((entry) => DIAGONALS[entry.id]))
  for (const [p, q] of SHARES)
    it(`measures a corner plane at the face diagonal from the vertex: ${frame.id}, share ${p}/${q}`, () => {
      for (const far of DIAGONALS[frame.id])
        for (const how of [AUTHORINGS[0], AUTHORINGS[3]])
          for (const reversed of [false, true])
            for (const kind of ['segment-plane-ratio', 'segment-plane-length'] as const) {
              const ends = [frame.ring[1], frame.ring[frame.ring.length - 1], frame.top?.[0] ?? frame.apex!];
              const task: LibraryTask = {
                id: `p07/diagonal/${frame.id}/${p}-${q}/${how}/${far}/${reversed}/${kind}`,
                title: 'diagonal meeting',
                statement: 'x',
                template: frame.template,
                extras: ends.map((end, at) => ({ name: 'MNK'[at], def: authored('A', end, p, q, how) })),
                kind,
                slots: { plane: ['M', 'N', 'K'], from: [reversed ? far : 'A'], to: [reversed ? 'A' : far] },
                methods: ['synthetic', 'coordinate'],
              };
              const { input, sceneLength } = prepare(task);
              const result = solve(kind, input);
              const label = `${task.id}: ${result.ok ? '' : result.error}`;
              expect(result.ok, label).toBe(true);
              if (!result.ok) continue;
              expect(result.solution.argument, label).toBe('school');
              const { claim } = rootClaim(result);
              // The meeting divides the diagonal from the corner at half the share of the rays.
              const half = radMul(frac(p, q), frac(1, 2)),
                share = reversed ? radSub(RAD_ONE, half) : half;
              if (kind === 'segment-plane-ratio') {
                expect(claim.kind).toBe('length-ratio-sq');
                if (claim.kind === 'length-ratio-sq')
                  expect(radEq(claim.value, radSquare(radDiv(share, radSub(RAD_ONE, share))!)), label).toBe(true);
              } else {
                expect(claim.kind).toBe('length-sq');
                if (claim.kind === 'length-sq')
                  expect(radEq(claim.value, radMul(radSquare(share), sceneLength('A', far))), label).toBe(true);
              }
              expect(
                result.solution.steps.every((step) => !!step.note && step.cues.length > 0),
                label,
              ).toBe(true);
            }
    });

it('never argues a diagonal meeting from the homothety of a plane whose shares differ', () => {
  for (const frame of FRAMES.filter((entry) => DIAGONALS[entry.id])) {
    const ends = [frame.ring[1], frame.ring[frame.ring.length - 1], frame.top?.[0] ?? frame.apex!];
    const task: LibraryTask = {
      id: `p07/diagonal-unequal/${frame.id}`,
      title: 'unequal shares',
      statement: 'x',
      template: frame.template,
      extras: ends.map((end, at) => ({ name: 'MNK'[at], def: authored('A', end, at === 2 ? 2 : 1, at === 2 ? 5 : 3, 'ratio') })),
      kind: 'segment-plane-ratio',
      slots: { plane: ['M', 'N', 'K'], from: ['A'], to: [DIAGONALS[frame.id][0]] },
      methods: ['synthetic', 'coordinate'],
    };
    const result = solve('segment-plane-ratio', prepare(task).input);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') continue;
    expect(
      rootClaim(result).proof.applications.some((app) => app.rule === 'section.midline-median'),
      frame.id,
    ).toBe(false);
  }
});

it('reaches the same authored meeting through every equivalent carrier of a mid-layer plane', () => {
  for (const frame of FRAMES.filter((f) => f.top))
    for (const kind of ['segment-plane-ratio', 'segment-plane-length'] as const)
      for (const carrier of ['three-points', 'parallel-plane', 'parallel-line', 'parallel-lines'] as const) {
        const ring = frame.ring,
          top = frame.top!;
        const plane =
          carrier === 'three-points'
            ? ['P1', 'P2', 'P3']
            : carrier === 'parallel-plane'
              ? { refs: ['P1', ring[0], ring[1], ring[2]], form: 'parallel-plane' as const }
              : carrier === 'parallel-line'
                ? { refs: ['P1', 'P2', ring[1], ring[2]], form: 'parallel-line' as const }
                : { refs: ['P1', ring[0], ring[1], ring[1], ring[2]], form: 'parallel-lines' as const };
        const task: LibraryTask = {
          id: `p07/layer/${frame.id}/${carrier}/${kind}`,
          title: 'layer',
          statement: 'x',
          template: frame.template,
          extras: ring.slice(0, 3).map((name, i) => ({ name: `P${i + 1}`, def: authored(name, top[i], 1, 3, 'ratio') })),
          kind,
          slots: { plane, from: ['A'], to: [top[0]] },
          methods: ['synthetic', 'coordinate'],
        };
        const { input, sceneLength } = prepare(task);
        const result = solve(kind, input);
        const label = `${task.id}: ${result.ok ? '' : result.error}`;
        expect(result.ok, label).toBe(true);
        if (!result.ok) continue;
        expect(result.solution.argument, label).toBe('school');
        const { claim } = rootClaim(result);
        if (claim.kind === 'length-ratio-sq') expect(radEq(claim.value, frac(1, 4)), label).toBe(true);
        else if (claim.kind === 'length-sq') expect(radEq(claim.value, radMul(frac(1, 9), sceneLength('A', top[0]))), label).toBe(true);
        else throw Error(`unexpected root ${claim.kind}`);
      }
});

it('never takes a coincident decoy point for the meeting of a plane whose definition does not contain it', () => {
  // The plane through C1 and the midpoint of CD parallel to BD1 cuts BC at 2:1 from B; X is authored exactly there but belongs to no definition of the plane.
  const base = LIBRARY.find((entry) => entry.id === 'supplement1-cube-plane-c1m-bd1')!;
  for (const decoyAt of ['meeting', 'elsewhere'] as const) {
    const task: LibraryTask = structuredClone(base);
    task.extras = [
      ...task.extras!,
      { name: 'X', def: decoyAt === 'meeting' ? { kind: 'ratio', a: 'B', b: 'C', m: '2', n: '1' } : { kind: 'midpoint', a: 'A', b: 'B' } },
    ];
    const { input } = prepare(task);
    const decoy = input.allPoints!.find((point) => point.name === 'X')!;
    const result = solve('segment-plane-ratio', input);
    // A coincident decoy may only cost the school proof; it must never be the meeting of a certificate.
    if (decoyAt === 'elsewhere') expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') continue;
    const { root, claim } = rootClaim(result);
    expect(root.binding.kind).toBe('measure.trace-meeting');
    if (root.binding.kind === 'measure.trace-meeting') expect(root.binding.point).not.toBe(decoy.id);
    expect(claim.kind === 'length-ratio-sq' && radEq(claim.value, radSquare(radFromInt(2)))).toBe(true);
  }
});
