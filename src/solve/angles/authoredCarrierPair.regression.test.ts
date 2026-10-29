/** Public equivalence follows retained incidences, with an independent square-box angle oracle. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import type { PointDef } from '../../model/types';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { solve } from '../solvers';
import { getMethodOptions } from '../methods';
import { prepareAngle } from './prepare';
import { ANGLE_RULES } from './registry';
import { angleMethodPolicy } from './methodPolicy';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { replay } from '../claim/replay';
import { yieldSweep } from '../../test/sweep';

const pairs: readonly (readonly [PointDef, PointDef])[] = [
  [
    { kind: 'midpoint', a: 'B', b: 'D' },
    { kind: 'ratio', a: 'B', b: 'D', m: '1', n: '3' },
  ],
  [
    { kind: 'on-line', a: 'B', b: 'D', t: '-1/2' },
    { kind: 'on-line', a: 'D', b: 'B', t: '1/3' },
  ],
  [
    { kind: 'ratio', a: 'B', b: 'D', m: '1', n: '99' },
    { kind: 'on-line', a: 'D', b: 'B', t: '1/100' },
  ],
];
function lesson(a: string, h: string, defs: readonly [PointDef, PointDef], b = a) {
  let scene = templateScene('box', { a, b, c: h });
  scene = addPoint(scene, { name: 'T', role: 'aux', def: defs[0] }).scene;
  scene = addPoint(scene, { name: 'U', role: 'aux', def: defs[1] }).scene;
  return scene;
}
afterEach(() => setAppLocale('ru'));
it.each(['1/3', '4', 'sqrt(2)'])(
  'proves the same plane over authored shares, point order and heights with side %s',
  async (a) => {
    for (const h of ['2', '7/3'])
      for (const [at, defs] of pairs.entries())
        for (const reversed of [false, true]) {
          await yieldSweep();
          const scene = lesson(a, h, defs);
          if (reversed)
            scene.points.reverse().forEach((p, i) => {
              p.name = `Q${i + 1}`;
            });
          setAppLocale(reversed ? 'en' : 'ru');
          const orders = [
            ['T', 'U', 'C1'],
            ['U', 'C1', 'T'],
            ['C1', 'T', 'U'],
          ];
          const input = assembleSolveInput({
            scene,
            taskKind: 'angle-line-plane',
            slots: { line: reversed ? ['A1', 'A'] : ['A', 'A1'], plane: orders[at] },
          });
          const result = solve('angle-line-plane', { ...input, method: 'synthetic' });
          const coordinate = solve('angle-line-plane', { ...input, method: 'coordinate' });
          if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Missing checked proof' : result.error);
          const proof = result.diagnostics.proof;
          const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
          // A normal to (BDC1) is proportional to (h,h,a). The vertical line's
          // angle with the plane has cosine squared 2h²/(a²+2h²).
          const twiceHeightSquared = radMul(radFromInt(2), radSquare(parseExact(h)));
          const expected = radDiv(twiceHeightSquared, radAdd(radSquare(parseExact(a)), twiceHeightSquared))!;
          expect(root.kind === 'angle' && radEq(root.value.cosSquared, expected)).toBe(true);
          expect(coordinate.ok && coordinate.solution.answerTex).toBe(result.solution.answerTex);
          const prepared = prepareAngle('angle-line-plane', { ...input, method: 'synthetic' });
          if (prepared.status !== 'ready') throw Error(prepared.status);
          const snapshot = result.diagnostics.snapshot;
          if (!snapshot) throw Error('Missing original checked source snapshot');
          expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
          expect(
            replay(
              snapshot,
              { root: proof.root, applications: proof.applications.map((app) => app.id) },
              Object.fromEntries(proof.applications.map((app) => [app.id, app])),
              ANGLE_RULES,
              {},
              FIGURE_AUTHORITY,
              {
                context: proof.context,
                goalPolicy: angleMethodPolicy(snapshot, prepared.question, 'geometry'),
              },
            ).ok,
          ).toBe(true);
          expect(proof.applications.some((app) => app.rule === 'incidence.replace-carrier')).toBe(true);
          expect(proof.applications.filter((app) => app.introduces.length)).toHaveLength(1);
          const covered = Object.values(result.diagnostics.blocks).flat();
          expect(new Set(covered)).toEqual(new Set(proof.applications.map((app) => app.id)));
          expect(covered.length).toBe(new Set(covered).size);
          const steps = result.solution.steps;
          expect(new Set(steps.map((s) => s.title)).size).toBe(steps.length);
          expect(steps.every((s) => s.note && s.note.length <= 340 && s.cues.length)).toBe(true);
          expect(steps.at(-1)!.lines.join(' ')).toMatch(/varphi/);
          expect(result.solution.method).toBe('synthetic');
          expect(proof.context.method).toBe('synthetic');
          expect(input.scene!.points.map((p) => p.name)).toEqual(scene.points.map((p) => p.name));
        }
  },
  120_000,
);

it('keeps coincident, changed-carrier and coordinate-only points outside the shortcut', () => {
  const negatives: (readonly [PointDef, PointDef])[] = [
    [
      { kind: 'on-line', a: 'B', b: 'D', t: '1/3' },
      { kind: 'on-line', a: 'D', b: 'B', t: '2/3' },
    ],
    [
      { kind: 'on-line', a: 'B', b: 'D', t: '1/3' },
      { kind: 'on-line', a: 'B', b: 'C', t: '2/3' },
    ],
    [
      { kind: 'coords', x: '3', y: '1', z: '0' },
      { kind: 'coords', x: '1', y: '3', z: '0' },
    ],
  ];
  for (const defs of negatives) {
    const scene = lesson('4', '3', defs);
    const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] } });
    expect(solve('angle-line-plane', { ...input, method: 'synthetic' }).ok).toBe(false);
  }
});
it('advertises exactly the executable geometric method for the authored carrier', () => {
  const scene = lesson('4', '3', pairs[0]);
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] } });
  const options = getMethodOptions('angle-line-plane', input);
  expect(options.find((option) => option.method === 'synthetic')?.available).toBe(true);
});

it('admits distinct endpoint anchors and blocks the square-diagonal shortcut on an unequal face', () => {
  for (const [t, u] of [
    ['0', '1/3'],
    ['1', '2/3'],
    ['0', '1'],
  ]) {
    const scene = lesson('4', '3', [
      { kind: 'on-line', a: 'B', b: 'D', t },
      { kind: 'on-line', a: 'B', b: 'D', t: u },
    ]);
    const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] } });
    expect(solve('angle-line-plane', { ...input, method: 'synthetic' }).ok).toBe(true);
  }
  const scene = lesson('4', '3', pairs[0], '5');
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] } });
  expect(solve('angle-line-plane', { ...input, method: 'synthetic' }).ok).toBe(false);
  expect(solve('angle-line-plane', { ...input, method: 'coordinate' }).ok).toBe(true);
});
