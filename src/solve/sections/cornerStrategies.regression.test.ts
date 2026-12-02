/** Native-role sweeps exercise the common source agenda and original boundary replay. */
import { describe, expect, it } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { applicationCost } from '../claim/policy';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { checkedSectionBoundary } from './boundary.testSupport';
import { sectionConstructionGoalPolicy, sectionGoalPolicy } from './goalPolicy';
import { prepareOrdinarySection } from './ordinary';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';
import { sectionBase, sectionInput } from './prepare.testSupport';
import { sectionTraceProofCertificate } from './traceCertificate';

function checkStructuralPremises(checked: ReturnType<typeof checkedSectionBoundary>) {
  const critical = new Set([
    'section.boundary',
    'section.thales',
    'section.thales-converse',
    'section.thales-nonparallel',
    'section.triangle-scale',
    'section.division-solve',
    'section.parallelogram-bimedian',
  ]);
  for (const app of checked.proof.applications) {
    if (!critical.has(app.rule)) continue;
    const rule = checked.rules.find((rule) => rule.id === app.rule)!;
    const premises = app.premises.map((port) => checked.store[port.app].outputs[port.output]);
    expect(stableKey(rule.check(checked.snapshot, app.binding, premises)?.outputs), app.rule).toBe(stableKey(app.outputs));
    for (let index = 0; index < premises.length; index++)
      expect(
        stableKey(
          rule.check(
            checked.snapshot,
            app.binding,
            premises.filter((_claim, at) => at !== index),
          )?.outputs,
        ),
        `${app.rule} missing port ${index}`,
      ).not.toBe(stableKey(app.outputs));
  }
}
function replayWithCaps(checked: ReturnType<typeof checkedSectionBoundary>, auxiliaries: number, goalCorners: number) {
  return replay(
    checked.snapshot,
    checked.candidate,
    checked.store,
    checked.rules,
    { ...checked.limits, auxiliaries, goalCorners },
    SECTION_AUTHORITY,
    { context: checked.context, goalPolicy: sectionConstructionGoalPolicy(checked.snapshot, checked.context) },
  );
}

