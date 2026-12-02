import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radEq, radSquare } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { freezeSnapshot } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import { inverseVolumeOutcome } from '../inverseVolumePublic';
import { solve } from '../solvers';
import { INVERSE_VOLUME_RULES } from './rules';
import { INVERSE_VOLUME_AUTHORITY } from './source';
import { inverseVolumeGoalPolicy, prepareInverseVolume, solveInverseVolume } from './solve';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));
const cases: [string, Record<string, string>, string[], string][] = [
  ['cube', { volumeUnknown: 'a', volume: '27' }, ['A', 'B'], '3'],
  ['tetrahedron', { volumeUnknown: 'a', volume: '2*sqrt(2)/3' }, ['C', 'D'], '2'],
  ['octahedron', { volumeUnknown: 'a', volume: '8*sqrt(2)/3' }, ['A', 'S'], '2'],
  ['box', { volumeUnknown: 'c', a: '2', b: '3', volume: '30' }, ['C', 'C1'], '5'],
  ['box', { volumeUnknown: 'a', b: '3', c: '5', volume: '30' }, ['D1', 'C1'], '2'],
  ['prism', { volumeUnknown: 'h', n: '3', a: '2', volume: '5*sqrt(3)' }, ['B', 'B1'], '5'],
  ['prism', { volumeUnknown: 'a', n: '4', h: '5', volume: '20' }, ['C', 'D'], '2'],
  ['pyramid', { volumeUnknown: 'a', n: '4', h: '6', volume: '8' }, ['C', 'D'], '2'],
  ['general-tetrahedron', { volumeUnknown: 'h', a: '3', b: '4', angle: '90', volume: '10', foot: 'A' }, ['A', 'D'], '5'],
  ['general-prism', { volumeUnknown: 'h', a: '3', b: '4', angle: '90', volume: '30', foot: 'B' }, ['B', 'A1'], '5'],
  ['parallelepiped', { volumeUnknown: 'b', a: '3', h: '5', angle: '30', volume: '30' }, ['A', 'D'], '4'],
  ['trapezoid-prism', { volumeUnknown: 'h', a: '6', b: '2', k: '3', volume: '60' }, ['C', 'C1'], '5'],
  ['general-triangular-pyramid', { volumeUnknown: 'h', a: '3', b: '4', angle: '90', volume: '10', foot: 'A' }, ['A', 'S'], '5'],
];

