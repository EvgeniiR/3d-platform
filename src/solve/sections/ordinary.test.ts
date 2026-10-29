/** Production sections use authenticated boundary certificates and declared open theorem roles without metric planners. */
import { describe, expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareOrdinarySection } from './ordinary';
import { solvePreparedSection, solveSection } from './solve';
import { sectionTraceProofCertificate } from './traceCertificate';
import { sectionInput } from './prepare.testSupport';
import { stableKey } from '../claim/identity';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { solve } from '../solvers';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { SECTION_RULES } from './registry';

function source(id: string, kind: 'section' | 'section-kind' = 'section') {
  const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
  if (!loaded.ok) throw Error(loaded.error);
  return {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: kind, slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
}
function detail(result: ReturnType<typeof solvePreparedSection>) {
  if (result.status === 'proved') return '';
  if (!('ordinary' in result)) return stableKey(result);
  const ordinary = result.ordinary as {
    agenda: { state: string; work: number; goals: number; rows: number; caps: readonly string[]; unresolved: readonly unknown[] };
    replayRejected: readonly string[];
  };
  return stableKey({
    status: result.status,
    agenda: { ...ordinary.agenda, unresolved: ordinary.agenda.unresolved.slice(0, 6) },
    replayRejected: ordinary.replayRejected,
  });
}
describe('source-owned retained section search', () => {
  it('publishes the source-only triangle through the actual public solver', () => {
    const result = solve('section', {
      ...libraryInput(LIBRARY.find((task) => task.id === 'cube-section-triangle')!).input,
      method: 'synthetic',
    });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) throw Error(result.error);
    expect(result.diagnostics?.kind).toBe('semantic-proof');
  }, 120000);
  it('keeps the general theorem language available with metric planners disabled and requires its original root checker', () => {
    const input = source('cube-section-triangle');
    const planners = () => {
      throw Error('Metric plans are disabled');
    };
    expect(solveSection(input, 'section', { planners }).status).toBe('proved');
    const rejected = solveSection(input, 'section', { planners, rules: SECTION_RULES.filter((rule) => rule.id !== 'section.area-goal') });
    expect(rejected.status).not.toBe('proved');
  }, 120000);
  it.each([
    'cube-section-triangle',
    'school-box-diagonal-section',
    'school-tetrahedron-midpoint-square-section',
    'supplement1-tetrahedron-mnk',
  ])(
    'proves %s without prepared metric plans',
    (id) => {
      const prepared = prepareOrdinarySection(source(id), 'section');
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.status);
      expect(prepared.plans).toEqual([]);
      const result = solvePreparedSection(prepared);
      expect(result.status, detail(result)).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      const expected = (
        {
          'cube-section-triangle': '192',
          'school-box-diagonal-section': '3600',
          'school-tetrahedron-midpoint-square-section': '81',
        } as Record<string, string>
      )[id];
      if (expected && result.kind === 'section') expect(radEq(result.squaredArea, parseExact(expected))).toBe(true);
      expect(sectionTraceProofCertificate(result.snapshot, result.proof)).not.toBeNull();
    },
    120000,
  );
  it.each(['cube', 'pyramid'] as const)(
    'proves the %s parallel source without a metric recipe',
    (family) => {
      const prepared = prepareOrdinarySection({ ...sectionInput(family), method: 'synthetic' }, 'section');
      if (prepared.status !== 'ready') throw Error(prepared.status);
      const result = solvePreparedSection(prepared);
      expect(result.status, detail(result)).toBe('proved');
    },
    120000,
  );
  it.each(['supplement1-cube-kind-a1bc1', 'school-tetrahedron-midpoint-square-section'])(
    'classifies %s through its checked boundary and declared shape evidence',
    (id) => {
      const prepared = prepareOrdinarySection(source(id, 'section-kind'), 'section-kind');
      if (prepared.status !== 'ready') throw Error(prepared.status);
      const result = solvePreparedSection(prepared);
      expect(result.status, detail(result)).toBe('proved');
    },
    120000,
  );
});