describe('shared headline section boundary construction', () => {
  it('replays five charged corners and the complete six-face boundary from original source authority', () => {
    const checked = checkedSectionBoundary({ ...sectionInput(), chapter: 'polyhedra' });
    const { proof, snapshot } = checked;
    const corners = snapshot.section!.goalCorners;
    expect(corners).toHaveLength(5);
    expect(proof.applications.flatMap((app) => app.introduces).sort()).toEqual(corners.map((role) => role.point).sort());
    const certificate = sectionTraceProofCertificate(snapshot, proof)!;
    expect(certificate).not.toBeNull();
    expect(certificate.events.filter((event) => event.application === certificate.boundaryApplication)).toHaveLength(6);
    expect(certificate.context).toEqual(checked.context);
    expect(sectionGoalPolicy(snapshot, checked.context).accept(snapshot, proof)).toBe(false);
    expect(replayWithCaps(checked, 0, 4).ok).toBe(false);
    expect(proof.cost).toBe(
      proof.applications.reduce(
        (sum, app) =>
          sum +
          applicationCost(
            checked.rules.find((rule) => rule.id === app.rule)!,
            app,
            checked.context,
          ),
        0,
      ),
    );
    expect(
      proof.applications
        .filter((app) => app.introduces.length)
        .reduce(
          (sum, app) =>
            sum +
            applicationCost(
              checked.rules.find((rule) => rule.id === app.rule)!,
              app,
              checked.context,
            ),
          0,
        ),
    ).toBe(10);
    const ordinary = proof.applications.find((app) => !app.outputs.some((claim) => claim.kind === 'section-boundary'))!;
    expect(
      sectionTraceProofCertificate(snapshot, { ...proof, root: { app: ordinary.id, output: 0, fact: factKey(ordinary.outputs[0]) } }),
    ).toBeNull();
    expect(proof.applications.some((app) => /^(metric|area)\./.test(app.rule))).toBe(false);
    checkStructuralPremises(checked);
  });
  it(
    'replays the native orbit with reversed source carriers and exact scales',
    async () => {
      const input = sectionInput(),
        figure = sectionBase(input).figure!;
      if (figure.kind !== 'box') throw Error('Expected cube');
      const faces = sectionNativeFaces(figure);
      const neighbors = (point: string) =>
        new Set(faces.flatMap((face) => face.flatMap((p, at) => (p === point ? [face[(at + 1) % 4], face[(at + 3) % 4]] : []))));
      let count = 0,
        checkedCount = 0;
      for (const [faceIndex, face] of faces.entries())
        for (let start = 0; start < 4; start++)
          for (const step of [1, -1]) {
            count++;
            if (!DEEP && start !== (faceIndex + (step === 1 ? 0 : 2)) % 4) continue;
            await yieldSweep();
            const [A, B, C] = [0, 1, 2].map((at) => face[(start + step * at + 4) % 4]);
            const A1 = [...neighbors(A)].find((point) => !face.includes(point))!;
            const C1 = [...neighbors(C)].find((point) => !face.includes(point))!;
            const scene = structuredClone(input.scene!);
            scene.points.find((point) => point.id === 'K')!.def = { kind: 'on-line', a: A1, b: A, t: '2/3' };
            const checked = checkedSectionBoundary({
              ...assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', C1, B, A1] } } }),
              method: 'traces',
              chapter: 'polyhedra',
            });
            expect(checked.snapshot.section!.goalCorners).toHaveLength(5);
            expect(SECTION_AUTHORITY.validate(checked.snapshot)).toBe(true);
            expect(sectionTraceProofCertificate(checked.snapshot, checked.proof)?.context.method).toBe('traces');
            expect(checked.proof.applications.some((app) => app.rule === 'construction.foot-line')).toBe(false);
            checkedCount++;
          }
      expect(count).toBe(48);
      expect(checkedCount).toBe(sweepSize(12, 48));
      for (const [t, size] of [
        ['1/2', '1'],
        ['3/4', 'sqrt(2)'],
        ['sqrt(2)/2', '2'],
      ]) {
        const checked = checkedSectionBoundary({ ...sectionInput('cube', t, size), chapter: 'polyhedra' });
        const capability = sectionCapability(checked.snapshot)!;
        if (capability.family !== 'cube-parallel-triangle') throw Error('Expected native cube roles');
        const roles = capability.roles;
        const claims = new Set(checked.proof.applications.flatMap((app) => app.outputs.map(factKey)));
        for (const [a, b, share] of [
          [roles.A, roles.B, q(t)],
          [roles.B, roles.C, radSub(RAD_ONE, q(t))],
          [roles.C, roles.C1, q(t)],
          [roles.D1, roles.C1, q(t)],
          [roles.A1, roles.D1, radSub(RAD_ONE, q(t))],
        ] as const) {
          const point = checked.snapshot.section!.goalCorners.find((role) => role.edge.includes(a) && role.edge.includes(b))!.point;
          expect(claims.has(factKey({ kind: 'division', point, a, b, t: share }))).toBe(true);
        }
      }
    },
    sweepSize(120_000, 360_000),
  );
  it.each([
    { a: '2', b: '2', c: '2' },
    { a: '2', b: '3', c: '2' },
  ])('constructs the same native face cut in a box with dimensions $a/$b/$c', (dimensions) => {
    const scene = templateScene('box', dimensions);
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/3' } });
    const checked = checkedSectionBoundary(
      assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] } } }),
    );
    expect(checked.snapshot.section!.goalCorners).toHaveLength(5);
  });
  it('admits a contact at the end of the edge, refuses the others and an unselected retained route', () => {
    // K = A is identified with the vertex A: the plane through A parallel to A1BC1 cuts the triangle ACD1 of side 6*sqrt(2).
    const contact = solveSection(sectionInput('cube', '0'), 'section');
    expect(contact.status).toBe('proved');
    if (contact.status !== 'proved' || contact.kind !== 'section') throw Error('Expected the triangle ACD1');
    expect(radEq(contact.squaredArea, q('972'))).toBe(true);
    expect(contact.derivation.gaps).toEqual([]);
    expect(
      replay(contact.snapshot, contact.candidate, contact.store, SECTION_RULES, { auxiliaries: 8, goalCorners: 3 }, SECTION_AUTHORITY, {
        context: contact.proof.context,
        goalPolicy: sectionGoalPolicy(contact.snapshot, contact.proof.context),
      }).ok,
    ).toBe(true);
    // K = A1 repeats a reference point of the plane; the exterior shares lie off the edge.
    for (const t of ['-1', '1', '2']) expect(prepareSectionSource(sectionInput('cube', t), 'section').status).not.toBe('ready');
    // The shared source ignores a retained route; the ordinary preparation, which carries the proof, refuses it.
    expect(prepareOrdinarySection({ ...sectionInput(), route: { kind: 'traces', sections: [] } }, 'section').status).not.toBe('ready');
  });
  it('replays the pyramid midpoint-diagonal boundary within the original auxiliary and corner allowances', () => {
    const checked = checkedSectionBoundary({ ...sectionInput('pyramid'), chapter: 'polyhedra' });
    const { proof, snapshot } = checked;
    expect(snapshot.section!.goalCorners).toHaveLength(2);
    const introduced = proof.applications.flatMap((app) => app.introduces);
    expect(introduced.filter((point) => !snapshot.section!.goalCorners.some((role) => role.point === point)).length).toBeLessThanOrEqual(3);
    expect(replayWithCaps(checked, 3, 1).ok).toBe(false);
    const ordinaryCount = introduced.length - 2;
    expect(replayWithCaps(checked, ordinaryCount - 1, 2).ok).toBe(false);
    const capability = sectionCapability(snapshot)!;
    if (capability.family !== 'pyramid-midpoint-diagonal') throw Error('Expected pyramid');
    const claims = new Set(proof.applications.flatMap((app) => app.outputs.map(factKey)));
    for (const [vertex, share] of [
      [capability.roles.A, '1/3'],
      [capability.roles.D, '1/2'],
    ]) {
      const point = snapshot.section!.goalCorners.find((role) => role.edge.includes(vertex))!.point;
      expect(claims.has(factKey({ kind: 'division', point, a: capability.roles.S, b: vertex, t: q(share) }))).toBe(true);
    }
    expect(proof.applications.some((app) => /^(metric|area)\./.test(app.rule))).toBe(false);
    expect(sectionGoalPolicy(snapshot, checked.context).accept(snapshot, proof)).toBe(false);
    checkStructuralPremises(checked);
  });
  it.each(Array.from({ length: 9 }, (_unused, index) => index).filter((index) => DEEP || [0, 5, 8].includes(index)))(
    'replays pyramid native midpoint-diagonal orbit %i with explicit trace context',
    (index) => {
      const ring = ['A', 'B', 'C', 'D'],
        at = index % 4,
        step = index < 4 ? 1 : -1;
      const midpoint = index === 8 ? '0' : 'M',
        B = ring[at],
        C = ring[(at + step + 4) % 4],
        D = ring[(at + 2) % 4];
      const scene = templateScene('pyramid', { a: index % 2 ? 'sqrt(2)' : '2', h: index % 2 ? '3/2' : '5', n: '4' });
      scene.points.push({ id: midpoint, name: 'Authored midpoint', role: 'aux', def: { kind: 'midpoint', a: B, b: 'S' } });
      const checked = checkedSectionBoundary({
        ...assembleSolveInput({ scene, slots: { plane: { form: 'parallel-line', refs: [C, midpoint, D, B] } } }),
        chapter: 'polyhedra',
        method: 'traces',
      });
      expect(checked.snapshot.section!.goalCorners).toHaveLength(2);
      expect(checked.proof.applications.flatMap((app) => app.introduces).length).toBeLessThanOrEqual(5);
      expect(sectionTraceProofCertificate(checked.snapshot, checked.proof)?.context).toEqual(checked.context);
    },
  );
});
