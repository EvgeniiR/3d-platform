import { expect, it } from 'vitest';
import { tr } from '../../i18n/messages';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { Claim, RuleBinding } from '../claim/types';
import { parseExact } from '../../math/parse';
import { ANGLE_PROJECTION_RULES } from '../rules/angleProjection';
import { distancePerpendicular } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { withStepViews } from '../stepViews';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { rootAngleWitness, sameWitnessRays } from './witnesses';

it.each([
  { kind: 'angle.line-plane-section', line: ['A', 'P'] },
  { kind: 'angle.line-plane-section', line: ['A', 'M'] },
  { kind: 'angle.line-plane-projection', line: ['A', 'P'] },
] as const)(
  'draws the original checked linear angle of $kind for $line and derives its true-shape view',
  ({ kind, line }) => {
    const snapshot = freezeSnapshot({
      points: {
        A: { ...fixed(0, 0, 0), name: 'A' },
        B: { ...fixed(3, 0, 0), name: 'B' },
        C: { ...fixed(0, 2, 0), name: 'C' },
        P: { ...fixed(3, 0, 4), name: 'P' },
        M: { ...fixed(6, 0, 8), name: 'M' },
      },
      planes: { base: { triple: ['A', 'B', 'C'] }, section: { triple: ['A', 'B', 'P'] } },
      sources: {},
      reservedNames: [],
    });
    const measured: Claim = {
      kind: 'angle',
      target: { kind: 'rays', at: 'A', first: 'P', second: 'B' },
      value: { cosSquared: parseExact('9/25'), cosSign: 1 },
    };
    const realization: Claim[] = [
      { kind: 'on-line', point: 'A', line },
      { kind: 'on-line', point: 'P', line },
    ];
    const premises: Claim[] =
      kind === 'angle.line-plane-section'
        ? [
            { kind: 'planes-perpendicular', first: 'section', second: 'base' },
            { kind: 'line-in-plane', line: ['A', 'P'], plane: 'section' },
            { kind: 'line-in-plane', line: ['A', 'B'], plane: 'section' },
            { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
            ...realization,
            measured,
          ]
        : [
            { kind: 'in-plane', point: 'A', plane: 'base' },
            ...realization,
            { kind: 'foot-plane', point: 'P', plane: 'base', foot: 'B' },
            measured,
          ];
    const binding: RuleBinding =
      kind === 'angle.line-plane-section'
        ? { kind, line, plane: 'base', section: 'section', at: 'A', far: 'P', along: 'B' }
        : { kind, line, plane: 'base', at: 'A', far: 'P', foot: 'B' };
    const rule = ANGLE_PROJECTION_RULES.find((entry) => entry.id === kind)!;
    const f = fragmentFixture(snapshot, premises, binding, rule);
    expect(rootAngleWitness(f.proof)).toEqual({ kind: 'rays', at: 'A', first: 'P', second: 'B', color: 'result' });
    const rendered = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, [sourceAdmit, rule])).rendered;
    const root = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(f.root.id))!;
    expect(root.note?.includes(tr('Прямые {{0}} и {{1}} совпадают.', [line.join(''), 'AP']))).toBe(line[1] === 'M');
    const arc = root.cues.find((cue) => cue.kind === 'angle' && cue.color === 'result');
    expect(arc?.kind).toBe('angle');
    if (arc?.kind !== 'angle') throw Error('Missing original linear-angle cue');
    expect(
      sameWitnessRays(
        { at: arc.at, first: arc.toward1, second: arc.toward2 },
        {
          at: f.proof.points.A,
          first: f.proof.points.P,
          second: f.proof.points.B,
        },
      ),
    ).toBe(true);
    const point = (id: string) => ({ id, name: id, position: f.proof.points[id] });
    const viewed = withStepViews(
      'angle-line-plane',
      { line: line.map(point), plane: ['A', 'B', 'C'].map(point) },
      {},
      {
        method: 'synthetic',
        question: '',
        steps: [...rendered.steps],
        answerTex: '',
        answerText: '',
        cues: [],
        warnings: [],
      },
    );
    expect(viewed.steps.find((step) => step.id === root.id)?.view?.trueShape).toBeDefined();
  },
);

