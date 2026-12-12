import { solveSection } from './solve';
import { vAdd, vDot, vEq, vScale, vSub, type V3 } from '../../math/vec3';
/** Public selection and the independent regular fan retain the same checked hexagon mathematics. */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, radFromInt, radMul, radIsZero, radSquare } from '../../math/rad';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { captureWalkthroughProgress, restoreWalkthroughProgress } from '../../app/solutionProgress';
import { replay, replayFragmentProgram } from '../claim/replay';
import { application, ref } from '../claim/core.testSupport';
import type { Application, EvidenceRef } from '../claim/types';
import type { SolutionStep } from '../types';
import { hexagonSideExtensions } from '../rules/regularTransversal';
import { solve } from '../solvers';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { sectionTraceProofCertificate } from './traceCertificate';
function fixture(edge: string) {
  const original = LIBRARY.find((t) => t.id === 'cube-section-hexagon')!;
  const loaded = loadLibraryTask({ ...original, template: { ...original.template, params: { a: edge } } });
  if (!loaded.ok) throw Error(loaded.error);
  if (edge === '7')
    loaded.loaded.scene.points.forEach((p, i) => {
      p.name = `W${i}`;
    });
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'traces' as const,
  };
  const expected = radDiv(radMul(radFromInt(27), radSquare(radSquare(radFromInt(Number(edge))))), radFromInt(16))!;
  return { input, expected };
}

