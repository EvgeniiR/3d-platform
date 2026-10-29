import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { auxiliaryId, applicationId, factKey, immutable, planeId } from '../claim/identity';
import { prepareAngle } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { renderAngleSolution } from '../angles/templates';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { finalizePresentation, retainedEvidence } from '../claim/presentationFinalize';
import { presentPublicSolution } from '../publicPresentation';
import { admitConstructionWorld } from '../planning/constructionRequests';
import type { Application, Claim, EvidenceRef, LineRef, RuleBinding } from '../claim/types';

/** Original-rule fixture isolates selected-program admission, independently of search normalization. */
export function repeatedCooutputAngle(extraArenaHelper = false) {
  const scene = templateScene('cube', { a: '6' });
  const input = {
    ...assembleSolveInput({ scene, slots: { plane1: ['A', 'B', 'C'], plane2: ['A', 'B1', 'C1'] } }),
    method: 'synthetic' as const,
  };
  const task = prepareAngle('angle-planes', input);
  if (task.status !== 'ready' || !task.incremental) throw Error('Missing generic midpoint projection source');
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'B1' },
    o = auxiliaryId(definition);
  const admitted = admitConstructionWorld(
    task.incremental.source,
    {
      [o]: { origin: 'auxiliary', definition, preferredName: 'O' },
      ...(extraArenaHelper
        ? {
            [auxiliaryId({ kind: 'midpoint', a: 'C', b: 'D' })]: {
              origin: 'auxiliary' as const,
              definition: { kind: 'midpoint' as const, a: 'C', b: 'D' },
              preferredName: 'K',
            },
          }
        : {}),
    },
    task.incremental.source.constructors!.limits,
  );
  if (!admitted.ok) throw Error(admitted.reason);
  const snapshot = admitted.snapshot,
    applications: Application[] = [];
  const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
  const orth = (first: LineRef, second: LineRef): Claim => ({ kind: 'orthogonal-directions', first, second });
  const inside = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
  const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: parseExact(value) });
  const division: Claim = { kind: 'division', point: o, a: 'A', b: 'B1', t: parseExact('1/2') };
  const evidence = (claim: Claim): EvidenceRef => {
    for (const app of applications) {
      const output = app.outputs.findIndex((known) => factKey(known) === factKey(claim));
      if (output >= 0) return { app: app.id, output, fact: factKey(app.outputs[output]) };
    }
    throw Error(`Missing fixture premise ${factKey(claim)}`);
  };
  const add = (binding: RuleBinding, premises: Claim[] = []) => {
    const rule = ANGLE_RULES.find((rule) => rule.id === binding.kind)!;
    const checked = rule.check(snapshot, binding, premises);
    if (!checked) throw Error(`Refused fixture theorem ${binding.kind}`);
    const payload = {
      snapshot: snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding,
      premises: premises.map(evidence),
      ...checked,
    };
    const app = immutable({ ...payload, id: applicationId(payload) });
    applications.push(app);
    return app;
  };
  for (const source of Object.keys(snapshot.sources)) add({ kind: 'source.admit', source });
  add({ kind: 'definition.box', source: 'figure' });
  add({ kind: 'construction.midpoint', point: o, a: 'A', b: 'B1' });
  const square = ['A', 'B', 'B1', 'A1'] as const;
  add({ kind: 'square.centre', square, centre: o }, [{ kind: 'square', cycle: square }, division]);
  add({ kind: 'square.diagonals', square, centre: o }, [
    { kind: 'square', cycle: square },
    { kind: 'centre', square, point: o },
  ]);
  for (const point of ['A', 'B1']) add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'B1'] } });
  add({ kind: 'incidence.affine', point: o, carrier: { kind: 'line', line: ['A', 'B1'] } }, [
    division,
    on('A', ['A', 'B1']),
    on('B1', ['A', 'B1']),
  ]);
  add({ kind: 'incidence.definition', point: o, carrier: { kind: 'line', line: ['A', o] } }, [division]);
  add({ kind: 'parallel.on-line', first: ['A', o], second: ['A', 'B1'] }, [on('A', ['A', 'B1']), on(o, ['A', 'B1'])]);
  const parallel: Claim = { kind: 'parallel-directions', first: ['A', o], second: ['A', 'B1'] };
  add({ kind: 'parallel.perpendicular-transfer', normal: ['B', o], first: ['A', o], second: ['A', 'B1'] }, [
    parallel,
    orth(['A', o], ['B', o]),
  ]);
  add({ kind: 'projection.foot-line', point: 'B', line: ['A', 'B1'], foot: o }, [on(o, ['A', 'B1']), orth(['B', o], ['A', 'B1'])]);
  add({ kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A1', 'B1'] }, [
    { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['A1', 'B1'] },
    length('A', 'B', '36'),
  ]);
  add({ kind: 'metric.equal-segment', first: ['A', 'A1'], second: ['B', 'B1'] }, [
    { kind: 'equal-directed-segments', first: ['A', 'A1'], second: ['B', 'B1'] },
    length('A', 'A1', '36'),
  ]);
  add({ kind: 'metric.pythagoras', at: 'A1', a: 'A', b: 'B1' }, [
    orth(['A', 'A1'], ['A1', 'B1']),
    length('A', 'A1', '36'),
    length('A1', 'B1', '36'),
  ]);
  add({ kind: 'metric.foot-line-lengths', point: 'B', a: 'A', b: 'B1', foot: o }, [
    { kind: 'foot-line', point: 'B', line: ['A', 'B1'], foot: o },
    length('A', 'B1', '72'),
    length('A', 'B', '36'),
    length('B', 'B1', '36'),
  ]);
  add({ kind: 'angle.right-ratio', at: 'A', a: 'B', b: o, right: o }, [
    orth(['A', o], ['B', o]),
    length('B', o, '18'),
    length('A', 'B', '36'),
  ]);
  const first = planeId(['A', 'B', 'C']),
    second = planeId(['A', 'B1', 'C1']),
    side = planeId(['A', 'B', 'B1']);
  for (const point of ['A', 'D']) add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', 'D'] } });
  for (const point of ['A', 'B1']) add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: second } });
  add({ kind: 'incidence.affine', point: o, carrier: { kind: 'plane', plane: second } }, [
    division,
    inside('A', second),
    inside('B1', second),
  ]);
  for (const point of ['B1', 'C1']) add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: second } });
  add({ kind: 'incidence.line-in-plane', line: ['B1', 'C1'], plane: second }, [inside('B1', second), inside('C1', second)]);
  add({ kind: 'section.direction-contained', line: ['B1', 'C1'], plane: second }, [
    { kind: 'line-in-plane', line: ['B1', 'C1'], plane: second },
  ]);
  add({ kind: 'section.parallel-membership', point: 'D', through: 'A', direction: ['B1', 'C1'], plane: second }, [
    inside('A', second),
    { kind: 'parallel-directions', first: ['A', 'D'], second: ['B1', 'C1'] },
    { kind: 'direction-in-plane', line: ['B1', 'C1'], plane: second },
  ]);
  for (const point of ['A', 'B1']) add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: side } });
  add({ kind: 'incidence.line-in-plane', line: ['A', 'B1'], plane: side }, [inside('A', side), inside('B1', side)]);
  add({ kind: 'perpendicular.plane-direction', normal: ['A', 'D'], line: ['A', 'B1'], plane: side }, [
    { kind: 'line-perp-plane', line: ['A', 'D'], plane: side },
    { kind: 'line-in-plane', line: ['A', 'B1'], plane: side },
  ]);
  add({ kind: 'parallel.perpendicular-transfer', normal: ['A', 'D'], first: ['A', 'B1'], second: ['A', o] }, [
    parallel,
    orth(['A', 'D'], ['A', 'B1']),
  ]);
  add({ kind: 'angle.linear-dihedral', edge: ['A', 'D'], first: 'B', second: o, firstFoot: 'A', secondFoot: 'A', translated: o }, [
    on('A', ['A', 'D']),
    orth(['A', 'B'], ['A', 'D']),
    on('A', ['A', 'D']),
    orth(['A', o], ['A', 'D']),
    { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'B', second: o }, value: { cosSquared: parseExact('1/2'), cosSign: 1 } },
  ]);
  for (const point of ['A', 'B', 'C']) add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: first } });
  add({ kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: first }, [inside('A', first), inside('B', first)]);
  add({ kind: 'section.direction-contained', line: ['A', 'B'], plane: first }, [{ kind: 'line-in-plane', line: ['A', 'B'], plane: first }]);
  add({ kind: 'section.parallel-membership', point: 'D', through: 'C', direction: ['A', 'B'], plane: first }, [
    inside('C', first),
    { kind: 'parallel-directions', first: ['C', 'D'], second: ['A', 'B'] },
    { kind: 'direction-in-plane', line: ['A', 'B'], plane: first },
  ]);
  const root = add({ kind: 'angle.planes', first, second, edge: ['A', 'D'], firstSide: 'B', secondSide: o }, [
    inside('A', first),
    inside('D', first),
    inside('A', second),
    inside('D', second),
    inside('B', first),
    inside(o, second),
    {
      kind: 'angle',
      target: { kind: 'dihedral', edge: ['A', 'D'], first: 'B', second: o },
      value: { cosSquared: parseExact('1/2'), cosSign: 1 },
    },
  ]);
  const store = Object.fromEntries(applications.map((app) => [app.id, app])),
    used = new Set<string>();
  const visit = (id: string) => {
    if (used.has(id)) return;
    used.add(id);
    store[id].premises.forEach((premise) => visit(premise.app));
  };
  visit(root.id);
  const candidate = { root: { app: root.id, output: 0, fact: factKey(root.outputs[0]) }, applications: [...used] };
  const checked = replayOrdinaryAcyclicProgram(snapshot, candidate, store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
    context: task.context,
    goalPolicy: angleMethodPolicy(snapshot, task.question, 'geometry'),
  });
  if (!checked.ok) throw Error(checked.error);
  const printed = finalizePresentation(renderAngleSolution(snapshot, checked.proof, ANGLE_RULES, task.question), checked.proof, snapshot);
  const solution = presentPublicSolution('angle-planes', input, printed.solution, true, true);
  return {
    input,
    published: {
      ok: true as const,
      solution,
      diagnostics: retainedEvidence(checked.proof, printed.rendered, snapshot, printed.derivation),
    },
  };
}
