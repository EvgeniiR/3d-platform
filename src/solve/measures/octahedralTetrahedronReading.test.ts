import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { octahedralTetrahedronStages, octahedralTetrahedronVolume } from '../claim/octahedralTetrahedron';
import { auditPublishedSolution, retainedEvidence } from '../claim/presentationFinalize';
import { solve } from '../solvers';
import { MEASURE_RULES } from './registry';
import { solveMeasure } from './solve';

afterEach(() => setAppLocale('ru'));

it.each([
  {
    a: '4',
    tetra: ['S', 'A', 'B', 'C'],
    exact: '\\dfrac{16\\sqrt{2}}{3}',
    area: '8',
    locale: 'ru',
    polePair: false,
    distinctTriples: false,
  },
  {
    a: '3',
    tetra: ['B', 'S1', 'A', 'S'],
    exact: '\\dfrac{9\\sqrt{2}}{4}',
    area: '\\dfrac{9}{2}',
    locale: 'en',
    polePair: true,
    distinctTriples: false,
  },
  {
    a: '5',
    tetra: ['S1', 'B', 'C', 'D'],
    exact: '\\dfrac{125\\sqrt{2}}{12}',
    area: '\\dfrac{25}{2}',
    locale: 'ru',
    polePair: true,
    distinctTriples: true,
  },
] as const)(
  'uses an authenticated central square to measure an octahedral tetrahedron at a=$a',
  ({ a, tetra, exact, area, locale, polePair, distinctTriples }) => {
    setAppLocale(locale);
    const kind = 'tetrahedron-volume';
    const scene = templateScene('octahedron', { a });
    const input = { ...assembleSolveInput({ scene, taskKind: kind, slots: { tetra: [...tetra] } }), method: 'synthetic' as const };
    const { solution, diagnostics } = (() => {
      if (polePair) {
        // Exercise the independently printable bisector argument as an alternative to the common axes.
        const found = solveMeasure(kind, input, { rules: MEASURE_RULES.filter(({ id }) => id !== 'octahedron.central-axes') });
        if (found.status !== 'proved') throw Error(`Missing bisector argument: ${found.status}`);
        return { solution: found.solution, diagnostics: retainedEvidence(found.proof, found.rendered, found.snapshot, found.derivation) };
      }
      const result = solve(kind, input);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked volume proof');
      return { solution: result.solution, diagnostics: result.diagnostics };
    })();
    const { proof, blocks } = diagnostics;
    const frame = octahedralTetrahedronVolume(proof);
    if (!frame) {
      const owners = new Map(proof.applications.map((app) => [app.id, app]));
      const outline = proof.applications.map(({ binding, premises }) => ({
        binding,
        sources: premises.map((ref) => [owners.get(ref.app)?.rule, owners.get(ref.app)?.outputs[ref.output].kind]),
      }));
      throw Error(
        `Missing checked square and altitude inputs. ${JSON.stringify(outline, (_key, value) => (typeof value === 'bigint' ? String(value) : value))}`,
      );
    }
    expect(octahedralTetrahedronStages(proof)).toHaveLength(2);
    if (polePair) {
      expect(frame.square).toEqual(expect.arrayContaining(['S', 'S1']));
      expect(frame.bisectorWitnesses).toHaveLength(3);
    }
    if (distinctTriples) expect(frame.base.some((point) => !frame.bisectorWitnesses?.includes(point))).toBe(true);
    const { steps, answerTex } = solution;
    expect(steps).toHaveLength(2);
    expect(steps[0].lines.join(' ')).toContain('=' + area);
    expect(steps[0].note).toMatch(locale === 'ru' ? /половина квадрата/ : /half of square/);
    expect(steps[1].lines.join(' ')).toContain('\\perp');
    if (polePair) {
      expect(steps[1].note).toContain(locale === 'ru' ? 'серединную плоскость отрезка' : 'perpendicular bisector plane');
      expect(steps[1].note).toContain(locale === 'ru' ? 'лежит в том же квадрате' : 'lies in the same square');
      expect(steps[1].note).toContain(locale === 'ru' ? 'M — середина AC' : 'Let M be the midpoint of AC');
    } else {
      expect(proof.applications.find(({ id }) => id === frame.normal)?.rule).toBe('octahedron.central-axes');
      expect(proof.quality?.cost).toBeLessThanOrEqual(20);
      expect(steps[1].note).toContain('попарно перпендикулярны');
      expect(steps[1].note).toContain('лежат в плоскости основания тетраэдра');
    }
    expect(blocks[steps[1].id]).toEqual(expect.arrayContaining([frame.normal, frame.height.owner, frame.owner]));
    expect(steps.map(({ note }) => note).join(' ')).not.toMatch(/сфер|sphere/);
    expect(answerTex).toContain(exact);
    expect(auditPublishedSolution(solution, diagnostics).gaps).toEqual([]);
  },
);
