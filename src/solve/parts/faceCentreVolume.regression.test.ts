/** Independent abc/6 acceptance across authored forms and held-out rational dimensions. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { polyhedronId } from '../../model/polyhedra';
import { replay } from '../claim/replay';
import { PART_RULES } from './registry';
import { solvePartVolume } from './solve';
import { partSourceAuthority } from './authority';
import { preparePartVolume } from './prepare';
import { solve } from '../solvers';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { yieldSweep } from '../../test/sweep';
afterEach(() => setAppLocale('ru'));
it('proves abc/6 for rational boxes, renamed centres, body orders and equivalent diagonal midpoints', async () => {
  for (const a of ['2/3', '5'])
    for (const b of ['3/2', '7'])
      for (const c of ['4/5', '11/3']) {
        for (const form of ['face', 'midpoint', 'ratio', 'on-line'] as const) {
          const { task, input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres', (task) => {
            task.template = { id: 'box', params: { a, b, c } };
            if (form !== 'face')
              task.extras = task.extras!.map((e) => {
                if (e.def.kind !== 'face-center') return e;
                const [a, , b] = e.def.refs;
                return {
                  ...e,
                  def:
                    form === 'midpoint'
                      ? { kind: 'midpoint', a, b }
                      : form === 'ratio'
                        ? { kind: 'ratio', a: b, b: a, m: '1', n: '1' }
                        : { kind: 'on-line', a, b, t: '1/2' },
                };
              });
          });
          const scene = structuredClone(input.scene!);
          scene.points.forEach((p, i) => (p.name = `Q${i + 1}`));
          scene.points.reverse();
          scene.polyhedra[0].refs.reverse();
          const assembled = assembleSolveInput({ scene, taskKind: task.kind, slots: { body: [scene.polyhedra[0].id] } });
          const r = solve(task.kind, { ...assembled, method: 'synthetic', scale: SYMBOL_SCALE });
          if (!r.ok || r.diagnostics?.kind !== 'semantic-proof')
            throw Error(`No volume: ${a}/${b}/${c}/${form}: ${r.ok ? 'unchecked' : r.error}`);
          const p = r.diagnostics.proof,
            out = p.applications.find((a) => a.id === p.root.app)!.outputs[p.root.output];
          const v = radDiv(radMul(radMul(parseExact(a), parseExact(b)), parseExact(c)), radFromInt(6))!;
          expect(out.kind === 'polyhedron-volume-sq' && radEq(out.value, radSquare(v))).toBe(true);
          expect(r.solution.answerTex).toContain('a^{3}');
          expect(p.applications.some((a) => a.rule === 'volume.bipyramid-partition')).toBe(true);
          expect(
            p.applications.some((a) => a.rule.startsWith('classification.')) ||
              p.applications.some((a) => a.rule === 'definition.octahedron'),
          ).toBe(false);
          await yieldSweep();
        }
      }
}, 120000);
it('rejects a non-centre, an omitted vertex and a partition stripped from the certificate', () => {
  const { input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres');
  const task = preparePartVolume('solid-volume', { ...input, method: 'synthetic' });
  if (task.status !== 'ready') throw Error(task.status);
  const r = solvePartVolume('solid-volume', { ...input, method: 'synthetic' });
  if (r.status !== 'proved') throw Error(r.status);
  const partition = r.proof.applications.find((a) => a.rule === 'volume.bipyramid-partition')!;
  const candidate = { ...r.candidate, applications: r.candidate.applications.filter((id) => id !== partition.id) };
  expect(replay(r.snapshot, candidate, r.store, PART_RULES, {}, partSourceAuthority(task.question), { context: r.proof.context }).ok).toBe(
    false,
  );
  const scene = structuredClone(input.scene!);
  const centre = scene.points.find((p) => p.def.kind === 'face-center')!;
  centre.def = { kind: 'on-line', a: 'A', b: 'C', t: '1/3' };
  const bad = assembleSolveInput({ scene, taskKind: 'solid-volume', slots: { body: [scene.polyhedra[0].id] } });
  expect(solve('solid-volume', { ...bad, method: 'synthetic' }).ok).toBe(false);
  centre.def = structuredClone(input.scene!.points.find((p) => p.id === centre.id)!.def);
  scene.polyhedra[0].refs.pop();
  scene.polyhedra[0].id = polyhedronId(scene.polyhedra[0].refs);
  const omitted = assembleSolveInput({ scene, taskKind: 'solid-volume', slots: { body: [scene.polyhedra[0].id] } });
  expect(solve('solid-volume', { ...omitted, method: 'synthetic' }).ok).toBe(false);
});
it('renders the common base and both heights in Russian and English', () => {
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const { task, input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres');
    const r = solve(task.kind, { ...input, method: 'synthetic' });
    if (!r.ok) throw Error(r.error);
    expect(r.solution.steps.every((s) => s.cues.length > 0)).toBe(true);
    if (locale === 'en') expect(r.solution.steps.every((s) => !/[А-Яа-я]/.test(s.title + s.note))).toBe(true);
  }
});
