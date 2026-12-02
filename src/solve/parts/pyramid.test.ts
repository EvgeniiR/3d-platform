import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { convexHullFaces } from '../../geometry/hull';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { measuresOfPolyhedron } from '../../model/polyhedronMeasures';
import { resolveScene } from '../../model/resolveScene';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { PartRole, Square } from '../claim/types';
import { partsOutcome, PARTS_ACTIVATION_ENABLED } from '../partsPublic';
import { pyramidCut, pyramidPartVertices } from '../rules/pyramidParts';
import { partSourceAuthority } from './authority';
import { preparePartSource } from './prepare';
import { PART_RULES } from './registry';
import { solvePartVolume, partGoalPolicy } from './solve';
import type { PartSolveInput } from './types';

const roles: PartRole[] = ['whole', 'small', 'remainder'];
function fixture(a = '6', h = '9', t = '1/3', reverse = false) {
  let scene = templateScene('pyramid', { n: '4', a, h });
  const base: Square = ['A', 'B', 'C', 'D'],
    cut: Square = ['E', 'F', 'G', 'H'];
  cut.forEach((id, i) =>
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: reverse ? base[i] : 'S', b: reverse ? 'S' : base[i], t } }),
  );
  if (reverse)
    cut.forEach((id) => {
      const p = scene.points.find((p) => p.id === id)!;
      if (p.def.kind === 'on-line') p.def.t = t === '1/3' ? '2/3' : t === '1/2' ? '1/2' : '1/3';
    });
  if (a === 'sqrt(2)')
    scene.points.forEach((point) => {
      if (['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'S'].includes(point.id))
        point.name = `X${['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'S'].indexOf(point.id) + 1}`;
    });
  const vertices = pyramidPartVertices('S', base, cut);
  for (const body of Object.values(vertices)) scene = withPolyhedron(scene, body);
  if (reverse) scene.polyhedra.forEach((body) => body.refs.reverse());
  else if (a === 'sqrt(2)') scene.polyhedra.forEach((body) => body.refs.push(body.refs.shift()!));
  const input = (numerator: PartRole, denominator?: PartRole): PartSolveInput => ({
    method: 'synthetic',
    slots: {},
    scene,
    targetSlots: denominator
      ? { numerator: polyhedronId(vertices[numerator]), denominator: polyhedronId(vertices[denominator]) }
      : { body: polyhedronId(vertices[numerator]) },
  });
  return { scene, input, vertices, base, cut };
}
function hullVolume(f: ReturnType<typeof fixture>, role: PartRole) {
  const resolved = resolveScene(f.scene),
    points = f.vertices[role].map((id) => ({ id, position: resolved.byId.get(id)!.position! })),
    hull = convexHullFaces(points),
    positions = new Map(points.map((p) => [p.id, p.position]));
  expect(hull.warning).toBeFalsy();
  return measuresOfPolyhedron(hull.faces.map((face) => face.map((id) => positions.get(id)!)))!.volume;
}
afterEach(() => setAppLocale('ru'));
describe('square pyramid selected-volume family', () => {
  it('measures selected cut parts without storing a duplicate parent and compares each ordered part with the figure', () => {
    for (const t of ['1/5', '1/2', '4/5']) {
      const f = fixture('2', '3', t);
      f.scene.polyhedra = f.scene.polyhedra.filter((body) => body.id !== polyhedronId(f.vertices.whole));
      for (const role of ['small', 'remainder'] as const) {
        const out = solvePartVolume('solid-volume', f.input(role));
        expect(out.status, `${t}/${role}`).toBe('proved');
        if (out.status !== 'proved') throw Error(out.status);
        expect('squared' in out.value && radEq(out.value.squared, radSquare(hullVolume(f, role)))).toBe(true);
        for (const reverse of [false, true]) {
          const input = f.input(role, 'whole');
          input.targetSlots = reverse
            ? { numerator: 'figure', denominator: polyhedronId(f.vertices[role]) }
            : { numerator: polyhedronId(f.vertices[role]), denominator: 'figure' };
          const ratio = solvePartVolume('solid-volume-ratio', input);
          expect(ratio.status, `${t}/${role}/${reverse}`).toBe('proved');
          if (ratio.status !== 'proved') throw Error(ratio.status);
          const part = hullVolume(f, role),
            whole = hullVolume(f, 'whole');
          expect('ratio' in ratio.value && radEq(ratio.value.ratio, radDiv(reverse ? whole : part, reverse ? part : whole)!)).toBe(true);
          expect(partsOutcome('volume-ratio', input)?.ok).toBe(true);
        }
      }
    }
  });
  it('uses the enabled public boundary and independently replays the actual searched proof in both languages', () => {
    const f = fixture(),
      answer = partsOutcome('volume-ratio', f.input('small', 'remainder'));
    expect(answer?.ok).toBe(true);
    if (!answer?.ok) throw Error('Public pyramid answer missing');
    expect(answer.solution.answerTex).toContain('26');
    expect(answer.solution.steps.length).toBeLessThanOrEqual(3);
    expect(PARTS_ACTIVATION_ENABLED).toBe(true);
    for (const [role, expected] of [
      ['whole', '108'],
      ['small', '4'],
      ['remainder', '104'],
    ] as const) {
      const exact = partsOutcome('solid-volume', f.input(role));
      expect(exact?.ok).toBe(true);
      if (exact?.ok) expect(exact.solution.answerTex).toContain(`=${expected}`);
    }
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const outcome = solvePartVolume('solid-volume', f.input('remainder'));
      if (outcome.status !== 'proved')
        throw Error(JSON.stringify({ status: outcome.status, error: 'error' in outcome ? outcome.error : undefined }));
      expect(outcome.solution.answerTex).toContain('104');
      expect(outcome.visibleSteps).toBeLessThanOrEqual(4);
      const whole = outcome.proof.applications.find((app) => app.rule === 'solid.pyramid-stated-height-volume');
      expect(whole?.binding).toMatchObject({ base: f.base, apex: 'S' });
      expect(whole?.outputs[0]).toMatchObject({ kind: 'solid-volume-sq', value: radSquare(hullVolume(f, 'whole')) });
      expect(outcome.proof.applications.some((a) => a.rule === 'volume.pyramid-cut')).toBe(true);
      const fresh = replay(
        outcome.snapshot,
        outcome.candidate,
        outcome.store,
        PART_RULES,
        undefined,
        partSourceAuthority(prepareQuestion(f.input('remainder'))),
        { context: outcome.proof.context, goalPolicy: partGoalPolicy(outcome.snapshot, prepareQuestion(f.input('remainder'))) },
      );
      expect(fresh.ok).toBe(true);
      const question = prepareQuestion(f.input('remainder'));
      if (question.kind !== 'solid-volume') throw Error('Missing volume question');
      const checkedReplay = (store: typeof outcome.store, snapshot = outcome.snapshot) =>
        replay(snapshot, outcome.candidate, store, PART_RULES, undefined, partSourceAuthority(question), {
          context: outcome.proof.context,
          goalPolicy: partGoalPolicy(snapshot, question),
        });
      for (const app of outcome.proof.applications.filter(
        (app) => app.rule === 'source.admit' && app.outputs.some((claim) => claim.kind === 'division'),
      )) {
        const store = { ...outcome.store };
        delete store[app.id];
        expect(checkedReplay(store).ok).toBe(false);
      }
      const cut = outcome.proof.applications.find((app) => app.binding.kind === 'volume.pyramid-cut')!;
      if (cut.binding.kind !== 'volume.pyramid-cut') throw Error('Missing actual cut application');
      const swapped = {
        ...cut,
        binding: { ...cut.binding, cut: [cut.binding.cut[1], cut.binding.cut[0], cut.binding.cut[2], cut.binding.cut[3]] as Square },
      };
      expect(checkedReplay({ ...outcome.store, [cut.id]: swapped }).ok).toBe(false);
      const forged = {
        ...cut,
        outputs: cut.outputs.map((claim) =>
          claim.kind === 'volume-ratio' ? { ...claim, value: radDiv(claim.value, claim.value)! } : claim,
        ),
      };
      expect(checkedReplay({ ...outcome.store, [cut.id]: forged }).ok).toBe(false);
      const stale = structuredClone(outcome.snapshot);
      stale.admission!.scene.polyhedra = stale.admission!.scene.polyhedra.filter((body) => body.id !== question.body.id);
      expect(checkedReplay(outcome.store, stale).ok).toBe(false);
      expect(new Set(outcome.solution.steps.map((step) => step.title)).size).toBe(outcome.solution.steps.length);
      for (const step of outcome.solution.steps) {
        step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.lines.reduce((n, l) => n + l.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
      }
      if (locale === 'en') expect(outcome.solution.steps.map((s) => s.note).join(' ')).not.toMatch(/[А-Яа-я]/);
    }
  }, 60000);
  it('agrees with an independent exact hull-volume oracle over varied dimensions and every ordered pair', () => {
    for (const [a, h, t, reverse] of [
      ['2', '3', '1/2', false],
      ['sqrt(2)', '3', '2/3', false],
      ['7/3', '5/2', '1/3', true],
    ] as const) {
      const f = fixture(a, h, t, reverse),
        volumes = Object.fromEntries(roles.map((r) => [r, hullVolume(f, r)]));
      for (const role of roles) {
        const boundary = partsOutcome('solid-volume', f.input(role));
        expect(boundary?.ok).toBe(true);
        const out = solvePartVolume('solid-volume', f.input(role));
        if (out.status !== 'proved')
          throw Error(`${a}/${h}/${t}/${role}: ${JSON.stringify({ status: out.status, error: 'error' in out ? out.error : undefined })}`);
        // Notes are capped at 340 characters a card. The irrational base adds the rectangle step before the centre, and two
        // volume notes (269 + 95 characters) or two ratio notes (261 + 86) no longer share a card, so the sum of the two parts
        // takes six cards; the reversed pair takes five.
        const bar = a === 'sqrt(2)' ? (role === 'remainder' ? 6 : 5) : reverse ? 5 : 4;
        expect(out.visibleSteps, `${a}/${h}/${t}/${role}`).toBeLessThanOrEqual(bar);
        expect(new Set(out.solution.steps.map((step) => step.title)).size).toBe(out.visibleSteps);
        expect('squared' in out.value && radEq(out.value.squared, radSquare(volumes[role]))).toBe(true);
      }
      for (const n of roles)
        for (const d of roles) {
          const out = solvePartVolume('solid-volume-ratio', f.input(n, d));
          if (out.status !== 'proved')
            throw Error(`${n}/${d}: ${JSON.stringify({ status: out.status, error: 'error' in out ? out.error : undefined })}`);
          expect(out.visibleSteps).toBeLessThanOrEqual(n === d ? 1 : 3);
          expect(new Set(out.solution.steps.map((step) => step.title)).size).toBe(out.visibleSteps);
          expect('ratio' in out.value && radEq(out.value.ratio, radDiv(volumes[n], volumes[d])!)).toBe(true);
        }
    }
  }, 120000);
  it('sweeps strict authored cuts and rejects unequal, external, duplicate, wrong and coordinate-only bodies', () => {
    for (const a of ['1', '2', '7/3'])
      for (const h of ['1', '3'])
        for (const t of ['1/5', '1/3', '1/2', '2/3', '4/5']) {
          const f = fixture(a, h, t),
            task = preparePartSource('solid-volume-ratio', f.input('small', 'remainder'));
          if (task.status !== 'ready') throw Error('Strict common cut rejected');
          const snapshot = task.snapshot,
            divisions = Object.values(snapshot.sources)
              .map((s) => s.claim)
              .filter((c) => c.kind === 'division');
          const checked = pyramidCut.check(snapshot, { kind: 'volume.pyramid-cut', apex: 'S', base: f.base, cut: f.cut }, divisions);
          expect(checked).not.toBeNull();
          expect(checked!.outputs.every((c) => holds(snapshot, c))).toBe(true);
          for (const base of [f.base, [...f.base.slice(1), f.base[0]], [...f.base].reverse()] as Square[]) {
            const cut = base.map((id) => f.cut[f.base.indexOf(id)]) as unknown as Square;
            expect(factKey({ kind: 'pyramid-partition', apex: 'S', base, cut })).toBe(
              factKey({ kind: 'pyramid-partition', apex: 'S', base: f.base, cut: f.cut }),
            );
          }
        }
    for (const t of ['0', '1', '-1/3', '4/3', '1/2']) {
      const f = fixture();
      f.scene.points.find((p) => p.id === 'F')!.def = { kind: 'on-line', a: 'S', b: 'B', t };
      expect(preparePartSource('solid-volume-ratio', f.input('small', 'remainder')).status).not.toBe('ready');
    }
    for (const mutation of ['duplicate', 'wrong', 'coordinates', 'interior'] as const) {
      const f = fixture();
      if (mutation === 'duplicate') f.scene.polyhedra.find((p) => p.id === polyhedronId(f.vertices.small))!.refs[1] = 'S';
      else if (mutation === 'wrong') f.scene.polyhedra.find((p) => p.id === polyhedronId(f.vertices.small))!.refs[1] = 'B';
      else
        f.scene.points.find((p) => p.id === 'E')!.def =
          mutation === 'coordinates' ? { kind: 'coords', x: '0', y: '0', z: '6' } : { kind: 'on-line', a: 'S', b: 'C', t: '1/3' };
      expect(preparePartSource('solid-volume-ratio', f.input('small', 'remainder')).status).not.toBe('ready');
    }
  }, 60000);
});
function prepareQuestion(input: PartSolveInput) {
  const task = preparePartSource('solid-volume', input);
  if (task.status !== 'ready') throw Error('Missing task');
  return task.question;
}
