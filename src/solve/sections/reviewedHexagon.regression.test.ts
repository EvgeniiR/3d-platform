/** Independent clipped-projection oracle and checked trace ancestry for the reviewed hexagon family. */
import { expect, it, vi } from 'vitest';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  restoreWalkthroughProgress,
  solutionSourceFingerprint,
  validateSolutionProgressCapture,
} from '../../app/solutionProgress';
import { createInitialState, reducer } from '../../app/store';
import { parseExact } from '../../math/parse';
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radEq, radFromInt, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { vEq, vScale } from '../../math/vec3';
import { captureArgument, createArgumentOperation, reconstructArgument } from '../argumentSelection';
import { parseArgumentIntent } from '../argumentSelection/codec';
import { ARGUMENT_LIMITS, TRACE_SECTION_ARGUMENT_PROFILE } from '../argumentSelection/types';
import { proofSemanticSignature } from '../claim/proofQuality';
import * as discovery from '../planning/incrementalSearch';
import { solve } from '../solvers';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { sectionTraceProofCertificate } from './traceCertificate';
type Pair = readonly [Rad, Rad];
/** Clip the unit XZ square by 0 <= (x/u+z/v-1)/k <= 1, then use the plane's exact area factor. */
function oracle(us: string, vs: string, ws: string, a: string) {
  const u = parseExact(us),
    v = parseExact(vs),
    w = parseExact(ws),
    r = radSub(RAD_ONE, w),
    iu = radDiv(RAD_ONE, u)!,
    iv = radDiv(RAD_ONE, v)!;
  const k = radSub(radAdd(radMul(r, iu), iv), RAD_ONE);
  let polygon: Pair[] = [
    [RAD_ZERO, RAD_ZERO],
    [RAD_ONE, RAD_ZERO],
    [RAD_ONE, RAD_ONE],
    [RAD_ZERO, RAD_ONE],
  ];
  const height = ([x, z]: Pair) => radSub(radAdd(radMul(x, iu), radMul(z, iv)), RAD_ONE);
  for (const sign of [1, -1]) {
    const value = (p: Pair) => (sign === 1 ? height(p) : radSub(k, height(p))),
      next: Pair[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i],
        q = polygon[(i + 1) % polygon.length],
        f = value(p),
        g = value(q),
        inside = radSign(f) >= 0,
        other = radSign(g) >= 0;
      if (inside) next.push(p);
      if (inside !== other) {
        const t = radDiv(f, radSub(f, g))!;
        next.push([radAdd(p[0], radMul(t, radSub(q[0], p[0]))), radAdd(p[1], radMul(t, radSub(q[1], p[1])))]);
      }
    }
    polygon = next.filter((p, i) => !next.slice(0, i).some((q) => radEq(p[0], q[0]) && radEq(p[1], q[1])));
  }
  const twice = polygon.reduce((sum, p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    return radAdd(sum, radSub(radMul(p[0], q[1]), radMul(q[0], p[1])));
  }, RAD_ZERO);
  const projected = radDiv(twice, radFromInt(2))!,
    factor = radAdd(RAD_ONE, radDiv(radAdd(radSquare(iu), radSquare(iv)), radSquare(k))!);
  return {
    squared: radMul(radMul(radSquare(projected), factor), radSquare(radSquare(parseExact(a)))),
    points: polygon.map((p) => vScale({ x: p[0], y: radDiv(height(p), k)!, z: p[1] }, parseExact(a))),
  };
}
/** Authored points lie on the stated edges; intermediate trace intersections may lie outside the box. */
const sectionPositions = [
  ['1/3', '1/3', '1/2', '6'],
  ['1/4', '2/5', '1/3', '7/3'],
  ['3/4', '2/3', '2/3', '2'],
  ['7/20', '3/4', '1/2', '3'],
  ['3/8', '3/4', '1/2', '5'],
] as const;
it('includes a contour transition in the exact clipping reference positions', () => {
  const sizes = new Set(sectionPositions.map(([u, v, w, a]) => oracle(u, v, w, a).points.length));
  expect(sizes.size).toBeGreaterThan(1);
});