describe('elementary inverse-volume school proofs', () => {
  it.each(cases)('retains original volume and proves the canonical length for %s %j', (id, params, segment, expected) => {
    const scene = templateScene(id, params);
    const input = { ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment } }), method: 'synthetic' as const };
    const task = prepareInverseVolume(input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    expect(Object.hasOwn(task.source.known, task.source.unknown)).toBe(false);
    expect(Object.hasOwn(task.snapshot.sources, task.source.unknown)).toBe(false);
    const out = solveInverseVolume(input);
    expect(out.status, 'error' in out ? String(out.error) : out.status).toBe('proved');
    if (out.status !== 'proved') throw Error(out.status);
    expect(radEq(out.value, radSquare(parseExact(expected)))).toBe(true);
    expect(
      replay(out.snapshot, out.candidate, out.store, INVERSE_VOLUME_RULES, undefined, INVERSE_VOLUME_AUTHORITY, {
        context: out.proof.context,
        goalPolicy: inverseVolumeGoalPolicy(out.snapshot),
      }).ok,
    ).toBe(true);
    expect(out.proof.applications.at(-1)!.rule).toBe('inverse.volume-length');
    expect(out.solution.steps.length).toBeLessThanOrEqual(2);
    expect(solve('segment-length', input).ok).toBe(true);
    for (const step of out.solution.steps) {
      expect(step.note!.length).toBeGreaterThan(0);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
      step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      expect(step.cues.length).toBeGreaterThan(0);
    }
  });

  it('preserves a named pyramid height foot and refuses a coordinate-equal impostor or forged supplied foot', () => {
    const scene = templateScene('pyramid', { n: '4', a: '2', volumeUnknown: 'h', volume: '8' });
    scene.points.push({ id: 'O', name: 'Teacher O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['S', 'O'] } }),
      method: 'synthetic' as const,
    };
    const heightProof = solveInverseVolume(input);
    expect(heightProof.status).toBe('proved');
    if (heightProof.status !== 'proved') throw Error(heightProof.status);
    expect(resolvePoint(heightProof.snapshot, 'O')).toEqual(v3int(0, 0, 0));
    const forged = { ...input, slots: { segment: [input.slots.segment[0], { ...input.slots.segment[1], position: v3int(9, 9, 9) }] } };
    expect(prepareInverseVolume(forged)).toMatchObject({ status: 'outside-framework', reason: 'point-mismatch' });
    scene.points.find((p) => p.id === 'O')!.def = { kind: 'coords', x: '0', y: '0', z: '0' };
    expect(solveInverseVolume({ ...input, ...assembleSolveInput({ scene, slots: { segment: ['S', 'O'] } }) }).status).toBe(
      'outside-framework',
    );
  });

  it('sweeps regular bases, inverse side and height, and rational or radical dimensions with fresh replay', () => {
    const coefficients = ['sqrt(3)/4', '1', '3*sqrt(3)/2', '2*(1+sqrt(2))', '3*(2+sqrt(3))'];
    for (const [index, n] of [3, 4, 6, 8, 12].entries())
      for (const scale of ['1/3', 'sqrt(2)', '7'])
        for (const id of ['prism', 'pyramid'])
          for (const unknown of ['a', 'h']) {
            const h = `3*(${scale})`;
            const volume = `(${coefficients[index]})*(${scale})*(${scale})*(${h})/${id === 'pyramid' ? 3 : 1}`;
            const scene = templateScene(id, { n: String(n), volumeUnknown: unknown, a: scale, h, volume });
            let segment = ['A', 'B'];
            if (unknown === 'h') {
              if (id === 'prism') segment = ['A', 'A1'];
              else {
                const base = scene.points.slice(0, n).map((p) => p.id);
                scene.points.push({
                  id: 'HeightFoot',
                  name: 'Teacher O',
                  role: 'aux',
                  def:
                    n === 3
                      ? { kind: 'face-center', refs: base, definition: 'triangle-medians' }
                      : { kind: 'midpoint', a: base[0], b: base[n / 2] },
                });
                segment = ['S', 'HeightFoot'];
              }
            }
            const input = {
              ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment } }),
              method: 'synthetic' as const,
            };
            const out = solveInverseVolume(input);
            expect(out.status, `${id}/${n}/${unknown}/${scale}: ${'error' in out ? String(out.error) : out.status}`).toBe('proved');
            if (out.status !== 'proved') throw Error(out.status);
            expect(radEq(out.value, radSquare(parseExact(unknown === 'a' ? scale : h)))).toBe(true);
            expect(
              replay(out.snapshot, out.candidate, out.store, INVERSE_VOLUME_RULES, undefined, INVERSE_VOLUME_AUTHORITY, {
                context: out.proof.context,
                goalPolicy: inverseVolumeGoalPolicy(out.snapshot),
              }).ok,
            ).toBe(true);
          }
  });

  it('retains the literal trapezoid altitude premise and rejects a changed original source or target', () => {
    const scene = templateScene('trapezoid-prism', { volumeUnknown: 'h', a: '6', b: '2', k: '3', volume: '60' });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'A1'] } }),
      method: 'synthetic' as const,
    };
    const out = solveInverseVolume(input);
    expect(out.status).toBe('proved');
    if (out.status !== 'proved') throw Error(out.status);
    expect(out.snapshot.sources.k.claim).toMatchObject({ kind: 'distance-to-line-sq', point: 'D', line: ['A', 'B'] });
    const volumeClaim = out.snapshot.sources.volume.claim;
    if (volumeClaim.kind !== 'polyhedron-volume-sq') throw Error('Missing original volume premise');
    const { id: snapshotId, ...snapshotData } = out.snapshot;
    expect(snapshotId).toBeTruthy();
    expect(INVERSE_VOLUME_AUTHORITY.validate(freezeSnapshot(structuredClone(snapshotData)))).toBe(true);
    const changed = freezeSnapshot({
      ...snapshotData,
      sources: { ...out.snapshot.sources, volume: { ...out.snapshot.sources.volume, claim: { ...volumeClaim, value: parseExact('1') } } },
    });
    expect(INVERSE_VOLUME_AUTHORITY.validate(changed)).toBe(false);
    const changedAdmission = structuredClone(snapshotData);
    changedAdmission.admission!.scene.template!.params.volume = '61';
    expect(INVERSE_VOLUME_AUTHORITY.validate(freezeSnapshot(changedAdmission))).toBe(false);
    expect(
      inverseVolumeGoalPolicy(out.snapshot).accept(out.snapshot, { ...out.proof, context: { ...out.proof.context, method: 'volume' } }),
    ).toBe(false);
    expect(solveInverseVolume(input, { applications: 1 }).status).not.toBe('proved');
    expect(solveInverseVolume({ ...input, ...assembleSolveInput({ scene, slots: { segment: ['A', 'C1'] } }) }).status).toBe(
      'outside-framework',
    );
  });

  it('recognizes only authored general height feet, including parallelogram and edge midpoints', () => {
    for (const foot of ['center', 'mid-AB', 'mid-AD', 'mid-BC', 'mid-CD']) {
      const scene = templateScene('parallelogram-pyramid', { volumeUnknown: 'h', a: '3', b: '4', angle: '90', volume: '20', foot });
      const refs = foot === 'center' ? ['A', 'C'] : foot.slice(4).split('');
      scene.points.push({ id: 'Foot', name: 'Teacher foot', role: 'aux', def: { kind: 'midpoint', a: refs[0], b: refs[1] } });
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['S', 'Foot'] } }),
        method: 'synthetic' as const,
      };
      const out = solveInverseVolume(input);
      expect(out.status, foot).toBe('proved');
      if (out.status !== 'proved') throw Error(out.status);
      expect(resolvePoint(out.snapshot, 'Foot')).toBeTruthy();
      expect(radEq(out.value, parseExact('25'))).toBe(true);
    }
  });

  it('never names the original volume by a bare V in the symbolic scale for regular and SAS figures', () => {
    for (const [id, params, segment] of [cases[5], cases[7], cases[8], cases[10]]) {
      const scene = templateScene(id, params);
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment } }),
        method: 'synthetic' as const,
        scale: SYMBOL_SCALE,
      };
      const out = solveInverseVolume(input);
      expect(out.status, id).toBe('proved');
      if (out.status !== 'proved') throw Error(out.status);
      const lines = out.solution.steps.flatMap((step) => step.lines);
      expect(lines.some((line) => /(^|[\\\s])V=/.test(line))).toBe(false);
    }
  });

  it('never names the original volume by a bare V in the symbolic scale and keeps paired English/Russian proof wording', () => {
    const scene = templateScene('cube', { volumeUnknown: 'a', volume: '27' });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'B'] } }),
      method: 'synthetic' as const,
      scale: SYMBOL_SCALE,
    };
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const out = inverseVolumeOutcome('segment-length', input);
      expect(out?.ok).toBe(true);
      if (!out?.ok) throw Error('Missing inverse school result');
      expect(out.solution.steps.flatMap((s) => s.lines).some((line) => line.includes('27'))).toBe(true);
      expect(out.solution.steps.flatMap((s) => s.lines)).not.toContain('V=27');
      if (locale === 'en') expect(out.solution.steps.map((s) => s.note).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    }
  });

  it.each(['ru', 'en'] as const)('uses the original included angle and height in the base-edge formula (%s)', (locale) => {
    setAppLocale(locale);
    const scene = templateScene('parallelepiped', {
      volumeUnknown: 'b',
      a: '7',
      h: '6',
      angle: '120',
      volume: '105*sqrt(3)',
      foot: 'mid-AB',
    });
    const input = {
      ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'D'] } }),
      method: 'synthetic' as const,
    };
    const result = solve('segment-length', input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    const rows = result.solution.steps.flatMap((step) => step.lines);
    expect(rows[0]).toContain('=h\\cdot AB\\cdot AD\\cdot \\sin\\angle BAD');
    expect(rows).toContain('\\sin\\angle BAD=\\sin 120^\\circ=\\dfrac{\\sqrt{3}}{2}');
    expect(rows.at(-1)).toMatch(/^AD=.*=5$/);
  });
});