describe.each(['4', '7'])('regular midpoint trace area at cube edge %s', (edge) => {
  it('publishes the exact area with a fresh, gap-free chosen proof', () => {
    const { input, expected } = fixture(edge);
    const chosen = solveSection(input, 'section');
    expect(chosen.status, JSON.stringify('stats' in chosen ? chosen.stats : {})).toBe('proved');
    if (chosen.status !== 'proved' || chosen.kind !== 'section') throw Error(chosen.status);
    expect(radEq(chosen.squaredArea, expected)).toBe(true);
    expect(chosen.derivation.gaps).toEqual([]);
    expect(
      replay(chosen.snapshot, chosen.candidate, chosen.store, SECTION_RULES, { auxiliaries: 8, goalCorners: 3 }, SECTION_AUTHORITY, {
        context: chosen.proof.context,
        goalPolicy: sectionGoalPolicy(chosen.snapshot, chosen.proof.context),
      }).ok,
    ).toBe(true);
  });

  it('retains the independent original central fan, six sectors and radial cues', () => {
    const { input, expected } = fixture(edge);
    // The independent fan variant keeps its original theorem language while the public winner may be shorter.
    const fanRules = SECTION_RULES.filter((rule) => !['area.regular-hexagon', 'area.heron'].includes(rule.id));
    const result = solveSection(input, 'section', { rules: fanRules });
    expect(result.status, JSON.stringify('stats' in result ? result.stats : {})).toBe('proved');
    if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
    expect(radEq(result.squaredArea, expected)).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
    expect(result.proof.applications.filter((a) => a.rule === 'area.equilateral')).toHaveLength(1);
    expect(result.proof.applications.some((a) => a.rule === 'area.heron')).toBe(false);
    const centre = result.proof.applications.find((a) => a.binding.kind === 'regular.centre')!;
    expect(centre).toBeDefined();
    expect(result.proof.applications.some((a) => a.rule === 'area.regular-fan')).toBe(true);
    const trace = sectionTraceProofCertificate(result.snapshot, result.proof)!;
    expect(trace.events.filter((event) => event.application === trace.boundaryApplication)).toHaveLength(6);
    expect(
      replay(result.snapshot, result.candidate, result.store, fanRules, { auxiliaries: 8, goalCorners: 3 }, SECTION_AUTHORITY, {
        context: result.proof.context,
        goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context),
      }).ok,
    ).toBe(true);
    const fan = result.proof.applications.find((a) => a.binding.kind === 'area.regular-fan')!;
    if (fan.binding.kind !== 'area.regular-fan') throw Error('Central fan expected');
    const fanPremises = fan.premises.map((port) => result.store[port.app].outputs[port.output]);
    expect(fanPremises.map((claim) => claim.kind)).toEqual(['regular-polygon', 'polygon-centre', 'triangle-area-sq']);
    const fanRule = fanRules.find((rule) => rule.id === fan.rule)!;
    for (let missing = 0; missing < fanPremises.length; missing++)
      expect(
        fanRule.check(
          result.snapshot,
          fan.binding,
          fanPremises.filter((_, index) => index !== missing),
        ),
      ).toBeNull();
    // Six sixty-degree central angles are mathematical evidence, independently of which regularity theorem wins.
    const centralAngle = fanRules.find((rule) => rule.id === 'regular.central-angle')!;
    const regularity = fan.premises.slice(0, 2);
    const quarter = radDiv(radFromInt(1), radFromInt(4))!;
    for (let at = 0; at < 6; at++) {
      const binding = {
        kind: 'regular.central-angle' as const,
        cycle: fan.binding.cycle,
        centre: fan.binding.centre,
        first: fan.binding.cycle[at],
        second: fan.binding.cycle[(at + 1) % 6],
      };
      const checked = centralAngle.check(result.snapshot, binding, fanPremises.slice(0, 2));
      expect(checked).not.toBeNull();
      if (!checked) throw Error('Original central-angle theorem refused a fan sector');
      const sector = application(result.snapshot, binding, regularity, checked.outputs, checked.introduces);
      const store: Record<string, Application> = { ...result.store, [sector.id]: sector };
      const used = new Set<string>();
      const visit = (port: EvidenceRef) => {
        if (used.has(port.app)) return;
        used.add(port.app);
        store[port.app].premises.forEach(visit);
      };
      const root = ref(sector);
      visit(root);
      // The sector is a fragment of the proof, not a section answer: it is replayed as a fragment, which needs no goal policy.
      const fresh = replayFragmentProgram(
        result.snapshot,
        [root],
        [...used],
        store,
        fanRules,
        { auxiliaries: 8, goalCorners: 3 },
        SECTION_AUTHORITY,
        result.proof.context,
      );
      expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
      expect(sector.outputs[0]).toMatchObject({ kind: 'angle', value: { cosSign: 1 } });
      const claim = sector.outputs[0];
      if (claim.kind !== 'angle') throw Error('Central angle expected');
      expect(radEq(claim.value.cosSquared, quarter)).toBe(true);
    }
    const centrePosition = result.proof.points[fan.binding.centre];
    const ownedStep = Object.entries(result.rendered.diagnostics).find(([, apps]) => apps.includes(fan.id))![0];
    const step = result.rendered.steps.find((step) => step.id === ownedStep)!;
    expect(
      step.cues.filter((cue) => cue.kind === 'segment' && (vEq(cue.from, centrePosition) || vEq(cue.to, centrePosition))),
    ).toHaveLength(6);
    const triangle = result.proof.applications.find((app) => app.rule === 'area.equilateral')!;
    const triangleStep = Object.entries(result.rendered.diagnostics).find(([, apps]) => apps.includes(triangle.id))![0];
    const calculation = result.rendered.steps.find((step) => step.id === triangleStep)!;
    // The school arithmetic states the equilateral area as (sqrt 3 * a^2) : 4, the number before what it multiplies.
    expect(calculation.lines.join(' ')).toMatch(/\\left\(\\sqrt\{?3\}?\\cdot .+\\right\):4/);
  });
});

function expectSegmentCue(step: SolutionStep, points: Readonly<Record<string, V3>>, a: string, b: string) {
  expect(
    step.cues.some(
      (cue) =>
        cue.kind === 'segment' &&
        cue.label &&
        ((vEq(cue.from, points[a]) && vEq(cue.to, points[b])) || (vEq(cue.from, points[b]) && vEq(cue.to, points[a]))),
    ),
  ).toBe(true);
}

const hexagonalPrism = LIBRARY.find(({ id }) => id === 'supplement1-hexprism-a1b1d')!;
const midlevelRule = 'section.hexagonal-prism-midlevel';

