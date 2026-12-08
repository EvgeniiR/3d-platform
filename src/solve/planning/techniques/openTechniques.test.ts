import { createOrdinaryFamilySession } from '../../claim/ordinaryFamily';
import { ordinarySourceChecks } from '../../rules/ordinarySourceChecks';
import { afterEach, describe, expect, it } from 'vitest';
import { templateScene } from '../../../test/scenes';
import { assembleSolveInput } from '../../../tasks/taskSolveInput';
import { setAppLocale } from '../../../i18n/locale';
import { parseExact } from '../../../math/parse';
import { radEq } from '../../../math/rad';
import { prepareAngle } from '../../angles/prepare';
import { solvePreparedAngle } from '../../angles/solve';
import { ANGLE_RULES } from '../../angles/registry';
import { preparePerpendicular } from '../../perpendicular/prepare';
import { solvePreparedPerpendicular } from '../../perpendicular/solve';
import { PERPENDICULAR_RULES } from '../../perpendicular/registry';
import { replay } from '../../claim/replay';
import { FIGURE_AUTHORITY } from '../../rules/figureSources';
import { stableKey } from '../../claim/identity';

afterEach(() => {
  setAppLocale('ru');
});

describe('open technique production consumers', () => {
  it.each([
    ['2', '3', '4/25', 'ru'],
    ['4', '2', '4/17', 'en'],
    ['2', '1000', '1/250004', 'ru'],
  ] as const)('publishes parallel carriers from open lengths at %s/%s in %s', (a, h, oracle, locale) => {
    const scene = templateScene('prism', { n: '6', a, h });
    if (locale === 'en')
      scene.points.forEach((point, at) => {
        point.name = `Point${at}`;
      });
    const input = { ...assembleSolveInput({ scene, slots: { l1: ['A', 'B'], l2: ['D', 'A1'] } }), method: 'synthetic' as const };
    const before = structuredClone(scene);
    setAppLocale(locale);
    const task = prepareAngle('angle-lines', input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.status);
    expect(Object.values(task.incremental!.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES });
    expect(outcome.status, outcome.status === 'proved' ? undefined : stableKey(outcome)).toBe('proved');
    if (outcome.status !== 'proved') throw Error(JSON.stringify(outcome));
    expect(radEq(outcome.value.cosSquared, parseExact(oracle))).toBe(true);
    expect(outcome.proof.applications.some((app) => app.rule === 'angle.lines')).toBe(true);
    // Multi-character names may require a separate card for the perpendicular construction.
    const cardLimit = locale === 'en' ? 5 : 4;
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(cardLimit);
    for (const step of outcome.solution.steps) {
      expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
      expect(step.note!.length).toBeLessThanOrEqual(340);
    }
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
    ).toBe(true);
    expect(scene).toEqual(before);
  });
  it('offers a perpendicularity goal without proving it during admission', () => {
    const input = assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: '5' }),
      slots: { l1: ['A', 'B'], l2: ['C', 'C1'] },
    });
    const task = preparePerpendicular('prove-lines-perpendicular', input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.status);
    expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const outcome = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES });
    expect(outcome.status, outcome.status === 'proved' ? undefined : stableKey(outcome)).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      }).ok,
    ).toBe(true);
  });
  it('retains a cosine continuation when a checked normal route is unavailable', () => {
    const scene = templateScene('prism', { n: '6', a: '2', h: '3' });
    const input = { ...assembleSolveInput({ scene, slots: { l1: ['A', 'B'], l2: ['D', 'A1'] } }), method: 'synthetic' as const };
    const task = prepareAngle('angle-lines', input);
    if (task.status !== 'ready') throw Error(task.status);
    expect(ANGLE_RULES.some(({ id }) => id === 'angle.cosine')).toBe(true);
    expect(ANGLE_RULES.some(({ id }) => id === 'angle.right-ratio')).toBe(true);
    const rules = ANGLE_RULES.filter((rule) => rule.id !== 'perpendicular.two-directions');
    const outcome = solvePreparedAngle(task, { rules });
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(radEq(outcome.value.cosSquared, parseExact('4/25'))).toBe(true);
    expect(outcome.proof.applications.every((app) => app.rule !== 'perpendicular.two-directions')).toBe(true);
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
    ).toBe(true);
  });

  it('reports proposal exhaustion and refuses a missing original root checker without manufacturing evidence', () => {
    const input = {
      ...assembleSolveInput({ scene: templateScene('prism', { n: '6', a: '2', h: '3' }), slots: { l1: ['A', 'B'], l2: ['D', 'A1'] } }),
      method: 'synthetic' as const,
    };
    const task = prepareAngle('angle-lines', input);
    if (task.status !== 'ready') throw Error(task.status);
    const bounded = createOrdinaryFamilySession({
      task: {
        owner: 'ordinary.zero-work-technique-test',
        source: task.incremental!.source,
        context: task.context,
        goal: { kind: 'angle', target: task.question.target },
      },
      rules: ANGLE_RULES,
      authority: FIGURE_AUTHORITY,
      stableChecks: ordinarySourceChecks(ANGLE_RULES),
      limits: { proposals: 0 },
    });
    bounded.advance(1);
    expect(bounded.supports).toEqual([]);
    expect(bounded.diagnostics().agenda).toMatchObject({ state: 'bounded', work: 0 });
    const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES.filter((rule) => rule.id !== 'angle.lines') });
    expect(outcome.status).not.toBe('proved');
  });
});

