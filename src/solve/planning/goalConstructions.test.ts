import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { factShape } from '../claim/factShape';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { holds } from '../claim/truth';
import type { ClaimPattern, RuleRegistry } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from '../angles/registry';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';

const scene = templateScene('box', { a: '2', b: '3', c: '4' });
const base = ordinaryConstructorFrame(
  declareMetricSourcePlanes(
    createFigureSnapshot(
      scene,
      ['A', 'B', 'C', 'A1'],
      { base: { triple: ['A', 'B', 'C'] }, front: { triple: ['A', 'B', 'B1'] } },
      {},
      'definition-arena-v1',
    )!,
  ),
)!;
const limits = { proposals: 50000, combinations: 50000, applications: 512, facts: 512, depth: 40, auxiliaries: 3 };

describe('bounded ordinary school constructions', () => {
  it.each([
    ['line-angle', ANGLE_RULES, { kind: 'angle', target: { kind: 'lines', first: ['A', 'B'], second: ['A', 'C'] } }, '4/13'],
    ['translated-line-angle', ANGLE_RULES, { kind: 'angle', target: { kind: 'lines', first: ['A', 'B1'], second: ['B', 'C1'] } }, '64/125'],
    ['line-plane-angle', ANGLE_RULES, { kind: 'angle', target: { kind: 'line-plane', line: ['A', 'C1'], plane: 'base' } }, '13/29'],
    ['plane-angle', ANGLE_RULES, { kind: 'angle', target: { kind: 'planes', first: 'base', second: 'front' } }, '0'],
    ['dihedral-angle', ANGLE_RULES, { kind: 'angle', target: { kind: 'dihedral', edge: ['A', 'B'], first: 'C', second: 'B1' } }, '0'],
    ['perpendicular', PERPENDICULAR_RULES, { kind: 'orthogonal-directions', first: ['A', 'A1'], second: ['A', 'B'] }, null],
  ] as const)('constructs and independently replays %s without specialized planners', (_kind, registry: RuleRegistry, target, square) => {
    const root: ClaimPattern = target;
    const found = solveOrdinaryFixture({
      snapshot: base,
      root,
      rules: registry,
      authority: FIGURE_AUTHORITY,
      context: PILOT_PROOF_CONTEXT,
      limits,
      goal: (claim) => factShape(claim) === factShape(root),
    });
    expect(found.status, found.status === 'not-found' ? found.reason : undefined).toBe('proved');
    if (found.status !== 'proved') throw Error(found.status);
    expect(holds(found.snapshot, found.value)).toBe(true);
    if (square !== null) {
      expect(found.value).toMatchObject({ kind: 'angle', value: { cosSquared: parseExact(square), cosSign: square === '0' ? 0 : 1 } });
    }
    expect(new Set(found.proof.applications.flatMap(({ introduces }) => introduces)).size).toBeLessThanOrEqual(3);
    expect(
      replay(found.snapshot, found.candidate, found.store, registry, limits, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(true);
  });
});
