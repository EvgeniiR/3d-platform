/** Rational family acceptance uses the public loader and an independent prism relation. */
import { expect, it } from 'vitest';
import katex from 'katex';
import { parseExact } from '../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radSquare, radSub } from '../math/rad';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { yieldSweep } from '../test/sweep';
import { solve } from './solvers';
import { reviewedTraceInput } from './traceOptimization.testSupport';

it('proves mn/k over independent prism shares, heights, endpoint orientations and names', async () => {
  for (const h of ['3', '11/3'])
    for (const m of ['1/2', '2/3'])
      for (const n of ['1/3', '3/5'])
        for (const k of ['1/4', '2/7']) {
          const { task, input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk', (task) => {
            task.template.params.h = h;
            task.extras = [
              { name: 'M', def: { kind: 'on-line', a: 'A', b: 'A1', t: m } },
              { name: 'N', def: { kind: 'on-line', a: 'B', b: 'C', t: n } },
              { name: 'K', def: { kind: 'on-line', a: 'B', b: 'B1', t: k } },
            ];
          });
          const scene = structuredClone(input.scene!);
          scene.points.forEach((p, i) => {
            p.name = `Q${i + 1}`;
          });
          const renamed = assembleSolveInput({
            scene,
            taskKind: task.kind,
            slots: {
              plane: { refs: ['M', 'B', 'K', 'N'], form: 'parallel-line' },
              from: ['A'],
              to: ['C'],
            },
          });
          // In an affine frame A=0, B=b, C=c, AA₁=z, the plane is B+u(M-B)+v(K-N).
          // Its intersection tC has t=mn/(k+mn), hence AL/LC=t/(1-t)=mn/k.
          const ratio = radDiv(radMul(parseExact(m), parseExact(n)), parseExact(k))!;
          for (const reversed of [false, true])
            for (const method of ['synthetic', 'traces'] as const) {
              const result = solve(task.kind, {
                ...renamed,
                method,
                slots: {
                  ...renamed.slots,
                  from: reversed ? renamed.slots.to : renamed.slots.from,
                  to: reversed ? renamed.slots.from : renamed.slots.to,
                },
              });
              if (!result.ok || result.diagnostics?.kind !== 'semantic-proof')
                throw Error(`${m},${n},${k},${h},${method}: no school proof`);
              const proof = result.diagnostics.proof;
              const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
              const expected = reversed ? radDiv(RAD_ONE, ratio)! : ratio;
              expect(root.kind === 'length-ratio-sq' && radEq(root.value, radSquare(expected))).toBe(true);
              expect(result.solution.argument).toBe('school');
              expect(proof.applications.filter((app) => app.rule === 'section.triangle-scale')).toHaveLength(2);
              expect(result.solution.steps.every((step) => step.cues.length > 0)).toBe(true);
              for (const { lines } of result.solution.steps) {
                for (const line of lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
              }
              expect(result.search?.outcome).toBe('checked');
            }
          await yieldSweep();
        }
}, 120_000);

it('preserves endpoint, exterior and nonunique-intersection refusals at the public boundary', () => {
  for (const [m, n, k] of [
    ['0', '1/2', '1/4'],
    ['1/2', '1/2', '0'],
    ['-1', '1/2', '1/4'],
    ['-1/2', '1/2', '1/4'],
    ['1/2', '0', '0'],
  ]) {
    const { task, input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk', (task) => {
      task.extras = [
        { name: 'M', def: { kind: 'on-line', a: 'A', b: 'A1', t: m } },
        { name: 'N', def: { kind: 'on-line', a: 'B', b: 'C', t: n } },
        { name: 'K', def: { kind: 'on-line', a: 'B', b: 'B1', t: k } },
      ];
    });
    for (const method of ['synthetic', 'traces', 'coordinate'] as const) expect(solve(task.kind, { ...input, method }).ok).toBe(false);
  }
});

it('reads a checked prism length in either segment orientation after proving its whole length', () => {
  for (const [m, n, k, h] of [
    ['1/2', '1/3', '1/4', '3'],
    ['2/3', '3/5', '2/7', '11/3'],
    ['2/5', '1/2', '1/5', '8'],
  ]) {
    const { input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk', (task) => {
      task.template.params.h = h;
      task.extras = [
        { name: 'M', def: { kind: 'on-line', a: 'A', b: 'A1', t: m } },
        { name: 'N', def: { kind: 'on-line', a: 'B', b: 'C', t: n } },
        { name: 'K', def: { kind: 'on-line', a: 'B', b: 'B1', t: k } },
      ];
    });
    const product = radMul(parseExact(m), parseExact(n));
    const t = radDiv(product, radAdd(product, parseExact(k)))!;
    for (const reversed of [false, true]) {
      const result = solve('segment-plane-length', {
        ...input,
        method: 'synthetic',
        slots: { ...input.slots, from: reversed ? input.slots.to : input.slots.from, to: reversed ? input.slots.from : input.slots.to },
      });
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked prism length');
      const proof = result.diagnostics.proof;
      const root = proof.applications.find((app) => app.id === proof.root.app)!;
      const value = root.outputs[proof.root.output];
      const expected = radMul(parseExact('6'), reversed ? radSub(RAD_ONE, t) : t);
      expect(value.kind === 'length-sq' && radEq(value.value, radSquare(expected))).toBe(true);
      expect(
        root.premises.some((ref) => proof.applications.find((app) => app.id === ref.app)!.outputs[ref.output].kind === 'length-sq'),
      ).toBe(true);
    }
  }
});

it.each([undefined, 'P'])('substitutes a translated plane equation and resolves the meeting name %s', (name) => {
  let scene = templateScene('cube', { a: '6' });
  const id = (name: string) => scene.points.find((point) => point.name === name)!.id;
  scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: id('A'), b: id('A1') } }).scene;
  scene = addPoint(scene, { name: 'L', role: 'aux', def: { kind: 'midpoint', a: id('A'), b: id('B') } }).scene;
  if (name) scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: id('A'), b: id('C1') } }).scene;
  const kind = 'segment-plane-length';
  const input = assembleSolveInput({
    scene,
    taskKind: kind,
    slots: {
      from: [id('A')],
      to: [id('C1')],
      plane: { refs: [id('K'), id('A'), id('B'), id('C')], form: 'parallel-plane' },
    },
  });
  const result = solve(kind, { ...input, method: 'coordinate' });
  if (!result.ok) throw new Error(result.error);
  const steps = result.solution.steps;
  expect(steps.some((step) => step.id === 'line-parameter')).toBe(false);
  const meeting = steps.find((step) => step.id === 'meeting-parameter')!;
  expect(meeting.lines).toContain('\\left(6t\\right)-3=-3+6t=0');
  expect(steps.find(({ id }) => id === 'plane-equation')?.lines[0]).toBe('\\alpha\\parallel (ABC),\\quad K\\in\\alpha');
  expect(result.solution.question).toContain('α');
  expect(meeting.defines).toBe(name ? undefined : 'M');
  expect(meeting.cues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: 'point', label: 'K' }),
      expect.objectContaining({ kind: 'plane', label: 'α' }),
      expect.objectContaining({ kind: 'point', label: name ?? 'M' }),
    ]),
  );
  expect(result.solution.answerTex.startsWith(`A${name ?? 'M'} = 3\\sqrt{3}`)).toBe(true);
});
