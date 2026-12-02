import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq, radFromRat, radMul, radSqrt } from '../../math/rad';
import { radToPlain } from '../../math/format';
import { rat } from '../../math/rational';
import { templateScene } from '../../test/scenes';
import { holds, resolvePoint } from '../claim/truth';
import { applicationId, auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import type { Application, Claim, EvidenceRef, ProofSnapshot, RuleBinding, RuleSpec, SnapshotInput } from '../claim/types';
import { FIGURE_AUTHORITY, checkedFigureSource, checkedSourceFact, createFigureSnapshot } from './figureSources';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { definitionRegularBase } from './definitionRegular';
import { constructionMidpoint } from './pilotSquarePyramid';
import { pyramidStatedHeight } from './pilotSquarePyramid';
import { pyramidFaceApothem, pyramidStatedApothem } from './pyramidDimensions';
import { metricPythagorasLeg } from './pilotMetric';
import { regularRadius } from './regularMetric';

const q = parseExact,
  HALF = radFromRat(rat(1, 2));
function fixture(mode: 'height' | 'apothem' | 'lateral-edge', a = '6', h = '4') {
  const side = q(a),
    height = q(h),
    square = radMul(side, side);
  // Input lengths are independently calculated from the right triangles, before admission.
  const lateralSquared = q(`(${h})^2+(${a})^2/2`),
    apothemSquared = q(`(${h})^2+(${a})^2/4`);
  const scene = templateScene('pyramid', {
    n: '4',
    a,
    heightMode: mode,
    h,
    lateralEdge: radToPlain(radSqrt(lateralSquared)!),
    apothem: radToPlain(radSqrt(apothemSquared)!),
  });
  if (mode !== 'height') scene.template!.params.h = '999';
  const centre = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' });
  const midpoint = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' });
  const snapshot = createFigureSnapshot(
    scene,
    ['S'],
    { base: { triple: ['A', 'B', 'C'] } },
    {
      [centre]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'C' } },
      [midpoint]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
    },
  )!;
  return { scene, snapshot, centre, midpoint, heightSquared: radMul(height, height), square };
}
function refreeze(snapshot: ProofSnapshot, patch: Partial<SnapshotInput>) {
  const { id: _id, ...input } = snapshot;
  return freezeSnapshot({ ...input, ...patch });
}
const base: Claim = { kind: 'regular-polygon', cycle: ['A', 'B', 'C', 'D'] };
describe('original regular-pyramid dimension authority', () => {
  it('retains only each active metric and admits both inverse modes throughout the existing regular-base domain', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const mode of ['lateral-edge', 'apothem'] as const) {
        const scene = templateScene('pyramid', {
          n,
          a: '2',
          heightMode: mode,
          lateralEdge: n === '8' ? '5/2+sqrt(2)' : n === '12' ? '3+sqrt(3)' : '20',
          apothem: n === '8' ? '2+sqrt(2)' : n === '12' ? 'sqrt(2)*(2+sqrt(3))' : '20',
        });
        scene.template!.params.h = 'invalid inactive length';
        const figure = checkedFigureSource(scene)!;
        expect(figure?.kind).toBe('regular-pyramid');
        if (figure.kind !== 'regular-pyramid') throw Error('Missing pyramid source');
        expect(figure.mode).toBe(mode === 'apothem' ? 'side-apothem' : 'side-lateral-edge');
        expect('height' in figure).toBe(false);
        const snapshot = createFigureSnapshot(scene, ['S'], {}, {})!;
        expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
        expect(
          Object.values(snapshot.sources).filter((s) => s.origin.kind === 'template' && s.origin.clause === 'stated-lateral-edge'),
        ).toHaveLength(mode === 'lateral-edge' ? Number(n) : 0);
      }
  });
  it('derives inverse heights from proved radii, original metrics and a checked right angle over rational and radical scales', () => {
    for (const a of ['2', '3/2', 'sqrt(2)', '2*sqrt(3)'])
      for (const h of ['3/2', '4', 'sqrt(5)'])
        for (const mode of ['apothem', 'lateral-edge'] as const) {
          const f = fixture(mode, a, h),
            s = f.snapshot;
          const radius = regularRadius.check(
            s,
            { kind: 'regular.radius', cycle: ['A', 'B', 'C', 'D'], centre: f.centre, vertex: 'A', sideMidpoint: f.midpoint },
            [
              base,
              { kind: 'polygon-centre', cycle: ['A', 'B', 'C', 'D'], point: f.centre },
              { kind: 'division', point: f.midpoint, a: 'A', b: 'B', t: HALF },
              { kind: 'length-sq', segment: ['A', 'B'], value: f.square },
            ],
          )!;
          const radial = mode === 'apothem' ? f.midpoint : 'A';
          const leg = radius.outputs.find(
            (c): c is Extract<Claim, { kind: 'length-sq' }> => c.kind === 'length-sq' && c.segment.includes(radial),
          )!;
          const hypotenuse =
            mode === 'apothem'
              ? pyramidStatedApothem.check(s, { kind: 'pyramid.stated-apothem', apex: 'S', midpoint: f.midpoint, side: ['B', 'A'] }, [
                  base,
                  { kind: 'division', point: f.midpoint, a: 'B', b: 'A', t: HALF },
                ])!.outputs[0]
              : Object.values(s.sources).find(
                  (source) => source.claim.kind === 'length-sq' && source.claim.segment.includes('S') && source.claim.segment.includes('A'),
                )!.claim;
          const right: Claim = { kind: 'orthogonal-directions', first: [f.centre, radial], second: [f.centre, 'S'] };
          const binding = { kind: 'metric.pythagoras-leg' as const, at: f.centre, a: radial, b: 'S' };
          const result = metricPythagorasLeg.check(s, binding, [right, leg, hypotenuse]);
          const measured = result?.outputs[0];
          expect(measured?.kind).toBe('length-sq');
          if (measured?.kind !== 'length-sq') throw Error('Missing derived height');
          expect(radEq(measured.value, f.heightSquared)).toBe(true);
          expect(metricPythagorasLeg.check(s, binding, [leg, hypotenuse])).toBeNull();
          expect(
            pyramidStatedHeight.check(s, { kind: 'pyramid.stated-height', apex: 'S', centre: f.centre, base: 'base' }, [
              { kind: 'polygon-centre', point: f.centre, cycle: ['A', 'B', 'C', 'D'] },
            ]),
          ).toBeNull();
        }
  });
  it('reads the apothem perpendicular directly from its original definition without recovering lateral edges', () => {
    for (const a of ['2', '3/2', 'sqrt(2)'])
      for (const h of ['4', 'sqrt(5)']) {
        const f = fixture('apothem', a, h);
        for (const side of [
          ['A', 'B'],
          ['B', 'A'],
        ] as const)
          for (const swapped of [false, true]) {
            const altitude = ['S', f.midpoint] as const;
            const goal: Claim = { kind: 'orthogonal-directions', first: swapped ? side : altitude, second: swapped ? altitude : side };
            const rows = [
              ...pyramidStatedApothem.backward!({
                snapshot: f.snapshot,
                goal,
                points: Object.keys(f.snapshot.points),
                spend: () => true,
              }),
            ];
            expect(rows).toHaveLength(1);
            const row = rows[0],
              premises = row.premises as Claim[];
            const checked = pyramidStatedApothem.check(f.snapshot, row.binding, premises)!;
            expect(checked.outputs).toHaveLength(2);
            expect(checked.outputs[0].kind).toBe('length-sq');
            expect(checked.outputs[1]).toEqual({ kind: 'orthogonal-directions', first: ['S', f.midpoint], second: side });
            expect(checked.outputs.every((claim) => holds(f.snapshot, claim))).toBe(true);
            for (let at = 0; at < premises.length; at++)
              expect(
                pyramidStatedApothem.check(
                  f.snapshot,
                  row.binding,
                  premises.filter((_claim, i) => i !== at),
                ),
              ).toBeNull();
          }
      }
    const f = fixture('height');
    expect([
      ...pyramidStatedApothem.backward!({
        snapshot: f.snapshot,
        goal: { kind: 'orthogonal-directions', first: ['S', f.midpoint], second: ['A', 'B'] },
        points: Object.keys(f.snapshot.points),
        spend: () => true,
      }),
    ]).toEqual([]);
  });
  it('derives a face altitude from the stated height, native side and its midpoint', () => {
    for (const [n, square] of [
      ['3', '19'],
      ['4', '25'],
      ['6', '43'],
    ]) {
      const scene = templateScene('pyramid', { n, a: '6', h: '4' });
      const definition = { kind: 'midpoint' as const, a: 'B', b: 'A' },
        midpoint = auxiliaryId(definition);
      const snapshot = createFigureSnapshot(scene, ['S'], {}, { [midpoint]: { origin: 'auxiliary', definition } })!;
      if (snapshot.figure?.kind !== 'regular-pyramid') throw Error('Missing regular pyramid');
      const binding = { kind: 'pyramid.face-apothem', apex: 'S', midpoint, side: ['A', 'B'] } as const;
      const premises: Claim[] = [
        { kind: 'regular-polygon', cycle: snapshot.figure.base },
        { kind: 'division', point: midpoint, a: 'B', b: 'A', t: HALF },
        { kind: 'length-sq', segment: ['B', 'A'], value: q('36') },
      ];
      const outputs = pyramidFaceApothem.check(snapshot, binding, premises)?.outputs;
      expect(outputs?.map(factKey)).toEqual([
        factKey({ kind: 'length-sq', segment: ['S', midpoint], value: q(square) }),
        factKey({ kind: 'orthogonal-directions', first: ['S', midpoint], second: ['A', 'B'] }),
      ]);
      for (let at = 0; at < premises.length; at++)
        expect(
          pyramidFaceApothem.check(
            snapshot,
            binding,
            premises.filter((_, index) => index !== at),
          ),
        ).toBeNull();
      expect(pyramidFaceApothem.check(snapshot, { ...binding, side: ['B', 'C'] }, premises)).toBeNull();
      expect(
        pyramidFaceApothem.check(snapshot, binding, [...premises.slice(0, 2), { kind: 'length-sq', segment: ['A', 'B'], value: q('9') }]),
      ).toBeNull();
      for (const mode of ['apothem', 'lateral-edge'] as const) {
        const inverse = fixture(mode);
        expect(pyramidFaceApothem.check(inverse.snapshot, binding, premises)).toBeNull();
      }
    }
  });
  it('keeps the apothem definition valid on every admitted regular base without identifying diagonal midpoints as side feet', () => {
    for (const n of ['3', '4', '6', '8', '12']) {
      const scene = templateScene('pyramid', {
        n,
        a: '2',
        heightMode: 'apothem',
        apothem: n === '8' ? '2+sqrt(2)' : n === '12' ? 'sqrt(2)*(2+sqrt(3))' : '20',
      });
      const midpoint = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' });
      const snapshot = createFigureSnapshot(
        scene,
        ['S'],
        {},
        {
          [midpoint]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
        },
      )!;
      if (snapshot.figure?.kind !== 'regular-pyramid') throw Error('Missing original pyramid');
      const regular: Claim = { kind: 'regular-polygon', cycle: snapshot.figure.base };
      const division: Claim = { kind: 'division', point: midpoint, a: 'A', b: 'B', t: HALF };
      const binding = { kind: 'pyramid.stated-apothem' as const, apex: 'S', midpoint, side: ['A', 'B'] as const };
      const checked = pyramidStatedApothem.check(snapshot, binding, [regular, division])!;
      expect(checked.outputs).toHaveLength(2);
      expect(checked.outputs.every((claim) => holds(snapshot, claim))).toBe(true);
      if (Number(n) > 3)
        expect(pyramidStatedApothem.check(snapshot, { ...binding, side: ['A', 'C'] }, [regular, { ...division, b: 'C' }])).toBeNull();
    }
  });
  it('independently replays the perpendicular output with the complete original bundle and midpoint ancestry', () => {
    const { snapshot, midpoint } = fixture('apothem');
    const applications: Application[] = [];
    const evidence = (claim: Claim): EvidenceRef => {
      for (const app of applications) {
        const output = app.outputs.findIndex((actual) => factKey(actual) === factKey(claim));
        if (output >= 0) return { app: app.id, output, fact: factKey(claim) };
      }
      throw Error('Missing original premise');
    };
    const append = (rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[]) => {
      const checked = rule.check(snapshot, binding, premises);
      if (!checked) throw Error('Original rule rejects fixture');
      const payload = {
        snapshot: snapshot.id,
        rule: rule.id,
        revision: rule.revision,
        binding,
        premises: premises.map(evidence),
        outputs: checked.outputs,
        introduces: checked.introduces,
      };
      const application = { ...payload, id: applicationId(payload) };
      applications.push(application);
      return application;
    };
    append(definitionRegularBase, { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D'] }, []);
    append(constructionMidpoint, { kind: 'construction.midpoint', point: midpoint, a: 'A', b: 'B' }, []);
    const app = append(pyramidStatedApothem, { kind: 'pyramid.stated-apothem', apex: 'S', midpoint, side: ['A', 'B'] }, [
      base,
      { kind: 'division', point: midpoint, a: 'A', b: 'B', t: HALF },
    ]);
    const ancestry = applications.map((item) => item.id);
    const store = Object.fromEntries(applications.map((item) => [item.id, item]));
    const rules = [definitionRegularBase, constructionMidpoint, pyramidStatedApothem];
    const check = (replacement = app, output = 1) => {
      const { id: _id, ...payload } = replacement;
      const amended = { ...payload, id: applicationId(payload) };
      const graph = {
        root: { app: amended.id, output, fact: factKey(amended.outputs[output]) },
        applications: ancestry.map((id) => (id === app.id ? amended.id : id)),
      };
      return replay(snapshot, graph, { ...store, [amended.id]: amended }, rules, undefined, FIGURE_AUTHORITY, {
        context: PILOT_PROOF_CONTEXT,
      });
    };
    expect(pyramidStatedApothem.revision).toBe(2);
    expect(check().ok).toBe(true);
    expect(check({ ...app, revision: 1 }).ok).toBe(false);
    expect(check({ ...app, outputs: [app.outputs[1]] }, 0).ok).toBe(false);
    expect(check({ ...app, premises: app.premises.slice(0, 1) }).ok).toBe(false);
  });
  it('refuses apothem readings with missing midpoint evidence, a diagonal, a wrong apex or an unrelated coordinate alias', () => {
    const f = fixture('apothem'),
      binding = { kind: 'pyramid.stated-apothem' as const, apex: 'S', midpoint: f.midpoint, side: ['A', 'B'] as const };
    const division: Claim = { kind: 'division', point: f.midpoint, a: 'A', b: 'B', t: HALF };
    expect(pyramidStatedApothem.check(f.snapshot, binding, [base, division])).not.toBeNull();
    for (const facts of [[], [base], [division]]) expect(pyramidStatedApothem.check(f.snapshot, binding, facts)).toBeNull();
    expect(pyramidStatedApothem.check(f.snapshot, { ...binding, side: ['A', 'C'] }, [base, { ...division, a: 'A', b: 'C' }])).toBeNull();
    expect(pyramidStatedApothem.check(f.snapshot, { ...binding, apex: 'D' }, [base, division])).toBeNull();
    const aliasScene = structuredClone(f.scene);
    const position = resolvePoint(f.snapshot, f.midpoint)!;
    aliasScene.points.push({
      id: 'K',
      name: 'K',
      role: 'aux',
      def: { kind: 'coords', x: radToPlain(position.x), y: radToPlain(position.y), z: radToPlain(position.z) },
    });
    const alias = createFigureSnapshot(aliasScene, ['K'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    expect(pyramidStatedApothem.check(alias, { ...binding, midpoint: 'K' }, [base])).toBeNull();
    const coincident: Claim = { kind: 'division', point: 'K', a: 'A', b: 'B', t: HALF };
    expect(holds(alias, coincident)).toBe(true);
    const forgedAlias = refreeze(alias, {
      sources: { ...alias.sources, 'definition.K': { claim: coincident, origin: { kind: 'point-definition', point: 'K' } } },
    });
    expect(FIGURE_AUTHORITY.validate(forgedAlias)).toBe(false);
    expect(checkedSourceFact(forgedAlias, 'definition.K')).toBeNull();
  });
  it('rejects rehashed snapshots that promote resolved heights, substitute original givens or forge source clauses', () => {
    for (const mode of ['apothem', 'lateral-edge'] as const) {
      const f = fixture(mode),
        s = f.snapshot;
      const original = structuredClone(s.admission!);
      original.scene.template!.params[mode === 'apothem' ? 'apothem' : 'lateralEdge'] = '100';
      const reclassified = structuredClone(s.admission!);
      reclassified.scene.template!.params.heightMode = 'height';
      reclassified.scene.template!.params.h = '4';
      const fabricated: Claim = { kind: 'length-sq', segment: ['S', f.centre], value: q('16') };
      for (const forged of [
        refreeze(s, { admission: original }),
        refreeze(s, { admission: reclassified }),
        refreeze(s, {
          figure: {
            ...s.figure!,
            kind: 'regular-pyramid',
            base: ['A', 'B', 'C', 'D'],
            basePlane: 'base',
            apex: 'S',
            side: q('6'),
            mode: 'side-height',
            height: q('4'),
          },
        }),
        refreeze(s, { sources: { ...s.sources, forged: { claim: fabricated, origin: { kind: 'template', clause: 'stated-height' } } } }),
      ]) {
        expect(FIGURE_AUTHORITY.validate(forged)).toBe(false);
        expect(checkedSourceFact(forged, 'forged')).toBeNull();
      }
    }
  });
});
