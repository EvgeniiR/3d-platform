import { describe, expect, it } from 'vitest';
import { solve } from '../solve/solvers';
import { isClaimKind } from '../solve/claims';
import { answerKey, type SolutionMethod } from '../solve/types';
import { LIBRARY } from './library';
import { armsAlike, libraryInput, retiredLibraryMethod } from './libraryCorpus.testSupport';

/**
 * Every supplement entry that advertises a school method has one row, naming the method it was written for. Supported pairs retain exact
 * cross-method answer checks; explicitly retired pairs must refuse while coordinates stay available.
 * Selected construction titles identify the mathematical object the trace starts from.
 */
interface Row {
  method: SolutionMethod;
  /** The title the solution opens with. */
  firstTitle?: string;
}

const ROWS: Record<string, Row> = {
  'supplement1-pyramid-abk': { method: 'traces' },
  'supplement1-box-a1d1k': { method: 'traces' },
  'supplement1-prism-kb1c1': { method: 'traces' },
  'supplement1-cube-klm': { method: 'traces' },
  'supplement1-cube-hexagon': { method: 'traces' },
  'supplement1-prism-klm': { method: 'traces' },
  'supplement1-cube-abc1d1': { method: 'traces' },
  'supplement1-box-adc1b1': { method: 'traces' },
  'supplement1-hexprism-a1b1d': { method: 'traces' },
  'supplement1-parallelogram-pyramid-abk': { method: 'traces' },
  'supplement1-pentagonal-pyramid-sac': { method: 'traces' },
  'supplement1-parallelepiped-a1d1-midpoint': { method: 'traces' },
  'supplement1-prism-kb1c1-oblique-base': { method: 'traces' },
  'supplement1-tetrahedron-mnk': { method: 'traces' },
  'supplement1-tetrahedron-mn': { method: 'synthetic' },
  'supplement1-pyramid-sa-bc': { method: 'synthetic' },
  'supplement1-cube-km': { method: 'synthetic' },
  'supplement1-tetrahedron-midline': { method: 'synthetic' },
  'supplement1-tetrahedron-centroids': { method: 'synthetic' },
  'supplement1-cube-diagonals-ratio': { method: 'synthetic' },
  'supplement1-cube-ab-cc1': { method: 'synthetic' },
  'supplement1-cube-diagonals-meet': { method: 'synthetic' },
  'supplement1-pyramid-mn-cd': { method: 'synthetic' },
  'supplement1-tetrahedron-an-dm': { method: 'synthetic' },
  'supplement1-cube-a1b-d1c': { method: 'synthetic' },
  'supplement1-prism-ab1-a1b': { method: 'synthetic' },
  'supplement1-tetrahedron-heights-meet': { method: 'synthetic' },
  'supplement1-pyramid-kl-parallel-sc': { method: 'traces' },
  'supplement1-pyramid-mn-parallel-sa': { method: 'traces' },
  'supplement1-cube-parallel-bc1': { method: 'traces' },
  'supplement1-cube-nm-parallel-ab1': { method: 'traces' },
  'supplement1-pyramid-mc-parallel-bd': { method: 'traces' },
  'supplement1-pyramid-parallel-ak-bk': { method: 'traces' },
  'supplement1-prism-parallel-a1n-mb': { method: 'traces' },
  'supplement1-pyramid-parallel-sab': { method: 'traces' },
  'supplement1-prism-parallel-bcc1': { method: 'traces' },
  'supplement1-cube-parallel-aa1c1c': { method: 'traces' },
  'supplement1-cube-parallel-d1cek': { method: 'traces' },
  'supplement1-cube-parallel-a1bc1': { method: 'traces' },
  'supplement1-tetrahedron-parallel-ac-bk': { method: 'traces' },
  'supplement1-cube-kind-a1bc1': { method: 'traces' },
  'supplement1-cube-kind-abc1': { method: 'traces' },
  'supplement1-cube-kind-klm': { method: 'traces' },
  'supplement1-cube-kind-bdm': { method: 'traces' },
  'supplement1-cube-kind-klc1': { method: 'traces' },
  'supplement1-pyramid-kind-abk': { method: 'traces' },
  'supplement1-box-kind-a1d1k': { method: 'traces' },
  'supplement1-pyramid-kind-kl-parallel-sc': { method: 'traces' },
  'supplement1-pyramid-kind-parallel-sab': { method: 'traces' },
  'supplement1-prism-kind-parallel-bcc1': { method: 'traces' },
  'supplement1-cube-kind-parallel-d1cek': { method: 'traces' },
  'supplement1-pyramid-construct-parallel-sc': { method: 'traces' },
  'supplement1-pyramid-construct-parallel-sd': { method: 'traces', firstTitle: 'Диагональное сечение SBD' },
  'supplement1-cube-construct-parallel-bc1': { method: 'traces' },
  'supplement1-cube-construct-projection-face-point': { method: 'traces' },
  'supplement1-cube-construct-projection-vertex': { method: 'traces' },
  'supplement1-cube-construct-projection-outside': { method: 'traces' },
  'supplement1-tetrahedron-construct-parallel-sections': { method: 'traces' },
  'supplement1-cube-construct-parallel-sections': { method: 'traces' },
  'supplement1-prism-construct-section-pentagon': { method: 'traces' },
  'supplement1-pyramid-construct-section-pentagon': { method: 'traces' },
  'supplement1-box-construct-section-hexagon': { method: 'traces' },
  'supplement1-cube-construct-projection-centre': { method: 'traces', firstTitle: 'Диагональное сечение ABC₁D₁' },
  'supplement1-cube-kl-parallel-bd1': { method: 'traces', firstTitle: 'След на диагональном сечении BDD₁B₁ параллелен BD₁' },
  'supplement1-cube-kind-kl-parallel-bd1': { method: 'traces', firstTitle: 'След на диагональном сечении BDD₁B₁ параллелен BD₁' },
  'supplement1-cube-mc1-parallel-bd1': { method: 'traces' },
  'supplement1-cube-plane-c1m-bd1': { method: 'synthetic' },
  'supplement1-cube-proof-planes-ab1d1-c1bd': { method: 'synthetic' },
  'supplement1-box-plane-cm-b1d': { method: 'traces' },
  'supplement1-pyramid-plane-bn-ac': { method: 'synthetic' },
  'supplement1-tetrahedron-plane-l-ac-bk': { method: 'synthetic' },
  'supplement1-box-plane-a1dc1': { method: 'synthetic' },
  'supplement1-box-plane-ab1c': { method: 'synthetic' },
  'supplement1-box-plane-nbm': { method: 'synthetic' },
  'supplement1-prism-plane-a1-parallel-bcm': { method: 'synthetic' },
  'supplement1-tetrahedron-plane-dm-parallel-an': { method: 'traces' },
  'supplement1-prism-plane-nk-parallel-bm': { method: 'synthetic' },
  'supplement1-cube-plane-d1-parallel-cek': { method: 'synthetic' },
  'supplement1-prism-plane-bm-parallel-nk': { method: 'synthetic' },
  'supplement1-tetrahedron-pq-parallel-cm': { method: 'synthetic' },
  'supplement1-tetrahedron-pq-parallel-ck': { method: 'synthetic' },
  'supplement1-cube-polyhedron-kind-face-centres': { method: 'synthetic' },
  'supplement1-cube-polyhedron-volume-face-centres': { method: 'synthetic' },
  'supplement1-box-polyhedron-kind-face-centres': { method: 'synthetic' },
  'supplement1-box-polyhedron-volume-face-centres': { method: 'synthetic' },
  'supplement1-tetrahedron-polyhedron-kind-edge-midpoints': { method: 'synthetic' },
  'supplement1-cube-polyhedron-kind-diagonal-tetrahedron': { method: 'synthetic' },
  'supplement1-box-polyhedron-kind-pyramid-c1': { method: 'synthetic' },
  'supplement1-box-polyhedron-volume-pyramid-c1': { method: 'synthetic' },
  'supplement1-box-polyhedron-kind-triangular-prism': { method: 'synthetic' },
  'supplement1-prism-polyhedron-volume-midpoints': { method: 'synthetic' },
  'supplement1-tetrahedron-face-centres-volume': { method: 'synthetic' },
  'supplement1-tetrahedron-proof-bimedians': { method: 'synthetic' },
  'supplement1-tetrahedron-proof-cevian-bimedians': { method: 'synthetic' },
  'supplement1-box-proof-aa1-dd1c1': { method: 'synthetic' },
  'supplement1-prism-proof-a1l-abc': { method: 'synthetic' },
  'supplement1-tetrahedron-proof-mn-acd': { method: 'synthetic' },
  'supplement1-cube-proof-planes-add1-bcc1': { method: 'synthetic' },
  'supplement1-tetrahedron-proof-skew-an-dm': { method: 'synthetic' },
  'supplement1-pyramid-proof-mn-cd': { method: 'synthetic' },
  'supplement1-prism-proof-planes-side-centres': { method: 'synthetic' },
};