describe('open foot projection schemes', () => {
  it.each([
    ['6', '4', '9/17'],
    ['4', '3', '8/17'],
  ] as const)('constructs a checked height foot at side%s/height%s before reading the line-plane angle', (a, h, oracle) => {
    const scene = templateScene('pyramid', { n: '4', a, h, origin: 'center' });
    const input = { ...assembleSolveInput({ scene, slots: { line: ['S', 'A'], plane: ['A', 'B', 'C'] } }), method: 'synthetic' as const };
    const before = structuredClone(scene);
    const task = prepareAngle('angle-line-plane', input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.status);
    const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES });
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(radEq(outcome.value.cosSquared, parseExact(oracle))).toBe(true);
    expect(outcome.proof.applications.some((app) => app.rule === 'construction.midpoint')).toBe(true);
    expect(outcome.proof.applications.some((app) => app.rule === 'pyramid.height-direction')).toBe(true);
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
    ).toBe(true);
    expect(scene).toEqual(before);
  });
});

import { vCross, vDot, vLenSq, vSub } from '../../../math/vec3';
import { radDiv, radMul, radSquare } from '../../../math/rad';

import { STEP_ROW_LIMIT, physicalRows } from '../../claim/stepRows';
describe('open dihedral construction schemes', () => {
  it.each([
    ['foot', '4', '6', '4', ['S', 'A', 'B'], ['A', 'B', 'C']],
    ['foot', '3', '4', '3', ['S', 'A', 'B'], ['A', 'B', 'C']],
  ] as const)('publishes%s on a%s-gonal pyramid with open metric prerequisites', (rowKind, n, a, h, first, second) => {
    const kind: string = rowKind;
    const scene = templateScene(kind === 'tetrahedron' ? 'tetrahedron' : 'pyramid', { n, a, h, origin: 'center' });
    const input = { ...assembleSolveInput({ scene, slots: { plane1: [...first], plane2: [...second] } }), method: 'synthetic' as const };
    const before = structuredClone(scene);
    const normals = ['plane1', 'plane2'].map((slot) => {
      const [p, q, r] = input.slots[slot].map((point) => point.position);
      return vCross(vSub(q, p), vSub(r, p));
    });
    const oracle = radDiv(radSquare(vDot(normals[0], normals[1])), radMul(vLenSq(normals[0]), vLenSq(normals[1])))!;
    // The ordinary source supplies the construction; the proof records the original checked theorem roles.
    const task = prepareAngle('angle-planes', input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.status);
    const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES });
    expect(
      outcome.status,
      outcome.status === 'proved'
        ? undefined
        : stableKey({
            reason: outcome.reason,
            stats: 'stats' in outcome ? outcome.stats : undefined,
            rejected: 'finalizationRejected' in outcome ? outcome.finalizationRejected : undefined,
          }),
    ).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(radEq(outcome.value.cosSquared, oracle)).toBe(true);
    expect(
      outcome.proof.applications.some(
        (app) =>
          app.rule ===
          (kind === 'opposite'
            ? 'incidence.translation-direction'
            : kind === 'tetrahedron'
              ? 'construction.division'
              : 'perpendicular.three'),
      ),
    ).toBe(true);
    expect(
      replay(
        outcome.snapshot,
        outcome.candidate,
        outcome.store,
        ANGLE_RULES,
        { auxiliaries: kind === 'opposite' ? 4 : 3 },
        FIGURE_AUTHORITY,
        { context: task.context },
      ).ok,
    ).toBe(true);
    expect(scene).toEqual(before);
  });
});
