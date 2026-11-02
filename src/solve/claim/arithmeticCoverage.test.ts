import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { schoolArithmeticExplanation } from './arithmeticWork';
import { application, ref } from './core.testSupport';
import { auxiliaryId, factKey, planeId } from './identity';
import type { Application, EvidenceRef, ProofSnapshot, RuleBinding, RuleSpec, Tetra, Triple } from './types';
import { createFigureSnapshot } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { volumeTrirectangular } from '../rules/tetraVolume';
import {
  volumePartScale,
  volumePartitionRatio,
  volumePartVertices,
  volumeSelectedTetrahedron,
  volumeTetrahedronCut,
} from '../rules/volumeParts';
import { pyramidCut, pyramidPartitionRatio } from '../rules/pyramidParts';
import { INVERSE_VOLUME_RULES } from '../inverseVolume/rules';
import { prepareInverseSnapshot } from '../inverseVolume/source';
import { inverseBoxEdge } from '../rules/inverseDimensions';
import { orthogonal } from '../rules/pilotIncidence';
import { areaEdgeScale, areaRightTriangle } from '../rules/triangleArea';
import { sectionDivisionScale, sectionScaleAsDivision } from '../rules/sectionRatios';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { CLASSIFICATION_REGISTRY, prepareClassificationSource } from '../classification/solve';
import { definitionRegularBase, pyramidHeightDirection } from '../rules/definitionRegular';
import { regularCentre } from '../rules/regularMetric';
import { pyramidApothemHeight } from '../rules/pyramidAltitude';
import { inverseVolumeFixture } from '../solids/inverseVolume.testSupport';
import { replay } from './replay';
import { PILOT_PROOF_CONTEXT } from './policy';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { checkSemanticExplanation, proposeSemanticExplanation } from './semanticExplanation';

function program(snapshot: ProofSnapshot) {
  const applications: Application[] = [];
  return {
    applications,
    add(rule: RuleSpec, binding: RuleBinding, premises: readonly EvidenceRef[] = []) {
      const claims = premises.map((port) => applications.find((app) => app.id === port.app)!.outputs[port.output]);
      const checked = rule.check(snapshot, binding, claims);
      if (!checked) throw Error(`Original checker rejected ${binding.kind}`);
      const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
      applications.push(app);
      return app;
    },
    source(id: string) {
      return this.add(sourceAdmit, { kind: 'source.admit', source: id });
    },
  };
}
const expressionResult = (snapshot: ProofSnapshot, applications: readonly Application[], root: EvidenceRef) => {
  const explained = schoolArithmeticExplanation(snapshot, applications, root);
  expect(explained.unsupported).toEqual([]);
  const result = explained.applications
    .find((app) => app.owner === root.app)!
    .results.find((result) => result.evidence.output === root.output);
  expect(result).toBeDefined();
  return { explained, result: result!, expression: explained.expressions.find((entry) => entry.id === result!.expression)! };
};

