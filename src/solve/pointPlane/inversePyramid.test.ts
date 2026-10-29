import { planeId } from '../claim/identity';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { inverseVolumeFixture } from '../solids/inverseVolume.testSupport';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { replay } from '../claim/replay';
import { solve } from '../solvers';
import { NOTE_BUDGET } from '../types';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';

function fixture(mode: 'height' | 'apothem' | 'lateral-edge', target = 'O') {
  const scene = templateScene('pyramid', { n: '4', a: '6', heightMode: mode, h: '4', apothem: '5', lateralEdge: 'sqrt(34)' });
  if (mode !== 'height') scene.template!.params.h = '999';
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  return assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: [target], plane: ['S', 'A', 'B'] } });
}
afterEach(() => setAppLocale('ru'));
describe('inverse pyramid dimensions compose with point-to-plane proofs', () => {
  it.each(['height', 'apothem', 'lateral-edge'] as const)(
    'derives %s geometry from its own givens and replays the actual proof',
    (mode) => {
      for (const method of ['synthetic', 'volume'] as const)
        for (const target of ['O', 'C']) {
          const input = { ...fixture(mode, target), method };
          const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
          expect(result.status, `${mode}/${method}/${target}: ${'error' in result ? result.error : ''}`).toBe('proved');
          if (result.status !== 'proved') throw Error(result.status);
          expect(result.squared).toEqual(parseExact(target === 'O' ? '144/25' : '576/25'));
          expect(result.solution.steps.length).toBeLessThanOrEqual(9);
          const prep = preparePointPlane(input);
          if (prep.status !== 'ready') throw Error(prep.status);

          const fresh = replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
            context: result.checkedProof.context,
            goalPolicy: pointPlaneMethodPolicy(result.snapshot, { point: target, plane: prep.question.plane }, result.argumentPlan),
          });
          expect(fresh.ok, fresh.ok ? '' : fresh.error).toBe(true);
          expect(result.checkedProof.applications.some((a) => a.rule === 'pyramid.stated-height')).toBe(mode === 'height');
          if (mode !== 'height') {
            expect(result.checkedProof.applications.some((a) => a.rule === 'metric.pythagoras-leg')).toBe(true);
            expect('height' in result.snapshot.figure!).toBe(false);
            expect(
              Object.values(result.snapshot.sources).some(
                (s) => s.claim.kind === 'length-sq' && s.claim.segment.includes('S') && s.claim.segment.includes('O'),
              ),
            ).toBe(false);
          }
        }
    },
  );
  it.each(['ru', 'en'] as const)(
    'prints the source, height derivation and complete bounded proof in %s through the public solver',
    (locale) => {
      setAppLocale(locale);
      for (const mode of ['apothem', 'lateral-edge'] as const) {
        const result = solve('distance-point-plane', { ...fixture(mode), method: 'synthetic' });
        expect(result.ok, !result.ok ? result.error : '').toBe(true);
        if (!result.ok) throw Error(result.error);
        expect(result.solution.steps.length).toBeLessThanOrEqual(9);
        const lines = result.solution.steps.flatMap((s) => s.lines),
          printed = lines.join('\n');
        expect(printed).toContain('OS^{2}=');
        expect(lines.some((line) => /^OS\^\{2\}=.*=16$/.test(line))).toBe(true);
        expect(printed).toContain(mode === 'apothem' ? 'SM=5' : 'AS=\\sqrt{34}');
        expect(result.solution.steps.map((s) => s.note).join(' ')).not.toMatch(/Длина высоты задана|altitude.s length is given/);
        for (const step of result.solution.steps) {
          expect(step.note?.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.lines.length).toBeLessThanOrEqual(9);
          for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
        }
      }
    },
  );
  it('carries triangular and hexagonal inverse givens into the existing axial recipes', () => {
    for (const n of ['3', '6'])
      for (const mode of ['apothem', 'lateral-edge'] as const) {
        const scene = templateScene(
          'pyramid',
          n === '3'
            ? { n, a: '6', heightMode: mode, apothem: '5', lateralEdge: 'sqrt(34)' }
            : { n, a: '2', heightMode: mode, apothem: 'sqrt(7)', lateralEdge: 'sqrt(8)' },
        );
        if (n === '6') scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
        const input = assembleSolveInput({
          scene,
          taskKind: 'distance-point-plane',
          slots: { point: [n === '3' ? 'C' : 'O'], plane: ['S', 'A', 'B'] },
        });
        for (const method of ['synthetic', 'volume'] as const) {
          const result = solvePointPlane({ ...input, method }, { rules: POINT_PLANE_RULES });
          expect(result.status, `${n}/${mode}/${method}: ${'error' in result ? result.error : ''}`).toBe('proved');
          if (result.status === 'proved') expect(result.squared).toEqual(parseExact(n === '3' ? '594/25' : '12/7'));
        }
      }
  });
  it.each(['ru', 'en'] as const)(
    'keeps the combined triangular radius and axial criterion complete within the note budget in %s',
    (locale) => {
      setAppLocale(locale);
      const scene = templateScene('pyramid', { n: '3', a: '6', heightMode: 'lateral-edge', lateralEdge: 'sqrt(34)' });
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['C'], plane: ['S', 'A', 'B'] } }),
        method: 'volume' as const,
      };
      const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.squared).toEqual(parseExact('594/25'));
      expect(result.solution.steps.length).toBeLessThanOrEqual(9);
      for (const step of result.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-яЁё]/);
      }
      expect(
        replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: result.checkedProof.context,
          goalPolicy: pointPlaneMethodPolicy(result.snapshot, { point: 'C', plane: planeId(['S', 'A', 'B']) }, 'volume'),
        }).ok,
      ).toBe(true);
    },
  );

  it('uses existing apothem altitudes instead of Heron for centre volumes over native edges, scales and names', () => {
    for (const n of [4, 6] as const)
      for (const [a, h, renamed] of [
        ['2', '3/2', false],
        ['sqrt(2)', '4', true],
      ] as const) {
        const f = inverseVolumeFixture(n, a, h, 'apothem', renamed),
          base = Array.from({ length: n }, (_, at) => String.fromCharCode(65 + at));
        f.scene.points.push({ id: 'O', name: renamed ? 'Q' : 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: n === 4 ? 'C' : 'D' } });
        const radiusSquared = parseExact(`(${a})^2*(${n === 4 ? '1/4' : '3/4'})`),
          expected = radDiv(radMul(radSquare(parseExact(h)), radiusSquared), parseExact(`(${h})^2+(${a})^2*(${n === 4 ? '1/4' : '3/4'})`))!;
        for (let at = 0; at < n; at++) {
          // Rotate the authored diameter with the source edge: this bounded strategy uses its semantic centre definition.
          f.scene.points.find((point) => point.id === 'O')!.def = { kind: 'midpoint', a: base[at], b: base[(at + n / 2) % n] };
          const input = {
              ...assembleSolveInput({
                scene: f.scene,
                taskKind: 'distance-point-plane',
                slots: { point: ['O'], plane: [base[(at + 1) % n], base[at], 'S'] },
              }),
              method: 'volume' as const,
            },
            prepared = preparePointPlane(input),
            out = solvePointPlane(input, { rules: POINT_PLANE_RULES });
          expect(out.status, `${n}/${a}/${h}/${at}: ${'error' in out ? out.error : ''}`).toBe('proved');
          if (out.status !== 'proved' || prepared.status !== 'ready') throw Error('Missing native apothem distance proof');
          expect(radEq(out.squared, expected)).toBe(true);
          const proof = out.checkedProof,
            areas = proof.applications.filter((app) => app.rule === 'area.base-altitude');
          expect(areas).toHaveLength(2);
          expect(proof.applications.some((app) => app.rule === 'area.heron')).toBe(false);
          expect(proof.applications.some((app) => app.rule === 'pyramid.stated-height')).toBe(false);
          // Only the stated apothem's one midpoint is constructed; the source already owns O.
          expect(proof.applications.flatMap((app) => app.introduces)).toHaveLength(1);
          expect(out.solution.steps.length).toBeLessThanOrEqual(8);

          expect(
            replay(out.snapshot, out.proof, out.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
              context: proof.context,
              goalPolicy: pointPlaneMethodPolicy(out.snapshot, { point: 'O', plane: prepared.question.plane }, out.argumentPlan),
            }).ok,
          ).toBe(true);
          for (const area of areas) {
            const without = { ...out.applications };
            delete without[area.id];
            expect(
              replay(out.snapshot, out.proof, without, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
                context: proof.context,
                goalPolicy: pointPlaneMethodPolicy(out.snapshot, { point: 'O', plane: prepared.question.plane }, out.argumentPlan),
              }).ok,
            ).toBe(false);
          }
        }
      }
  });
  it('prints the complete apothem volume argument through the public solver in both languages', () => {
    for (const n of [4, 6] as const)
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const f = inverseVolumeFixture(n);
        f.scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: n === 4 ? 'C' : 'D' } });
        const out = solve('distance-point-plane', {
          ...assembleSolveInput({ scene: f.scene, taskKind: 'distance-point-plane', slots: { point: ['O'], plane: ['S', 'A', 'B'] } }),
          method: 'volume',
        });
        if (!out.ok) throw Error(out.error);
        expect(out.solution.steps.length).toBeLessThanOrEqual(8);
        for (const step of out.solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(step.lines.reduce((count, line) => count + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.cues.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
        }
        const formulas = out.solution.steps.flatMap((step) => step.lines).join('\n');
        expect(formulas).toContain('SM');
        expect(formulas).not.toMatch(/p=|s=/);
        if (locale === 'en') expect(out.solution.steps.map((step) => step.note).join(' ')).not.toMatch(/[А-Яа-я]/);
      }
  });
  it('retains the complete direct-mode volume argument and source carriers within its existing cost and readability ceilings', () => {
    for (const n of [4, 6] as const)
      for (const mode of ['height', 'lateral-edge'] as const) {
        const f = inverseVolumeFixture(n, '6', '4', mode === 'height' ? 'apothem' : mode);
        if (mode === 'height') {
          f.scene.template!.params.heightMode = 'height';
          f.scene.template!.params.h = '4';
        }
        f.scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: n === 4 ? 'C' : 'D' } });
        const input = {
            ...assembleSolveInput({ scene: f.scene, taskKind: 'distance-point-plane', slots: { point: ['O'], plane: ['S', 'A', 'B'] } }),
            method: 'volume' as const,
          },
          prepared = preparePointPlane(input),
          out = solvePointPlane(input, { rules: POINT_PLANE_RULES });
        if (prepared.status !== 'ready' || out.status !== 'proved') throw Error('Direct proof regressed');
        const proof = out.checkedProof;
        expect(radEq(out.squared, parseExact(n === 4 ? '144/25' : '432/43'))).toBe(true);
        // Discovery may replace a formula by a simpler checked argument; legacy additive
        // prices and presentation bounds remain ceilings, never an exact winning recipe.
        expect(proof.cost).toBeLessThanOrEqual(n === 4 ? (mode === 'height' ? 24 : 22) : mode === 'height' ? 19 : 17);
        expect(out.solution.steps.length).toBeLessThanOrEqual(n === 4 && mode === 'height' ? 7 : 8);
        const root = proof.applications.find((app) => app.id === proof.root.app)!;
        expect(root.binding).toMatchObject({ kind: 'distance.from-volume', point: 'O' });
        if (root.binding.kind !== 'distance.from-volume') throw Error('Missing volume distance root');
        expect([...root.binding.base].sort()).toEqual(['A', 'B', 'S']);
        const archive = new Map(proof.applications.map((app) => [app.id, app])),
          volume = archive.get(root.premises[0].app)!,
          lateralArea = archive.get(root.premises[1].app)!;
        expect(lateralArea.binding.kind).toBe('area.heron');
        if (lateralArea.binding.kind !== 'area.heron') throw Error('Missing lateral area');
        expect([...lateralArea.binding.triangle].sort()).toEqual(['A', 'B', 'S']);
        // Common rules may use the same three perpendicular edges directly instead
        // of first multiplying their right-triangle base area by the height.
        const independent = [volume, lateralArea];
        if (volume.binding.kind === 'volume.base-height') {
          expect(volume.binding).toMatchObject({ apex: 'S', foot: 'O' });
          expect([...volume.binding.tetra].sort()).toEqual(['A', 'B', 'O', 'S']);
          expect([...volume.binding.base].sort()).toEqual(['A', 'B', 'O']);
          const baseArea = archive.get(volume.premises[0].app)!;
          expect(baseArea.binding.kind).toBe(n === 4 ? 'area.right-triangle' : 'area.equilateral');
          if (baseArea.binding.kind !== 'area.right-triangle' && baseArea.binding.kind !== 'area.equilateral')
            throw Error('Missing independent base area');
          expect([...baseArea.binding.triangle].sort()).toEqual(['A', 'B', 'O']);
          if (baseArea.binding.kind === 'area.right-triangle') expect(baseArea.binding.rightVertex).toBe('O');
          independent.push(baseArea);
        } else {
          expect(volume.binding).toMatchObject({ kind: 'volume.trirectangular', vertex: 'O' });
          if (volume.binding.kind !== 'volume.trirectangular') throw Error('Missing independent source volume');
          expect([...volume.binding.ends].sort()).toEqual(['A', 'B', 'S']);
          expect(volume.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output].kind)).toEqual([
            'length-sq',
            'length-sq',
            'length-sq',
            'orthogonal-directions',
            'orthogonal-directions',
            'orthogonal-directions',
          ]);
        }
        expect(proof.applications.some((app) => app.rule === 'pyramid.stated-height')).toBe(mode === 'height');
        if (mode === 'lateral-edge') expect(proof.applications.some((app) => app.rule === 'metric.pythagoras-leg')).toBe(true);
        expect(proof.applications.flatMap((app) => app.introduces)).toHaveLength(0);

        expect(Object.values(out.snapshot.points).some((point) => point.origin === 'auxiliary')).toBe(false);
        const check = (applications: typeof out.applications) =>
          replay(out.snapshot, out.proof, applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
            context: proof.context,
            goalPolicy: pointPlaneMethodPolicy(out.snapshot, { point: 'O', plane: prepared.question.plane }, out.argumentPlan),
          });
        const independentlyChecked = check(out.applications);
        expect(independentlyChecked.ok).toBe(true);
        if (independentlyChecked.ok) expect(independentlyChecked.proof.quality).toEqual(proof.quality);
        // The independently established volume and areas remain necessary root evidence.
        for (const area of independent) {
          const without = { ...out.applications };
          delete without[area.id];
          expect(check(without).ok).toBe(false);
        }
      }
  });
});
