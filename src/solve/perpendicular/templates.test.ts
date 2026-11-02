import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { PERPENDICULAR_REFERENCES } from '../bench/references.perpendicular';
import { planeId, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import * as ordinary from '../claim/ordinaryFamily';
import type { LineRef, ProofSnapshot } from '../claim/types';
import type { Cue } from '../types';
import { PERPENDICULAR_RULES } from './registry';
import { PERPENDICULAR_RENDER_POLICY } from './renderPolicy';
import { readyReference, referenceCertificate } from './reference.testSupport';
import { perpendicularCueColors, renderPerpendicularSolution } from './templates';
import type { PerpendicularQuestion } from './types';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
const withoutColors = (cues: readonly Cue[]) => cues.map(({ color: _color, ...cue }) => cue);

it.each([1, 2, 4])('colours requested fields and auxiliary witnesses on the same checked certificate: reference %i', (index) => {
  const reference = PERPENDICULAR_REFERENCES[index],
    { task } = readyReference(reference.fixture, reference.question);
  const { snapshot, proof } = referenceCertificate(task);
  const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily').mockImplementation(() => {
    throw new Error('Rendering a checked certificate must not start another solve');
  });
  const plan = buildRenderPlan(snapshot, proof, PERPENDICULAR_RULES, { policy: PERPENDICULAR_RENDER_POLICY });
  const before = stableKey({ snapshot, proof, plan }),
    question = task.question;
  const reverse = (line: LineRef): LineRef => [line[1], line[0]];
  const paired: PerpendicularQuestion =
    question.kind === 'prove-lines-perpendicular'
      ? { ...question, first: reverse(question.second), second: reverse(question.first) }
      : question.kind === 'prove-line-plane-perpendicular'
        ? { ...question, line: reverse(question.line) }
        : { ...question, first: question.second, second: question.first };
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const original = renderPerpendicularSolution(snapshot, proof, PERPENDICULAR_RULES, question, plan);
    const exchanged = renderPerpendicularSolution(snapshot, proof, PERPENDICULAR_RULES, paired, plan);
    expect(original.rendered.diagnostics).toEqual(exchanged.rendered.diagnostics);
    expect(original.solution.steps.map(({ cues, ...step }) => ({ ...step, cues: withoutColors(cues) }))).toEqual(
      exchanged.solution.steps.map(({ cues, ...step }) => ({ ...step, cues: withoutColors(cues) })),
    );
    for (const [target, rendered] of [
      [question, original],
      [paired, exchanged],
    ] as const) {
      const cues = rendered.solution.cues;
      const lineCue = (ends: LineRef) =>
        cues.find(
          (cue) =>
            cue.kind === 'segment' &&
            ((vEq(cue.from, proof.points[ends[0]]) && vEq(cue.to, proof.points[ends[1]])) ||
              (vEq(cue.from, proof.points[ends[1]]) && vEq(cue.to, proof.points[ends[0]]))),
        );
      const planeCue = (id: string) => {
        const record = snapshot.planes[id];
        if (!('triple' in record)) throw new Error('Expected native plane');
        return cues.find(
          (cue) =>
            cue.kind === 'plane' &&
            cue.outline?.length === 3 &&
            record.triple.every((p) => cue.outline!.some((position) => vEq(position, proof.points[p]))),
        );
      };
      const targets =
        target.kind === 'prove-lines-perpendicular'
          ? [lineCue(target.first), lineCue(target.second)]
          : target.kind === 'prove-line-plane-perpendicular'
            ? [planeCue(target.plane), lineCue(target.line)]
            : [planeCue(target.first), planeCue(target.second)];
      expect(targets[0]?.color).toBe('a');
      expect(targets[1]?.color).toBe('b');
      expect(cues.filter((cue) => !targets.includes(cue)).every((cue) => cue.color === 'aux')).toBe(true);
      expect(cues.filter((cue) => cue.kind === 'point').every((cue) => cue.color === 'aux')).toBe(true);
      expect(rendered.solution.steps).toHaveLength(1);
      expect(rendered.solution.steps[0].cues).toEqual(cues);
    }
  }
  expect(stableKey({ snapshot, proof, plan })).toBe(before);
  expect(execute).not.toHaveBeenCalled();
});

it('does not assign target colours to unrelated carriers at coincident positions', () => {
  const reference = PERPENDICULAR_REFERENCES[2],
    { task } = readyReference(reference.fixture, reference.question);
  const original = task.source,
    samePlane = planeId(['A', 'B', 'D']);
  // This overlay tests only cue identity; it neither asserts nor admits any new mathematical claim.
  const snapshot: ProofSnapshot = {
    ...original,
    points: { ...original.points, X: { ...original.points.A }, Y: { ...original.points.A1 } },
    planes: { ...original.planes, [samePlane]: { triple: ['A', 'B', 'D'] } },
  };
  const colors = perpendicularCueColors(snapshot, task.question);
  expect(colors.line(['A1', 'A'])).toBe('b');
  expect(colors.line(['X', 'Y'])).toBe('aux');
  expect(colors.plane(planeId(['C', 'B', 'A']))).toBe('a');
  expect(colors.plane(samePlane)).toBe('aux');
  expect(snapshot.points.X.definition).toEqual(snapshot.points.A.definition);
});