describe('existing family arithmetic explanation coverage', () => {
  it.each([
    ['cube', { volumeUnknown: 'a', volume: '27' }, ['A', 'B']],
    ['tetrahedron', { volumeUnknown: 'a', volume: '2*sqrt(2)/3' }, ['C', 'D']],
    ['box', { volumeUnknown: 'c', a: '2', b: '3', volume: '30' }, ['C', 'C1']],
    ['prism', { volumeUnknown: 'h', n: '3', a: '2', volume: '5*sqrt(3)' }, ['B', 'B1']],
    ['pyramid', { volumeUnknown: 'a', n: '4', h: '6', volume: '8' }, ['C', 'D']],
    ['parallelepiped', { volumeUnknown: 'b', a: '3', h: '5', angle: '30', volume: '30' }, ['A', 'D']],
    ['trapezoid-prism', { volumeUnknown: 'h', a: '6', b: '2', k: '3', volume: '60' }, ['C', 'C1']],
  ] as const)('derives an inverse %s length from its original concrete given ports', (id, params, segment) => {
    const admitted = prepareInverseSnapshot(templateScene(id, { ...params }), segment);
    if (!admitted) throw Error('Missing original inverse source');
    const { snapshot, source } = admitted,
      p = program(snapshot);
    const original = INVERSE_VOLUME_RULES.find((rule) => rule.id === 'inverse.volume-source')!;
    const operands = source.sourceKeys.map((source) => ref(p.add(original, { kind: 'inverse.volume-source', source })));
    const computed = p.add(
      INVERSE_VOLUME_RULES.find((rule) => rule.id === 'inverse.volume-length')!,
      { kind: 'inverse.volume-length', segment },
      operands,
    );
    const { explained, result, expression } = expressionResult(snapshot, p.applications, ref(computed));
    expect(result.reading).toBe('positive-root');
    expect(expression.kind).toBe('operation');
    const used = new Set(explained.applications.find((app) => app.owner === computed.id)!.expressions);
    const consumed = explained.expressions.filter((entry) => entry.kind === 'quantity' && entry.evidence && used.has(entry.id));
    expect(new Set(consumed.map((entry) => (entry.kind === 'quantity' ? entry.evidence!.app : '')))).toEqual(
      new Set(operands.map((port) => port.app)),
    );
  });

  it('retains every recovered inverse-box cooutput under the same original diagonal operands', () => {
    const snapshot = createFigureSnapshot(
      templateScene('box', {
        definition: 'face-diagonals',
        baseDiagonal: '5',
        faceDiagonalAB: '3*sqrt(5)',
        faceDiagonalAD: 'sqrt(52)',
      }),
      [],
      {},
      {},
    )!;
    const p = program(snapshot),
      box = p.add(definitionBox, { kind: 'definition.box', source: 'figure' });
    const sources = Object.keys(snapshot.sources).map((id) => ref(p.source(id)));
    const perpendiculars = [
      orthogonal(['A', 'B'], ['A', 'D']),
      orthogonal(['A', 'B'], ['A', 'A1']),
      orthogonal(['A', 'D'], ['A', 'A1']),
    ].map((claim) =>
      ref(
        box,
        box.outputs.findIndex((candidate) => factKey(candidate) === factKey(claim)),
      ),
    );
    const computed = p.add(inverseBoxEdge, { kind: 'inverse.box-edge', axis: 2 }, [...perpendiculars, ...sources]);
    const explained = schoolArithmeticExplanation(snapshot, p.applications, ref(computed));
    expect(explained.unsupported).toEqual([]);
    expect(computed.outputs).toHaveLength(4);
    expect(explained.applications.find((app) => app.owner === computed.id)!.results).toHaveLength(1);
    expect(expressionResult(snapshot, p.applications, ref(computed)).expression.kind).toBe('operation');
  });

  it.each([false, true])('normalizes directed tetrahedral cut shares before ordered part scaling (reversed=%s)', (reverse) => {
    const tetra: Tetra = ['A', 'B', 'D', 'A1'],
      cut: Triple = ['P', 'Q', 'R'];
    const scene = templateScene('box', { a: '6', b: '8', c: '10' });
    cut.forEach((id, at) =>
      scene.points.push({
        id,
        name: id,
        role: 'aux',
        def: {
          kind: 'on-line',
          a: reverse ? tetra[at + 1] : 'A',
          b: reverse ? 'A' : tetra[at + 1],
          t: reverse ? '2/3' : '1/3',
        },
      }),
    );
    const snapshot = createFigureSnapshot(scene, [...tetra, ...cut], {}, {})!,
      p = program(snapshot);
    const divisions = cut.map((point) => ref(p.source(`definition.${point}`)));
    const partition = p.add(volumeTetrahedronCut, { kind: 'volume.tetrahedron-cut', tetra, cut }, divisions);
    const ratio = p.add(
      volumePartitionRatio,
      { kind: 'volume.partition-ratio', tetra, cut, numerator: 'remainder', denominator: 'whole' },
      [ref(partition, 0), ref(partition, 1)],
    );
    expect(expressionResult(snapshot, p.applications, ref(ratio)).expression.kind).toBe('operation');
    const boxed = p.add(definitionBox, { kind: 'definition.box', source: 'figure' });
    const metric = tetra.slice(1).map((end) => {
      const id = Object.keys(snapshot.sources).find((id) => {
        const c = snapshot.sources[id].claim;
        return (
          c.kind === 'length-sq' &&
          factKey({ ...c, value: parseExact('0') }) === factKey({ kind: 'length-sq', segment: ['A', end], value: parseExact('0') })
        );
      });
      if (!id) throw Error('Missing original native dimension');
      return ref(p.source(id));
    });
    const right = [orthogonal(['A', 'B'], ['A', 'D']), orthogonal(['A', 'B'], ['A', 'A1']), orthogonal(['A', 'D'], ['A', 'A1'])].map(
      (claim) =>
        ref(
          boxed,
          boxed.outputs.findIndex((candidate) => factKey(candidate) === factKey(claim)),
        ),
    );
    const whole = p.add(volumeTrirectangular, { kind: 'volume.trirectangular', vertex: 'A', ends: ['B', 'D', 'A1'] }, [
      ...metric,
      ...right,
    ]);
    const selected = p.add(volumeSelectedTetrahedron, { kind: 'volume.selected-tetrahedron', tetra }, [ref(whole)]);
    expect(expressionResult(snapshot, p.applications, ref(selected)).expression).toMatchObject({ kind: 'quantity', evidence: ref(whole) });
    const parts = volumePartVertices(tetra, cut);
    const scaled = p.add(volumePartScale, { kind: 'volume.part-scale', target: parts.remainder, whole: tetra }, [
      ref(ratio),
      ref(selected),
    ]);
    expect(expressionResult(snapshot, p.applications, ref(scaled)).expression.kind).toBe('operation');
  });

  it('derives a square-pyramid part quotient from the original reversed homothety shares', () => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' }),
      base = ['A', 'B', 'C', 'D'] as const,
      cut = ['P', 'Q', 'R', 'T'] as const;
    cut.forEach((id, at) => scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: base[at], b: 'S', t: '1/2' } }));
    const snapshot = createFigureSnapshot(scene, ['S', ...base, ...cut], {}, {})!,
      p = program(snapshot);
    const partition = p.add(
      pyramidCut,
      { kind: 'volume.pyramid-cut', apex: 'S', base, cut },
      cut.map((point) => ref(p.source(`definition.${point}`))),
    );
    const ratio = p.add(
      pyramidPartitionRatio,
      { kind: 'volume.pyramid-partition-ratio', apex: 'S', base, cut, numerator: 'small', denominator: 'remainder' },
      [ref(partition, 0), ref(partition, 1)],
    );
    expect(expressionResult(snapshot, p.applications, ref(ratio)).expression).toMatchObject({
      kind: 'operation',
      value: parseExact('1/7'),
    });
  });

  it('retains different exact expressions for both cooutputs of an authored area division', () => {
    const scene = templateScene('box', { a: '6', b: '8', c: '10' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '2/3' } });
    const snapshot = createFigureSnapshot(scene, ['A', 'B', 'D', 'P'], {}, {})!,
      p = program(snapshot),
      box = p.add(definitionBox, { kind: 'definition.box', source: 'figure' }),
      rightKey = factKey(orthogonal(['A', 'B'], ['A', 'D'])),
      right = ref(
        box,
        box.outputs.findIndex((claim) => factKey(claim) === rightKey),
      );
    const length = (end: string) => {
      const key = factKey({ kind: 'length-sq', segment: ['A', end], value: parseExact('0') });
      const source = Object.keys(snapshot.sources).find((id) => {
        const claim = snapshot.sources[id].claim;
        return claim.kind === 'length-sq' && factKey({ ...claim, value: parseExact('0') }) === key;
      });
      if (!source) throw Error('Missing original native dimension');
      return ref(p.source(source));
    };
    const original = p.add(areaRightTriangle, { kind: 'area.right-triangle', triangle: ['D', 'A', 'B'], rightVertex: 'A' }, [
      right,
      length('D'),
      length('B'),
    ]);
    const divided = p.add(areaEdgeScale, { kind: 'area.edge-scale', fixed: 'D', a: 'A', b: 'B', point: 'P' }, [
      ref(p.source('definition.P')),
      ref(original),
    ]);
    const first = expressionResult(snapshot, p.applications, ref(divided, 0));
    const second = expressionResult(snapshot, p.applications, ref(divided, 1));
    expect(first.expression).toMatchObject({ kind: 'operation', value: parseExact('64') });
    expect(second.expression).toMatchObject({ kind: 'operation', value: parseExact('256') });
    // Expression ids number the nodes of one result, so two results are told apart by their exact values.
    expect(first.expression.value).not.toEqual(second.expression.value);
  });

  it('replays the directed orientation of a division-scale transport from its concrete source port', () => {
    const scene = templateScene('box', { a: '6', b: '8', c: '10' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '2/3' } });
    const snapshot = createFigureSnapshot(scene, ['A', 'B', 'P'], {}, {})!,
      p = program(snapshot),
      source = p.source('definition.P'),
      scale = p.add(sectionDivisionScale, { kind: 'section.division-scale', division: { point: 'P', a: 'A', b: 'B' } }, [ref(source)]);
    const first = expressionResult(snapshot, p.applications, ref(scale, 0));
    const second = expressionResult(snapshot, p.applications, ref(scale, 1));
    expect(first.expression).toMatchObject({ kind: 'operation', value: parseExact('1/3') });
    // The part 2/3 is the share the division states, read as that quantity; the part 1/3 is its complement.
    expect(second.expression).toMatchObject({ kind: 'quantity', value: parseExact('2/3') });
    const restored = p.add(sectionScaleAsDivision, { kind: 'section.scale-as-division', point: 'P', a: 'B', b: 'A' }, [ref(scale, 1)]);
    expect(expressionResult(snapshot, p.applications, ref(restored)).expression).toMatchObject({
      kind: 'quantity',
      evidence: ref(scale, 1),
      value: parseExact('2/3'),
    });
  });

  it('shares one original cube-edge computation across all twelve classified boundary edges', () => {
    const task = LIBRARY.find((entry) => entry.id === 'supplement1-cube-polyhedron-kind-face-centres')!;
    const prepared = prepareClassificationSource({ ...libraryInput(task).input, method: 'synthetic' });
    if (prepared.status !== 'ready') throw Error('Missing original face-centre source');
    const definition = { kind: 'midpoint' as const, a: prepared.configuration.poles[0], b: prepared.configuration.poles[1] },
      centre = auxiliaryId(definition),
      triple = prepared.configuration.equator.slice(0, 3) as unknown as Triple,
      plane = planeId(triple),
      snapshot = createFigureSnapshot(
        prepared.source.admission!.scene,
        Object.keys(prepared.source.points),
        { [plane]: { triple } },
        { [centre]: { origin: 'auxiliary', definition } },
        'definition-arena-v1',
      )!;
    if (!snapshot) throw Error('Missing exact midpoint construction world');
    const b = { ...prepared.configuration, centre, plane },
      p = program(snapshot),
      ports = new Map<string, EvidenceRef>();
    const remember = (app: Application) => app.outputs.forEach((claim, index) => ports.set(factKey(claim), ref(app, index)));
    Object.keys(snapshot.sources).forEach((source) => remember(p.source(source)));
    const kinds = [
      'construction.midpoint',
      'structure.box-centre-frame',
      'classification.cube-equator',
      'classification.cube-poles',
      'classification.bipyramid-boundary',
      'classification.cube-centre-edges',
      'classification.regular-octahedron',
    ] as const;
    for (const kind of kinds) {
      const binding: RuleBinding =
        kind === 'construction.midpoint' ? { kind, point: b.centre, a: b.poles[0], b: b.poles[1] } : { kind, ...b };
      const rule = CLASSIFICATION_REGISTRY.find((entry) => entry.id === kind)!;
      const proposed = [
        ...rule.propose({
          snapshot,
          facts: p.applications.flatMap((app) => app.outputs.map((claim) => ({ key: factKey(claim), claim }))),
          requestedBindings: [binding],
          spend: () => true,
        }),
      ][0];
      if (!proposed) throw Error(`Missing original classification proposal ${kind}`);
      remember(
        p.add(
          rule,
          binding,
          proposed.premises.map((key) => ports.get(key)!),
        ),
      );
    }
    const metric = p.applications.find((app) => app.rule === 'classification.cube-centre-edges')!,
      explained = schoolArithmeticExplanation(snapshot, p.applications, ref(p.applications.at(-1)!)),
      computation = explained.applications.find((app) => app.owner === metric.id)!;
    expect(explained.unsupported).toEqual([]);
    expect(computation.results).toHaveLength(12);
    expect(new Set(computation.results.map((result) => result.expression)).size).toBe(1);
    expect(new Set(computation.results.map((result) => result.evidence.output))).toEqual(
      new Set(Array.from({ length: 12 }, (_, at) => at)),
    );
    const result = explained.expressions.find((entry) => entry.id === computation.results[0].expression)!;
    expect(result).toMatchObject({ kind: 'operation', operation: 'divide', value: parseExact('18') });
    const operandPort = metric.premises.find(
      (port) => p.applications.find((app) => app.id === port.app)!.outputs[port.output].kind === 'length-sq',
    );
    expect(operandPort).toBeDefined();
    const operand = explained.expressions.find((entry) => entry.kind === 'quantity' && entry.evidence?.app === operandPort!.app);
    expect(operand).toMatchObject({ kind: 'quantity', evidence: operandPort });
  });

  it.each([3, 4, 6] as const)('derives a %s-sided pyramid altitude from its original apothem and named base inradius', (n) => {
    const scene = inverseVolumeFixture(n).scene,
      cycle = scene.points.filter((point) => point.id !== 'S').map((point) => point.id);
    if (n === 3) {
      scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: cycle[1], b: cycle[2] } });
      scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'on-line', a: cycle[0], b: 'M', t: '2/3' } });
    } else scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: cycle[0], b: cycle[n / 2] } });
    const snapshot = createFigureSnapshot(scene, ['O'], { base: { triple: [cycle[0], cycle[1], cycle[2]] } }, {})!,
      p = program(snapshot),
      regular = p.add(definitionRegularBase, { kind: 'definition.regular-base', source: 'figure', cycle }),
      centre = p.add(regularCentre, { kind: 'regular.centre', cycle, centre: 'O', ...(n === 3 ? { medianMidpoint: 'M' } : {}) }, [
        ref(regular),
        ...(n === 3 ? [ref(p.source('definition.M'))] : []),
        ref(p.source('definition.O')),
      ]),
      normal = p.add(pyramidHeightDirection, { kind: 'pyramid.height-direction', apex: 'S', centre: 'O', base: 'base' }, [ref(centre)]);
    const sideSource = Object.keys(snapshot.sources).find((id) => {
      const claim = snapshot.sources[id].claim;
      return claim.kind === 'length-sq' && claim.segment.includes(cycle[0]) && claim.segment.includes(cycle[1]);
    });
    if (!sideSource) throw Error('Missing original regular side');
    const side = ref(p.source(sideSource)),
      height = p.add(pyramidApothemHeight, { kind: 'pyramid.apothem-height', apex: 'S', centre: 'O', base: 'base' }, [
        ref(regular),
        ref(centre),
        ref(normal),
        side,
      ]);
    const rules = [sourceAdmit, definitionRegularBase, regularCentre, pyramidHeightDirection, pyramidApothemHeight];
    const checked = replay(
      snapshot,
      { root: ref(height), applications: p.applications.map((app) => app.id) },
      Object.fromEntries(p.applications.map((app) => [app.id, app])),
      rules,
      {},
      FIGURE_AUTHORITY,
      { context: PILOT_PROOF_CONTEXT },
    );
    if (!checked.ok) throw Error(checked.error);
    const { explained, expression } = expressionResult(snapshot, checked.proof.applications, checked.proof.root),
      computation = explained.applications.find((app) => app.owner === height.id)!,
      radius = computation.namedIntermediates?.[0];
    expect(expression).toMatchObject({ kind: 'operation', operation: 'subtract', value: parseExact('16') });
    expect(radius).toMatchObject({ role: 'base-inradius-squared', cycle });
    expect(explained.expressions.find((entry) => entry.id === radius!.expression)).toMatchObject({
      kind: 'operation',
      value: parseExact(n === 3 ? '3' : n === 4 ? '9' : '27'),
    });
    expect(explained.expressions.find((entry) => entry.kind === 'quantity' && entry.source)).toMatchObject({
      kind: 'quantity',
      source: { kind: 'pyramid-apothem-squared', apex: 'S', cycle },
      value: parseExact(n === 3 ? '19' : n === 4 ? '25' : '43'),
    });
    expect(explained.expressions.find((entry) => entry.kind === 'quantity' && entry.evidence?.app === side.app)).toMatchObject({
      kind: 'quantity',
      evidence: side,
    });
    const proposal = proposeSemanticExplanation(
      snapshot,
      checked.proof,
      checked.proof.applications.map((app) => ({
        id: app.id,
        applications: [app],
        dependsOn: [...new Set(app.premises.map((premise) => premise.app))],
      })),
    );
    expect(checkSemanticExplanation(snapshot, checked.proof, proposal).gaps).toEqual([]);
    for (const defect of ['apex', 'cycle', 'value'] as const) {
      const altered = structuredClone(proposal),
        source = altered.expressions.find((entry) => entry.kind === 'quantity' && entry.source);
      if (!source || source.kind !== 'quantity' || !source.source) throw Error('Missing original apothem source expression');
      if (defect === 'apex') Object.assign(source.source, { apex: cycle[0] });
      else if (defect === 'cycle') Object.assign(source.source, { cycle: ['S', ...cycle.slice(1)] });
      else Object.assign(source, { value: parseExact('1') });
      expect(() => checkSemanticExplanation(snapshot, checked.proof, altered)).toThrow(/arithmetic|source/);
    }
    for (const defect of ['expression', 'role', 'cycle'] as const) {
      const altered = structuredClone(proposal),
        arithmetic = altered.nodes.find((node) => node.id === height.id)!.inferences[0].arithmetic,
        intermediate = arithmetic.namedIntermediates![0];
      if (defect === 'expression') Object.assign(intermediate, { expression: expression.id });
      else if (defect === 'role') Object.assign(intermediate, { role: 'base-circumradius-squared' });
      else Object.assign(intermediate, { cycle: ['S', ...cycle.slice(1)] });
      expect(() => checkSemanticExplanation(snapshot, checked.proof, altered)).toThrow(/altered named arithmetic quantity/);
    }
    const omitted = structuredClone(proposal),
      arithmetic = omitted.nodes.find((node) => node.id === height.id)!.inferences[0].arithmetic;
    Object.assign(arithmetic, { namedIntermediates: undefined });
    expect(checkSemanticExplanation(snapshot, checked.proof, omitted).gaps).toContainEqual(
      expect.objectContaining({ kind: 'arithmetic', owner: height.id, detail: 'Missing named arithmetic quantity' }),
    );
  });
});
