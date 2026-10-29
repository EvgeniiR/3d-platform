import { describe, expect, it } from 'vitest';
import { libraryMatchesMethod } from './catalogMetadata';
import { LIBRARY, loadLibraryTask } from './library';
import { librarySolve, retiredLibraryMethod } from './libraryCorpus.testSupport';

// Keep the audited negative corpus independent of what the catalogue advertises.
const ADMISSION_REFUSALS = [
  'supplement1-tetrahedron-proof-face-centre-cevians',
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

  it.each([
    'supplement1-box-plane-a1dc1',
    'supplement1-box-plane-nbm',
    'supplement1-tetrahedron-plane-dm-parallel-an',
    'supplement1-box-plane-cm-b1d',
    'supplement1-cube-proof-planes-ab1d1-c1bd',
    'supplement1-box-polyhedron-volume-face-centres',
  ])('%s retains its newly supported checked school proof', (id) => {
    const source = task(id);
    expect(retiredLibraryMethod(source, 'synthetic')).toBeUndefined();
    const result = librarySolve(source, 'synthetic');
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (result.ok) expect(result.search).toMatchObject({ outcome: 'proved' });
  });

  it('opens the completed translated-line school proof with synthetic and retains the coordinate alternative', () => {
    const source = task('school-prism3-skew-diagonals-angle');
    expect(source.methods).toEqual(['synthetic', 'coordinate']);
    expect(source.method).toBe('synthetic');
    expect(libraryMatchesMethod(source, 'synthetic')).toBe(true);
    const result = librarySolve(source, 'synthetic');
    const coordinate = librarySolve(source, 'coordinate');
    expect(result.ok).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (!result.ok || !coordinate.ok) throw Error('Both independently computed methods must answer');
    expect(result.diagnostics?.kind).toBe('semantic-proof');
    expect(result.search).toMatchObject({ status: 'searched', outcome: 'proved' });
    expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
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
