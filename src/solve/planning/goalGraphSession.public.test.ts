import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../../math/dimension';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { canonicalFaces } from '../solveInputFaces';
import { createSectionAreaGoalGraphProgram } from '../sections/areaGoalGraph';
import { prepareSectionAreaGoalGraph } from '../sections/areaGoalGraphSolve';
import { SECTION_RULES } from '../sections/registry';
import { createGoalGraphSession } from './goalGraphSession';
import { drainGoalGraphSession, normalizedGoalGraphKey, PRE_CURSOR_GRAMMAR_GOLDENS } from './goalGraphSession.testSupport';

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
function diagonalInput() {
  const task = LIBRARY.find((item) => item.id === 'school-box-diagonal-section')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  return canonicalFaces({
    ...assembleSolveInput({
      scene: loaded.loaded.scene,
      taskKind: task.kind,
      slots: loaded.loaded.slots,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method: 'synthetic',
  });
}
const triangleInput = () => ({
  ...assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '12' }),
    taskKind: 'section',
    slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
  }),
  method: 'synthetic' as const,
  scale: SYMBOL_SCALE,
});

for (const [name, input, expected] of [
  ['original diagonal box', diagonalInput, PRE_CURSOR_GRAMMAR_GOLDENS.diagonal],
  ['maintained public triangle', triangleInput, PRE_CURSOR_GRAMMAR_GOLDENS.triangle],
] as const) {
  it(`matches the independently pinned pre-cursor full grammar for the ${name}`, () => {
    const prepared = prepareSectionAreaGoalGraph(input(), {
      expansionDepth: expected.radius,
      graphLimits: PRE_CURSOR_GRAMMAR_GOLDENS.diagnostic,
    });
    if (prepared.status !== 'ready') throw Error(prepared.status);
    // The eager wrapper is a useful extra check; the fixed external pre-refactor
    // fingerprint independently detects productions accidentally omitted from both.
    expect(sha256(normalizedGoalGraphKey(prepared.compiled.graph))).toBe(expected.sha256);
    const request = createSectionAreaGoalGraphProgram({
      snapshot: prepared.compiled.snapshot,
      context: prepared.task.context,
      publisher: prepared.compiled.graph.publisher,
      registry: SECTION_RULES,
      cycle: prepared.construction.cycle,
      construction: prepared.construction.demands,
      expansionDepth: expected.radius,
      limits: PRE_CURSOR_GRAMMAR_GOLDENS.structuralOracle,
    });
    const { compiled, events, diagnostics } = drainGoalGraphSession(createGoalGraphSession(request));
    expect(compiled.graph.enumeration).toBe('complete');
    expect(compiled.graph.caps).toEqual([]);
    expect(compiled.graph.nodes).toHaveLength(expected.nodes);
    expect(compiled.graph.alternatives).toHaveLength(expected.alternatives);
    expect(sha256(normalizedGoalGraphKey(compiled.graph))).toBe(expected.sha256);
    expect(events.filter((event) => event.kind === 'seed')).toHaveLength(compiled.graph.seeds.length);
    const rows = events.flatMap((event) => (event.kind === 'row' ? [event.alternative.id] : []));
    expect(new Set(rows).size).toBe(compiled.graph.alternatives.length);
    expect(rows).toHaveLength(compiled.graph.alternatives.length);
    expect(diagnostics.declarationComplete).toBe(true);
    expect(diagnostics.selectorCoverage).toBe('unaudited');
    expect(diagnostics.examined).toBeLessThanOrEqual(PRE_CURSOR_GRAMMAR_GOLDENS.structuralOracle.work);
  });
}
