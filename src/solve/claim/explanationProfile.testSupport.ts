/** Reusable fixed primitive certificates for the opt-in profile; no inference search. */
import { templateScene } from '../../test/scenes';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot } from '../rules/figureSources';
import { metricPythagorasConverse } from '../rules/elementaryMetric';
import { incidenceDefinition, incidenceLineInPlane, perpendicularTwoDirections } from '../rules/pilotIncidence';
import { distancePerpendicular, metricPythagoras } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { application, candidate, ref } from './core.testSupport';
import { admitExplanationProfile, type ExplanationProfileRequest } from './explanationProfile';
import { factKey } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import type { Application, EvidenceRef, LineRef, ProofSnapshot, RuleBinding, RuleSpec } from './types';

interface FixtureOptions {
  mode?: 'scalar' | 'distance';
  a?: number;
  b?: number;
  c?: number;
  reverse?: boolean;
  swap?: boolean;
  rename?: boolean;
  name?: string;
  extraGiven?: boolean;
  planes?: ProofSnapshot['planes'];
}
/** Original native sources and ordinary primitive checks; no search or invented source theorem. */
export function explanationProfileRequestFixture({
  mode = 'distance',
  a = 3,
  b = 4,
  c = 12,
  reverse = false,
  swap = false,
  rename = false,
  name,
  extraGiven = false,
  planes = {},
}: FixtureOptions = {}) {
  const scene =
    mode === 'scalar'
      ? templateScene('box', { a: String(a), b: String(b), c: String(c) })
      : templateScene('general-tetrahedron', {
          baseMode: 'six-edges',
          a: String(a),
          b: String(b),
          c: `sqrt(${a * a + b * b})`,
          d: String(c),
          e: `sqrt(${a * a + c * c})`,
          f: `sqrt(${b * b + c * c})`,
        });
  if (rename)
    scene.points.forEach((p, i) => {
      p.name = ['K', 'L', 'M', 'N', 'K1', 'L1', 'M1', 'N1'][i];
    });
  if (name) scene.points.find((point) => point.id === 'A')!.name = name;
  if (extraGiven) scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const snapshot = createFigureSnapshot(
    scene,
    extraGiven ? ['A', 'M'] : ['A'],
    {
      base: { triple: ['A', 'B', 'C'], ...(reverse ? { displayOrder: ['C', 'B', 'A'] as const } : {}) },
      side: { triple: ['A', 'B', 'D'] },
      ...planes,
    },
    {},
  )!;
  const apps: Application[] = [];
  const line = (a: string, b: string): LineRef => (reverse ? [b, a] : [a, b]);
  const append = (rule: RuleSpec, binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const claims = premises.map((ref) => apps.find((app) => app.id === ref.app)!.outputs[ref.output]);
    const result = rule.check(snapshot, binding, claims);
    if (!result) throw Error(`Invalid fixture ${rule.id}`);
    const app = application(snapshot, binding, premises, result.outputs, result.introduces);
    apps.push(app);
    return app;
  };
  const sources = new Map<string, EvidenceRef>();
  const source = (a: string, b: string) => {
    const id = Object.keys(snapshot.sources).find((id) => {
      const claim = snapshot.sources[id].claim;
      return claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b);
    });
    if (!id) throw Error(`Missing original dimension ${a}${b}`);
    if (!sources.has(id)) sources.set(id, ref(append(sourceAdmit, { kind: 'source.admit', source: id })));
    return sources.get(id)!;
  };
  let root: Application;
  if (mode === 'scalar') {
    const box = append(definitionBox, { kind: 'definition.box', source: 'figure' });
    const slot = box.outputs.findIndex(
      (claim) => factKey(claim) === factKey({ kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] }),
    );
    const ab = source('A', 'B'),
      ad = source('A', 'D');
    root = append(metricPythagoras, { kind: 'metric.pythagoras', at: 'A', a: swap ? 'D' : 'B', b: swap ? 'B' : 'D' }, [
      ref(box, slot),
      ...(swap ? [ad, ab] : [ab, ad]),
    ]);
  } else {
    const memberships = new Map(
      ['A', 'B', 'C'].map((point) => [
        point,
        ref(append(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'base' } })),
      ]),
    );
    const normal = line('A', 'D');
    let first = line('A', 'B'),
      second = line('A', 'C');
    if (swap) [first, second] = [second, first];
    const contained = (ends: LineRef) =>
      ref(
        append(
          incidenceLineInPlane,
          { kind: 'incidence.line-in-plane', line: ends, plane: 'base' },
          ends.map((point) => memberships.get(point)!),
        ),
      );
    const one = contained(first),
      two = contained(second);
    const known = new Map(
      ['B', 'C'].map((point) => [
        point,
        ref(
          append(metricPythagorasConverse, { kind: 'metric.pythagoras-converse', at: 'A', a: 'D', b: point }, [
            source('A', 'D'),
            source('A', point),
            source('D', point),
          ]),
        ),
      ]),
    );
    const onLine = (ends: LineRef) =>
      ref(append(incidenceDefinition, { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ends } }));
    const criterion = append(
      perpendicularTwoDirections,
      {
        kind: 'perpendicular.two-directions',
        line: normal,
        first,
        second,
        plane: 'base',
        intersection: 'A',
      },
      [
        known.get(first.find((point) => point !== 'A')!)!,
        known.get(second.find((point) => point !== 'A')!)!,
        one,
        two,
        onLine(first),
        onLine(second),
      ],
    );
    root = append(distancePerpendicular, { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [
      memberships.get('A')!,
      ref(criterion),
      source('A', 'D'),
    ]);
  }
  const input = candidate(apps, root);
  const goal =
    mode === 'scalar'
      ? { kind: 'length-sq' as const, segment: ['B', 'D'] as const }
      : { kind: 'distance-sq' as const, point: 'D', plane: 'base' };
  const request: ExplanationProfileRequest = { snapshot, ...input, context: PILOT_PROOF_CONTEXT, goal };
  return { request, root, apps };
}

export function explanationProfileFixture(options: FixtureOptions = {}) {
  const fixture = explanationProfileRequestFixture(options);
  const admission = admitExplanationProfile(fixture.request);
  if (!admission.ok) throw Error(`${admission.stage}: ${admission.reason}`);
  return { ...fixture, admission };
}
