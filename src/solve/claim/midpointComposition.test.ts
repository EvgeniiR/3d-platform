import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { MEASURE_RULES } from '../measures/registry';
import { measureGoalPolicy } from '../measures/solve';
import { renderMeasureSolution } from '../measures/templates';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { application, candidate, ref } from './core.testSupport';
import { auxiliaryId, canonicalLine, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { auditPublishedSolution, finalizePresentation, retainedEvidence } from './presentationFinalize';
import { replayOrdinaryAcyclicProgram } from './replay';
import type { Application, Claim, EvidenceRef, LineRef, RuleBinding } from './types';

afterEach(() => setAppLocale('ru'));

it.each(['1', '2/3'])('checks a shared midpoint composition in a six-edge tetrahedron at scale %s', (scale) => {
  const scene = templateScene('general-tetrahedron', {
    baseMode: 'six-edges',
    a: `3*(${scale})`,
    b: `4*(${scale})`,
    c: `5*(${scale})`,
    d: `12*(${scale})`,
    e: `sqrt(153)*(${scale})`,
    f: `sqrt(160)*(${scale})`,
  });
  scene.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'D' } },
  );
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'C' };
  const P = auxiliaryId(definition);
  const snapshot = createFigureSnapshot(
    scene,
    ['M', 'N'],
    { base: { triple: ['A', 'B', 'C'] } },
    {
      [P]: { origin: 'auxiliary', definition, preferredName: 'P' },
    },
  );
  if (!snapshot) throw Error('Missing original six-edge source');
  const apps: Application[] = [];
  const add = (binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const rule = MEASURE_RULES.find((rule) => rule.id === binding.kind)!;
    const claims = premises.map((port) => apps.find((application) => application.id === port.app)!.outputs[port.output]);
    const checked = rule.check(snapshot, binding, claims);
    if (!checked) throw Error(`Original theorem rejected ${binding.kind}`);
    const result = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(result);
    return result;
  };
  const sources = new Map<string, Application>();
  const given = (key: string) => {
    const known = sources.get(key);
    if (known) return ref(known);
    const checked = add({ kind: 'source.admit', source: key });
    sources.set(key, checked);
    return ref(checked);
  };
  const length = (a: string, b: string) => {
    const key = Object.keys(snapshot.sources).find((key) => {
      const claim = snapshot.sources[key].claim;
      return claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine([a, b]));
    });
    if (!key) throw Error('Missing original edge length');
    return given(key);
  };
  const member = new Map(
    ['A', 'B', 'C'].map((point) => [point, ref(add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'base' } }))]),
  );
  const contained = (line: LineRef) =>
    ref(
      add(
        { kind: 'incidence.line-in-plane', line, plane: 'base' },
        line.map((point) => member.get(point)!),
      ),
    );
  const normal = ['A', 'D'] as const;
  const first = ['A', 'B'] as const,
    second = ['A', 'C'] as const;
  const orthogonal = [first, second].map((line) =>
    ref(
      add({ kind: 'metric.pythagoras-converse', at: 'A', a: 'D', b: line[1] }, [
        length('A', 'D'),
        length(line[0], line[1]),
        length('D', line[1]),
      ]),
    ),
  );
  const on = (line: LineRef) => ref(add({ kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line } }));
  const criterion = add({ kind: 'perpendicular.two-directions', line: normal, first, second, plane: 'base', intersection: 'A' }, [
    ...orthogonal,
    contained(first),
    contained(second),
    on(first),
    on(second),
  ]);
  const cross = add({ kind: 'perpendicular.plane-direction', normal, line: ['B', 'C'], plane: 'base' }, [
    ref(criterion),
    contained(['B', 'C']),
  ]);
  const midpoint = add({ kind: 'construction.midpoint', point: P, a: 'A', b: 'C' });
  const port = (app: Application, kind: Claim['kind']) =>
    ref(
      app,
      app.outputs.findIndex((claim) => claim.kind === kind),
    );
  const MP = add({ kind: 'similarity.parallel-division', vertex: 'A', first: 'B', second: 'C', point: 'M', image: P }, [
    given('definition.M'),
    port(midpoint, 'division'),
    length('B', 'C'),
  ]);
  const PN = add({ kind: 'similarity.parallel-division', vertex: 'C', first: 'A', second: 'D', point: P, image: 'N' }, [
    port(midpoint, 'division'),
    given('definition.N'),
    length('A', 'D'),
  ]);
  const transferred = add({ kind: 'parallel.perpendicular-transfer', first: normal, second: [P, 'N'], normal: ['B', 'C'] }, [
    port(PN, 'parallel-directions'),
    ref(cross),
  ]);
  const right = add({ kind: 'parallel.perpendicular-transfer', first: ['B', 'C'], second: ['M', P], normal: [P, 'N'] }, [
    port(MP, 'parallel-directions'),
    ref(transferred),
  ]);
  const root = add({ kind: 'metric.pythagoras', at: P, a: 'M', b: 'N' }, [ref(right), port(MP, 'length-sq'), port(PN, 'length-sq')]);
  const graph = candidate(apps, root);
  const question = { kind: 'segment-length' as const, segment: ['M', 'N'] as const };
  const checked = replayOrdinaryAcyclicProgram(snapshot, graph.candidate, graph.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
    context: PILOT_PROOF_CONTEXT,
    goalPolicy: measureGoalPolicy(snapshot, question),
  });
  if (!checked.ok) throw Error(checked.error);
  const answer = root.outputs[0];
  expect(answer.kind === 'length-sq' && radEq(answer.value, radSquare(radMul(parseExact('13/2'), parseExact(scale))))).toBe(true);
  expect(checked.proof.applications.filter((app) => app.introduces.includes(P))).toHaveLength(1);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const printed = finalizePresentation(renderMeasureSolution(snapshot, checked.proof, MEASURE_RULES, question), checked.proof, snapshot);
    expect(auditPublishedSolution(printed.solution, retainedEvidence(checked.proof, printed.rendered, snapshot)).gaps).toEqual([]);
  }
  const missing = { ...graph.store };
  delete missing[midpoint.id];
  expect(
    replayOrdinaryAcyclicProgram(snapshot, graph.candidate, missing, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
      goalPolicy: measureGoalPolicy(snapshot, question),
    }).ok,
  ).toBe(false);
});
