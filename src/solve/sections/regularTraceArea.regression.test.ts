import { solveSection } from './solve';
import { vEq } from '../../math/vec3';
/** Public selection and the independent regular fan retain the same checked hexagon mathematics. */
import { describe, expect, it } from 'vitest';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay, replayFragmentProgram } from '../claim/replay';
import { application, ref } from '../claim/core.testSupport';
import type { Application, EvidenceRef } from '../claim/types';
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
