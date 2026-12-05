import { afterEach, describe, expect, it } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY, type LibraryTask } from '../../tasks/library';
import { inSampledBook, libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { DEEP } from '../../test/deep.testSupport';
import type { CompetitionPool } from '../claim/competition';
import { observeRankedPools } from '../observation';
import { TEACHING_DOMAINS, TEACHING_ENROLLMENT, withTeachingActivation, type TeachingDomain } from '../claim/teachingEnrollment';
import { checkedTeachingQuality, teachingRuleCoverage } from '../claim/teachingQuality';
import { solve } from '../solvers';
import { sectionTeachingDomain } from '../sections/ordinary';
import { prepareSectionSource } from '../sections/prepare';
import type { SolutionMethod, TaskKind } from '../types';

afterEach(() => setAppLocale('ru'));

/**
 * The declared candidate domain of every family adapter, as the library poses it: the task kinds whose
 * competitions run through the shared objective hook. A domain is "measured" when every searched rival of every
 * library task of those kinds has complete teaching features; only a measured domain may be enrolled.
 */
const DOMAIN_KINDS: Readonly<Record<TeachingDomain, readonly TaskKind[]>> = {
  section: ['section'],
  'section-right-corner-area': ['section'],
  'section-kind': ['section-kind'],
  'angle-lines': ['angle-lines'],
  'angle-line-plane': ['angle-line-plane'],
  'angle-planes': ['angle-planes'],
  'dihedral-edge': ['dihedral-edge'],
  'distance-point-line': ['distance-point-line'],
  'distance-point-plane': ['distance-point-plane'],
  'distance-skew-lines': ['distance-skew-lines'],
  position: [
    'lines-position',
    'prove-lines-parallel',
    'prove-lines-skew',
    'prove-line-plane-parallel',
    'prove-planes-parallel',
    'prove-segments-concurrent',
  ],
  perpendicular: ['prove-lines-perpendicular', 'prove-line-plane-perpendicular', 'prove-planes-perpendicular'],
  'segment-length': ['segment-length'],
  'segment-ratio': ['segment-ratio'],
  'triangle-area': ['triangle-area'],
  'tetrahedron-volume': ['tetrahedron-volume'],
  'solid-volume': ['solid-volume'],
  'solid-surface-area': ['solid-surface-area'],
  'selected-volume': ['volume-ratio'],
  'inverse-volume': [],
  'trace-measure': ['segment-plane-ratio', 'segment-plane-length'],
};
/** Domains with a recorded measurement exception; the cause is a rule whose arithmetic the ledger cannot yet describe. */
const MEASUREMENT_GAPS: Readonly<Partial<Record<TeachingDomain, readonly string[]>>> = {
  'segment-ratio': ['supplement1-tetrahedron-pq-parallel-ck', 'supplement1-tetrahedron-pq-parallel-cm'],
};
function belongsToDomain(task: LibraryTask, domain: TeachingDomain): boolean {
  if (!DOMAIN_KINDS[domain].includes(task.kind) || /cylinder|cone|sphere/.test(task.id)) return false;
  if (domain !== 'section' && domain !== 'section-right-corner-area') return true;
  const source = prepareSectionSource(libraryInput(task).input, 'section');
  return source.status === 'ready' ? sectionTeachingDomain(source) === domain : domain === 'section';
}

const METHODS: readonly SolutionMethod[] = ['synthetic', 'volume', 'traces'];

interface Measured {
  readonly task: string;
  readonly candidates: number;
  readonly unmeasured: readonly string[];
}
function measure(task: LibraryTask, method: SolutionMethod): Measured | null {
  setAppLocale('en');
  const base = libraryInput(task).input;
  const pools: CompetitionPool[] = [];
  withTeachingActivation(
    () => 'control',
    () =>
      observeRankedPools(
        (pool) => void pools.push(pool),
        () => solve(task.kind, { ...base, slots: { ...base.slots }, method }),
      ),
  );
  if (!pools.length) return null;
  const unmeasured: string[] = [];
  let candidates = 0;
  for (const pool of pools)
    for (const candidate of pool.candidates) {
      candidates++;
      const quality = checkedTeachingQuality(candidate.plan.snapshot, candidate.proof, pool.registry);
      if (quality.status !== 'measured') unmeasured.push(...quality.unknown);
    }
  return { task: task.id, candidates, unmeasured: [...new Set(unmeasured)].sort() };
}

describe('teaching enrollment is gated by complete measurement of the declared candidate domain', () => {
  // The default tier reads the sampled tasks of a domain (`inSampledBook`), or its first task when none is sampled.
  const sampled = (tasks: readonly LibraryTask[]) => {
    if (DEEP) return tasks;
    const chosen = tasks.filter(inSampledBook);
    return chosen.length ? chosen : tasks.slice(0, 1);
  };
  for (const domain of TEACHING_DOMAINS) {
    const tasks = LIBRARY.filter((task) => belongsToDomain(task, domain));
    if (!tasks.length) continue;
    const gaps = MEASUREMENT_GAPS[domain];
    it(`${domain}: every searched rival of ${DEEP ? 'every' : 'the sampled'} library tasks has complete teaching features${gaps ? ' except the recorded gap' : ''}`, async () => {
      let searched = 0;
      for (const task of sampled(tasks))
        for (const method of METHODS.filter((m) => (task.methods ?? []).includes(m))) {
          await yieldSweep();
          const found = measure(task, method);
          if (!found) continue;
          searched++;
          if (gaps?.includes(task.id)) continue;
          expect(found.unmeasured, `${task.id}/${method}`).toEqual([]);
        }
      // A domain kept on the control objective because it publishes no ranked competition may search nothing.
      if (TEACHING_ENROLLMENT[domain].activation === 'teaching') expect(searched, 'the domain is not vacuous').toBeGreaterThan(0);
    }, 300_000);
  }
  it('enrolls only domains without a recorded measurement gap, and gives each enrolled domain the teaching objective', () => {
    for (const domain of TEACHING_DOMAINS) {
      if (TEACHING_ENROLLMENT[domain].activation !== 'teaching') continue;
      expect(MEASUREMENT_GAPS[domain], `${domain} is enrolled with a measurement gap`).toBeUndefined();
      // The first task of the domain that the geometric method solves: a refused entry has no selection to read.
      const tasks = LIBRARY.filter((entry) => belongsToDomain(entry, domain) && (entry.methods ?? []).includes('synthetic'));
      if (!tasks.length) continue;
      setAppLocale('en');
      let selection: NonNullable<ReturnType<typeof solve>['search']> | undefined;
      for (const task of tasks) {
        const base = libraryInput(task).input;
        const outcome = solve(task.kind, { ...base, slots: { ...base.slots }, method: 'synthetic' });
        if (outcome.ok) {
          selection = outcome.search;
          break;
        }
      }
      expect(selection, `${domain} has a solved library task`).toBeDefined();
      const chosen = selection?.status === 'searched' ? selection.selection : undefined;
      expect(chosen?.mode, domain).toBe('teaching');
      expect(chosen?.measurement?.ranking).toBe('objective');
    }
  }, 300_000);
  it('has no rule that a library competition uses and the ledger classifies as unmapped', () => {
    const task = LIBRARY.find((entry) => entry.id === 'cube-planes-angle')!;
    setAppLocale('en');
    const base = libraryInput(task).input;
    const pools: CompetitionPool[] = [];
    observeRankedPools(
      (pool) => void pools.push(pool),
      () => solve(task.kind, { ...base, slots: { ...base.slots }, method: 'synthetic' }),
    );
    expect(pools.length, 'the competition was observed').toBeGreaterThan(0);
    const unmapped = new Set<string>();
    for (const pool of pools)
      for (const candidate of pool.candidates)
        for (const app of candidate.proof.applications) {
          const spec = pool.registry.find((rule) => rule.id === app.rule)!;
          if (teachingRuleCoverage(spec) === 'unmapped') unmapped.add(app.rule);
        }
    expect([...unmapped]).toEqual([]);
  }, 120_000);
});
