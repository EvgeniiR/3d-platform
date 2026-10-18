import { describe, expect, it } from 'vitest';
import { libraryMatchesMethod } from './catalogMetadata';
import { LIBRARY, loadLibraryTask } from './library';
import { librarySolve, retiredLibraryMethod } from './libraryCorpus.testSupport';

// Keep the audited negative corpus independent of what the catalogue advertises.
const ADMISSION_REFUSALS = [
  'supplement1-cube-a1b-d1c',
  'supplement1-tetrahedron-plane-dm-parallel-an',
  'supplement1-box-plane-cm-b1d',
  'supplement1-tetrahedron-proof-face-centre-cevians',
  'supplement1-cube-proof-planes-ab1d1-c1bd',
  'supplement1-box-polyhedron-volume-face-centres',
  'supplement1-tetrahedron-polyhedron-surface-edge-midpoints',
  'supplement1-prism-polyhedron-kind-midpoints',
  'supplement1-parallelepiped-tetrahedron-volume',
  'supplement1-prism-face-centres-triangle',
] as const;

const task = (id: string) => {
  const found = LIBRARY.find((entry) => entry.id === id);
  if (!found) throw Error(`Missing audited source ${id}`);
  return found;
};

describe('audited task-book method advertisements', () => {
  it.each(ADMISSION_REFUSALS)('%s keeps its preflight refusal outside the advertised school methods', (id) => {
    const source = task(id);
    expect(source.methods).not.toContain('synthetic');
    expect(libraryMatchesMethod(source, 'synthetic')).toBe(false);
    expect(retiredLibraryMethod(source, 'synthetic')).toBeTruthy();
    const result = librarySolve(source, 'synthetic');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.trim()).not.toBe('');
    expect(result.search).toMatchObject({ status: 'not-searched', outcome: 'outside-framework' });
    expect(source.methods).toContain(source.method);
  });

  it('distinguishes an unfinished presentation from a preflight admission refusal', () => {
    const source = task('school-prism3-skew-diagonals-angle');
    expect(source.methods).toEqual(['coordinate']);
    expect(source.method).toBe('coordinate');
    expect(libraryMatchesMethod(source, 'synthetic')).toBe(false);
    const result = librarySolve(source, 'synthetic');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.search).toMatchObject({ status: 'searched', outcome: 'render-error', reason: 'presentation' });
    expect(librarySolve(source, source.method!).ok).toBe(true);
  });

  it.each([
    ['cube-section-hexagon', 'traces'],
    ['supplement1-tetrahedron-pq-parallel-cm', 'synthetic'],
    ['supplement1-cube-polyhedron-kind-face-centres', 'synthetic'],
  ] as const)('%s advertises its replayed school proof and opens with %s', (id, opening) => {
    const source = task(id);
    expect(libraryMatchesMethod(source, 'synthetic')).toBe(true);
    expect(source.methods).toContain('synthetic');
    expect(source.method).toBe(opening);
    expect(retiredLibraryMethod(source, 'synthetic')).toBeUndefined();
    const loaded = loadLibraryTask(source);
    expect(loaded.ok && loaded.loaded.method).toBe(opening);
    const result = librarySolve(source, 'synthetic');
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (result.ok) {
      expect(result.solution.method).toBe('synthetic');
      expect(result.diagnostics?.kind).toBe('semantic-proof');
      expect(result.search).toMatchObject({ outcome: 'proved' });
    }
  });
});