it.each(['ru', 'en'] as const)('publishes one checked half-height trace in %s', (locale) => {
  setAppLocale(locale);
  const builtIn = locale === 'ru';
  const alternate = {
    ...hexagonalPrism,
    template: { ...hexagonalPrism.template, params: { ...hexagonalPrism.template.params, a: '3', h: '4' } },
    slots: { plane: ['E', 'B1', 'A1'] },
  };
  const loaded = loadLibraryTask(alternate);
  if (!loaded.ok) throw Error(loaded.error);
  const source = builtIn
    ? libraryInput(hexagonalPrism).input
    : assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots });
  const input = { ...source, method: 'traces' as const };
  const result = solve('section', input);
  if (!result.ok) throw Error(result.error);
  if (builtIn) {
    expect(result.solution.answerTex).toBe(hexagonalPrism.expected);
    expect(result.solution.steps.length).toBeLessThanOrEqual(7);
  } else {
    expect(result.solution.steps.length).toBeLessThanOrEqual(8);
  }
  expect(result.solution.argument).toBe('school');

  if (result.diagnostics?.kind !== 'semantic-proof' || !result.diagnostics.snapshot) throw Error('Missing checked prism argument');
  const { blocks, derivation, proof, snapshot } = result.diagnostics;
  expect(derivation?.gaps).toEqual([]);
  const applications = new Map(proof.applications.map((app) => [app.id, app]));
  const answer = applications.get(proof.root.app)!.outputs[proof.root.output];
  const squaredArea = builtIn ? radFromInt(189) : radDiv(radFromInt(3483), radFromInt(4))!;
  if (answer.kind !== 'section-area-sq') throw Error('Missing section area');
  expect(radEq(answer.value, squaredArea)).toBe(true);

  const cut = proof.applications.find(({ rule }) => rule === midlevelRule);
  if (cut?.binding.kind !== midlevelRule) throw Error('Missing checked half-height trace');
  const {
    base: [a, , c, , e, f],
    upper: [aTop, cTop, fTop],
    midpoints: [middle, p, q],
  } = cut.binding;
  const half = radDiv(radFromInt(1), radFromInt(2))!;
  expect(answer.cycle).toEqual(expect.arrayContaining([p, q]));
  expect(answer.cycle).not.toContain(middle);
  const trace = result.solution.steps.find(({ id }) => blocks[id]?.includes(cut.id));
  if (!trace) throw Error('Missing half-height trace step');
  expect(trace.title).toMatch(builtIn ? /след на полувысоте/i : /half[- ]height/i);
  if (!trace.view?.trueShape) throw Error('Missing the face-on view of the projected trace');
  expect(vEq(trace.view.plane.through, proof.points[a])).toBe(true);
  for (const [start, end] of [
    [c, f],
    [a, e],
  ])
    expect(radIsZero(vDot(trace.view.direction, vSub(proof.points[end], proof.points[start])))).toBe(true);
  expect(radIsZero(vDot(trace.view.direction, vSub(proof.points[aTop], proof.points[a])))).toBe(false);
  for (const [point, [start, end]] of [
    [middle, [aTop, e]],
    [p, [c, cTop]],
    [q, [f, fTop]],
  ] as const) {
    expect(vEq(proof.points[point], vScale(vAdd(proof.points[start], proof.points[end]), half))).toBe(true);
    expect(proof.applications.some(({ rule, introduces }) => rule === 'construction.midpoint' && introduces.includes(point))).toBe(true);
    expectSegmentCue(trace, proof.points, start, end);
  }
  expectSegmentCue(trace, proof.points, c, f);
  expectSegmentCue(trace, proof.points, p, q);
  const strip = proof.applications.some(({ rule }) => rule === 'section.area-trapezoid-strip');
  if (builtIn) expect(strip).toBe(true);
  if (strip) {
    expect(
      proof.applications.some(
        ({ binding }) => binding.kind === 'regular.hexagon-diameter' && binding.diameter.includes(c) && binding.diameter.includes(f),
      ),
    ).toBe(true);
    const traceOwners = blocks[trace.id] ?? [];
    for (const mark of [middle, p, q])
      expect(traceOwners).toContain(proof.applications.find(({ introduces }) => introduces.includes(mark))?.id);
    const contour = proof.applications.find(({ rule }) => rule === 'section.boundary');
    const perpendicular = proof.applications.find(({ rule }) => rule === 'perpendicular.three');
    const stageOf = (id: string | undefined) => result.solution.steps.findIndex((step) => id && blocks[step.id]?.includes(id));
    const constructed = result.solution.steps.indexOf(trace);
    expect(stageOf(contour?.id)).toBeGreaterThan(constructed);
    expect(stageOf(perpendicular?.id)).toBeGreaterThan(stageOf(contour?.id));
    const boundary = result.solution.steps[stageOf(contour?.id)];
    const shownCycle = boundary.lines
      .find((row) => row.includes('\\cap'))
      ?.split('=')
      .at(-1);
    expect(shownCycle).toBeTruthy();
    expect(result.solution.steps.some(({ lines }) => lines.some((row) => row.startsWith(`${shownCycle}=`) && row.includes('\\cup')))).toBe(
      true,
    );
    expect(result.solution.steps.at(-1)?.lines.at(-1)?.startsWith(`S_{${shownCycle}}=`)).toBe(true);
  }
  expect(proof.applications.some(({ rule }) => rule === 'regular.transversal-division')).toBe(false);

  const checker = SECTION_RULES.find(({ id }) => id === midlevelRule)!;
  const premises = cut.premises.map(({ app, output }) => applications.get(app)!.outputs[output]);
  expect(checker.check(snapshot, cut.binding, premises)).not.toBeNull();
  for (let missing = 0; missing < premises.length; missing++) {
    expect(
      checker.check(
        snapshot,
        cut.binding,
        premises.filter((_, index) => index !== missing),
      ),
    ).toBeNull();
  }

  if (builtIn) {
    expect(result.solution.route).toEqual({ kind: 'traces', sections: [] });
    expect(result.solution.routeLabel).toBe('След на полувысоте');
    const saved = captureWalkthroughProgress(
      {
        revealed: result.solution.steps.length,
        revealedStage: 'full',
        activeStepId: trace.id,
        stepPlaneId: null,
        hideAnswer: true,
        walkthrough: 'card',
      },
      result.solution,
      { kind: 'ordinary' },
      result.diagnostics,
    );
    const selection = JSON.parse(JSON.stringify({ method: input.method, route: result.solution.route, progress: saved }));
    const reopened = solve('section', { ...structuredClone(input), method: selection.method, route: selection.route });
    if (!reopened.ok) throw Error(reopened.error);
    expect(reopened.solution.answerTex).toBe(result.solution.answerTex);
    expect(reopened.solution.route).toEqual(result.solution.route);
    expect(reopened.solution.routeLabel).toBe(result.solution.routeLabel);
    expect(restoreWalkthroughProgress(selection.progress, reopened.solution, reopened.diagnostics)).toMatchObject({
      status: 'ready',
      reveal: { activeStepId: trace.id, hideAnswer: true },
    });
  }
});