describe('supplement school-method support and exact answers', () => {
  it('has a row for every supplement task that advertises a school method, and only those', () => {
    const advertised = LIBRARY.filter(
      (task) => task.collection === 'supplement-1' && (task.methods ?? []).some((method) => method !== 'coordinate'),
    )
      .map((task) => task.id)
      .sort();
    expect(Object.keys(ROWS).sort()).toEqual(advertised);
  });

  for (const [id, row] of Object.entries(ROWS)) {
    it(`${id}: ${row.method}${row.firstTitle ? `, opens with «${row.firstTitle}»` : ''}`, () => {
      const task = LIBRARY.find((candidate) => candidate.id === id);
      expect(task, id).toBeDefined();
      if (!task) return;
      expect(task.methods).toContain(row.method);
      const { input } = libraryInput(task);
      const school = solve(task.kind, { ...input, method: row.method });
      const exact = solve(task.kind, { ...input, method: 'coordinate' });
      expect(exact.ok, exact.ok ? '' : exact.error).toBe(true);
      if (retiredLibraryMethod(task, row.method)) {
        expect(school.ok, `${id}: explicitly retired method must refuse`).toBe(false);
        if (!school.ok) expect(school.error.trim().length).toBeGreaterThan(0);
        return;
      }
      expect(school.ok, school.ok ? '' : school.error).toBe(true);
      if (!school.ok || !exact.ok) return;
      // A proof's formula is the certificate of the argument that printed it, so the two methods agree
      // on the claim in words and differ in the certificate; so do the two arguments about skew lines (a criterion against a mixed product).
      if (
        isClaimKind(task.kind) ||
        task.kind === 'polyhedron-kind' ||
        (task.kind === 'lines-position' && /скрещиваются/.test(school.solution.answerText ?? ''))
      )
        expect(school.solution.answerText).toBe(exact.solution.answerText);
      else if (task.kind === 'solid-volume')
        expect(school.solution.answerTex.split('=').at(-1)!.trim()).toBe(exact.solution.answerTex.split('=').at(-1)!.trim());
      else expect(armsAlike(answerKey(school.solution))).toBe(armsAlike(answerKey(exact.solution)));
      if (row.firstTitle) expect(school.solution.steps[0].title).toBe(row.firstTitle);
    });
  }
});