it('uses only the original distance producer foot for a line-plane distance reading', () => {
  const extra: Claim[] = [
    { kind: 'in-plane', point: 'A', plane: 'base' },
    { kind: 'on-line', point: 'A', line: ['A', 'P'] },
    { kind: 'on-line', point: 'P', line: ['A', 'P'] },
    { kind: 'length-sq', segment: ['A', 'P'], value: parseExact('25') },
  ];
  const snapshot = freezeSnapshot({
    points: {
      A: { ...fixed(0, 0, 0), name: 'A' },
      B: { ...fixed(3, 0, 0), name: 'B' },
      C: { ...fixed(0, 2, 0), name: 'C' },
      P: { ...fixed(3, 0, 4), name: 'P' },
    },
    planes: { base: { triple: ['A', 'B', 'C'] } },
    sources: Object.fromEntries(
      extra.map((claim, at) => [`given:${at}`, { claim, origin: { kind: 'template' as const, clause: 'isolated-render-fixture' } }]),
    ),
    reservedNames: [],
  });
  const f = fragmentFixture(
    snapshot,
    [
      { kind: 'in-plane', point: 'B', plane: 'base' },
      { kind: 'line-perp-plane', line: ['B', 'P'], plane: 'base' },
      { kind: 'length-sq', segment: ['B', 'P'], value: parseExact('16') },
    ],
    { kind: 'distance.perpendicular', point: 'P', plane: 'base', foot: 'B' },
    distancePerpendicular,
  );
  const rule = ANGLE_PROJECTION_RULES.find((entry) => entry.id === 'angle.line-plane-distance')!;
  const binding: RuleBinding = { kind: 'angle.line-plane-distance', line: ['A', 'P'], plane: 'base', at: 'A', far: 'P' };
  const parents = extra.map((claim, at) => application(f.snapshot, { kind: 'source.admit', source: `given:${at}` }, [], [claim]));
  const inputs = [...extra.slice(0, 3), f.root.outputs[0], extra[3]];
  const result = rule.check(f.snapshot, binding, inputs);
  expect(result).not.toBeNull();
  if (!result) throw Error('Original distance reading rejected its checked inputs');
  const root = application(
    f.snapshot,
    binding,
    [...parents.slice(0, 3).map((app) => ref(app)), ref(f.root), ref(parents[3])],
    result.outputs,
  );
  const submitted = candidate([...f.proof.applications, ...parents, root]);
  const rules = [...f.rules, rule];
  const checked = replay(
    f.snapshot,
    submitted.candidate,
    submitted.store,
    rules,
    {},
    { validate: () => true },
    {
      context: f.proof.context,
    },
  );
  expect(checked.ok).toBe(true);
  if (!checked.ok) throw Error(checked.error);
  expect(rootAngleWitness(checked.proof)).toEqual({ kind: 'rays', at: 'A', first: 'P', second: 'B', color: 'result' });
  const rendered = renderSemanticProof(f.snapshot, checked.proof, buildRenderPlan(f.snapshot, checked.proof, rules)).rendered;
  const point = (id: string) => ({ id, name: id, position: checked.proof.points[id] });
  const viewed = withStepViews(
    'angle-line-plane',
    { line: ['A', 'P'].map(point), plane: ['A', 'B', 'C'].map(point) },
    {},
    {
      method: 'synthetic',
      question: '',
      steps: [...rendered.steps],
      answerTex: '',
      answerText: '',
      cues: [],
      warnings: [],
    },
  );
  const final = viewed.steps.find((step) => rendered.diagnostics[step.id].includes(root.id))!;
  expect(final.view?.trueShape).toBeDefined();
  expect(final.cues.some((cue) => cue.kind === 'angle' && cue.color === 'result')).toBe(true);
  // A given scalar distance carries no foot identity and cannot invent an angle witness.
  const scalarOnly = fragmentFixture(snapshot, inputs, binding, rule);
  expect(rootAngleWitness(scalarOnly.proof)).toBeNull();
});