it('retains both exterior equilateral triangles and native edge projections as a checked alternative', () => {
  setAppLocale('ru');
  const input = { ...libraryInput(hexagonalPrism).input, method: 'traces' as const };
  const exteriorRules = SECTION_RULES.filter(({ id }) => id !== midlevelRule);
  const result = solveSection(input, 'section', { rules: exteriorRules });
  if (result.status !== 'proved') throw Error(result.status);
  expect(radEq(result.squaredArea, radFromInt(189))).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  const { diagnostics: blocks, steps } = result.rendered;
  const { proof } = result;
  const extensions = proof.applications.filter(({ binding }) => binding.kind === 'regular.transversal-division');
  expect(extensions).toHaveLength(2);
  for (const { id, binding } of extensions) {
    if (binding.kind !== 'regular.transversal-division') throw Error('Expected a signed placement');
    const exterior = hexagonSideExtensions(binding.cycle, binding.first, binding.second);
    if (!exterior) throw Error('Missing exterior triangle');
    const { near, other } = exterior;
    const step = steps.find(({ id: stepId }) => blocks[stepId]?.includes(id));
    if (!step) throw Error('Missing placement step');
    expect(step.note).toMatch(/равносторонний треугольник.*60°.*120°.*продолжениях/);
    for (const [a, b] of [
      [near, other],
      [near, binding.point],
      [other, binding.point],
    ]) {
      expectSegmentCue(step, proof.points, a, b);
    }
    for (const corner of [near, other]) {
      expect(step.cues.some((cue) => cue.kind === 'angle' && vEq(cue.at, proof.points[corner]))).toBe(true);
    }
  }
  expect(proof.applications.some(({ rule }) => rule === 'parallel.midpoint-transfer')).toBe(false);
  const footNormals = proof.applications.filter(({ binding }) => binding.kind === 'perpendicular.parallel-normal');
  expect(footNormals).toHaveLength(2);
  for (const { binding } of footNormals) {
    if (binding.kind !== 'perpendicular.parallel-normal') throw Error('Missing edge normal');
    expect(binding.line.some((point) => binding.normal.includes(point))).toBe(true);
  }
}, 30_000);