it('measures the cube hexagon through a clipped projection over its original traces', () => {
  const { task, input } = reviewedTraceInput('supplement1-cube-hexagon');
  const result = solve('section', input);
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof' || !result.diagnostics.snapshot)
    throw Error('Expected a checked trace section area');
  const { proof, snapshot } = result.diagnostics;
  const certificate = sectionTraceProofCertificate(snapshot, proof);
  expect(certificate).not.toBeNull();
  const root = proof.applications.find(({ id }) => id === proof.root.app)!;
  const answer = root.outputs[proof.root.output];
  if (answer.kind !== 'section-area-sq') throw Error('Expected an area goal');
  const expected = oracle(...sectionPositions[0]);
  expect(radEq(answer.value, expected.squared)).toBe(true);
  expect(answer.cycle).toHaveLength(expected.points.length);
  expect(answer.cycle.every((point) => expected.points.some((position) => vEq(proof.points[point], position)))).toBe(true);
  expect(root.premises.some(({ app }) => app === certificate!.boundaryApplication)).toBe(true);
  expect(proof.applications.some(({ rule }) => rule === 'section.area-corner-cuts')).toBe(true);
  expect(proof.applications.some(({ rule }) => rule === 'section.area-projection')).toBe(true);
  expect(proof.quality?.cost).toBeLessThanOrEqual(169);
  const helpers = proof.applications.flatMap(({ introduces }) => introduces).filter((point) => !answer.cycle.includes(point));
  expect(helpers).toHaveLength(4);

  const saved = captureArgument('section', input, result, createArgumentOperation());
  if (saved.status !== 'ready') throw Error(`Could not capture the checked projection: ${saved.reason}`);
  expect(saved.intent.profile).toBe(TRACE_SECTION_ARGUMENT_PROFILE);
  expect(new TextEncoder().encode(JSON.stringify(saved.intent)).length).toBeLessThanOrEqual(ARGUMENT_LIMITS.bytes);
  const stored = JSON.parse(JSON.stringify(saved.intent));
  expect(parseArgumentIntent({ ...stored, kind: 'angle-lines' })).toMatchObject({ status: 'invalid', reason: 'trace-section-scope' });
  expect(parseArgumentIntent({ ...stored, identifiers: [...stored.identifiers, stored.identifiers[0]] })).toMatchObject({
    status: 'invalid',
    reason: 'trace-section-identifiers',
  });
  expect(parseArgumentIntent({ ...stored, goal: { ...stored.goal, plane: '~missing' } })).toMatchObject({
    status: 'invalid',
    reason: 'trace-section-reference',
  });
  const [first, ...remaining] = stored.program;
  expect(parseArgumentIntent({ ...stored, program: [[first[0], first[1], [-1], first[3], first[4]], ...remaining] })).toMatchObject({
    status: 'invalid',
    reason: 'trace-section-port',
  });
  expect(parseArgumentIntent({ ...stored, program: [[first[0], first[1], [0], first[3], first[4]], ...remaining] })).toMatchObject({
    status: 'invalid',
    reason: 'producer-port',
  });
  const state = reducer(createInitialState(), { type: 'load-library-task', task });
  const activeStepId = result.solution.steps[0].id;
  const disclosure = {
    revealed: 1,
    revealedStage: 'full',
    activeStepId,
    stepPlaneId: null,
    hideAnswer: true,
    walkthrough: 'card',
  } as const;
  const progress = validateSolutionProgressCapture(
    {
      version: 1,
      basis: solutionSourceFingerprint(state),
      source: captureSolutionSource(state),
      surface: 'walkthrough',
      walkthrough: captureWalkthroughProgress(disclosure, result.solution, { kind: 'argument', argument: stored }, result.diagnostics),
    },
    state,
  );
  if (progress.status !== 'ready') throw Error(`Could not capture document progress: ${progress.reason}`);
  const walked = progress.progress.walkthrough;
  if (walked?.selection.kind !== 'argument') throw Error('Expected the saved trace argument selection');
  const search = vi.spyOn(discovery, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('Restoration must replay the saved trace choices');
  });
  try {
    const restored = reconstructArgument('section', input, walked.selection.argument, createArgumentOperation());
    if (restored.status !== 'published') throw Error(`Could not reopen the checked projection: ${restored.reason}`);
    expect(restored.solution.answerTex).toBe(result.solution.answerTex);
    expect(restored.solution.route).toEqual(result.solution.route);
    expect(proofSemanticSignature(restored.diagnostics.proof)).toBe(proofSemanticSignature(proof));
    expect(restoreWalkthroughProgress(walked, restored.solution, restored.diagnostics)).toEqual({ status: 'ready', reveal: disclosure });
  } finally {
    search.mockRestore();
  }
}, 120_000);
