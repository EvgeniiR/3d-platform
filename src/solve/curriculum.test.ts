import { expect, it, vi } from 'vitest';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import * as traceMeasurement from './traceSchoolMeasurement';
import * as competition from './claim/competition';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve } from './solvers';
import type { Chapter } from './claim/types';

const chapters: readonly Chapter[] = ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra'];
const input = () => ({
  ...assembleSolveInput({ scene: templateScene('box', { a: '2', b: '3', c: '4' }), slots: { point: ['A'], plane: ['B', 'D', 'C1'] } }),
  curriculum: { provenance: 'explicit' as const, chapters },
});

it('keeps the geometric plan and its quota when explicit material excludes volume arguments', () => {
  const competed = vi.spyOn(competition, 'compete');
  const result = solve('distance-point-plane', { ...input(), method: 'synthetic' });
  const call = competed.mock.results[0];
  const privateAccounting = call?.type === 'return' ? call.value.candidates : undefined;
  competed.mockRestore();
  expect(result.ok).toBe(true);
  if (!result.ok) throw Error(result.error);
  expect(result.search?.status).toBe('searched');
  if (result.search?.status !== 'searched') throw Error('Missing checked search');
  expect(result.search.attempts).toHaveLength(1);
  expect(result.search.candidates).toEqual(privateAccounting);
  expect(result.search.candidates?.curriculumExcludedPlanIds?.length).toBeGreaterThan(0);
  expect(result.search.attempts[0].allocatedLimits.combinations).toBe(8192);
  expect(result.diagnostics?.kind).toBe('semantic-proof');
  if (result.diagnostics?.kind === 'semantic-proof') expect(result.diagnostics.proof.context.curriculum).toEqual(input().curriculum);
});

it('refuses an explicitly excluded volume proof without an internal error', () => {
  const result = solve('distance-point-plane', { ...input(), method: 'volume' });
  expect(result.ok).toBe(false);
  expect(result).not.toHaveProperty('reason', 'internal-error');
  if (!result.ok) expect(result.error).not.toContain('Платформа не смогла');
});

it('refuses an unverified coordinate path under explicit school restrictions', () => {
  const coordinate = solve('distance-point-plane', { ...input(), method: 'coordinate' });
  expect(coordinate.ok).toBe(false);
  expect(coordinate.search?.reason).toBe('explicit-curriculum-unverified');
});

it('rejects a successful legacy trace continuation under explicit material while preserving unrestricted parity', () => {
  const fixture = libraryInput(findLibraryTask('cube-section-hexagon')!).input;
  const coordinate = solve('section', { ...fixture, method: 'coordinate' });
  if (!coordinate.ok) throw Error(coordinate.error);
  const legacy = vi.spyOn(traceMeasurement, 'schoolTraceMeasurement').mockReturnValue({
    ok: true,
    solution: coordinate.solution,
    diagnostics: coordinate.diagnostics,
    search: { status: 'unavailable', family: 'traces', outcome: 'coordinate-continuation', reason: 'presentation' },
  });
  try {
    const unrestricted = solve('section', { ...fixture, method: 'traces' });
    expect(unrestricted.ok).toBe(true);
    if (unrestricted.ok) expect(unrestricted.solution.answerTex).toBe(coordinate.solution.answerTex);
    const restricted = solve('section', { ...fixture, method: 'traces', curriculum: input().curriculum });
    expect(restricted.ok).toBe(false);
    expect(restricted.search?.reason).toBe('explicit-curriculum-unverified');
    expect(legacy).toHaveBeenCalled();
  } finally {
    legacy.mockRestore();
  }
});
