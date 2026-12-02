/** Fixed original theorem bindings for renderer checks; all outputs are recomputed by original checkers. */
import { applicationId, factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, RuleBinding } from '../claim/types';
import { bindSourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { authenticateSectionArgumentSnapshot, type SectionDefinitionContext } from '../sections/argumentSource';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { prepareSectionSource } from '../sections/prepare';
import { SECTION_RULES } from '../sections/registry';
import type { SolveInput } from '../types';
interface WitnessPort {
  readonly producer: number;
  readonly output: number;
}
interface CheckedSectionWitness {
  readonly choices: SectionDefinitionContext;
  readonly nodes: readonly {
    readonly binding: RuleBinding;
    readonly revision: number;
    readonly premises: readonly WitnessPort[];
  }[];
  readonly root: WitnessPort;
}
export function replaySectionWitness(input: SolveInput, witness: CheckedSectionWitness) {
  const source = prepareSectionSource({ ...input, method: 'synthetic' }, 'section');
  if (source.status !== 'ready') throw Error(`Section source: ${source.status}`);
  const snapshot = authenticateSectionArgumentSnapshot(source, witness.choices);
  if (!snapshot) throw Error('The original source rejects the fixture definitions');
  const applications: Application[] = [];
  const port = (selection: WitnessPort): EvidenceRef => {
    const producer = applications[selection.producer];
    if (!producer) throw Error('A fixture premise is not dependency-ready');
    const claim = producer.outputs[selection.output];
    if (!claim) throw Error('The original producer has no requested output slot');
    return {
      app: producer.id,
      output: selection.output,
      fact: factKey(claim),
    };
  };
  for (const node of witness.nodes) {
    const rule = SECTION_RULES.find((rule) => rule.id === node.binding.kind);
    if (!rule || rule.revision !== node.revision) throw Error('The fixture requires its original rule revision');
    const binding = bindSourceDeclarationPlanes(snapshot, node.binding);
    const premises = node.premises.map(port);
    const checked = rule.check(
      snapshot,
      binding,
      premises.map((ref) => applications.find((app) => app.id === ref.app)!.outputs[ref.output]),
    );
    if (!checked) throw Error(`Original fixture theorem refused: ${rule.id}`);
    const record = {
      snapshot: snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding,
      premises,
      outputs: checked.outputs,
      introduces: checked.introduces ?? [],
    };
    applications.push({ ...record, id: applicationId(record) });
  }
  const candidate = { root: port(witness.root), applications: applications.map((app) => app.id) };
  const store = Object.fromEntries(applications.map((app) => [app.id, app]));
  const checked = replay(snapshot, candidate, store, SECTION_RULES, { goalCorners: 3, auxiliaries: 1 }, SECTION_AUTHORITY, {
    context: source.context,
    goalPolicy: sectionGoalPolicy(snapshot, source.context),
  });
  if (!checked.ok) throw Error(checked.error);
  return {
    snapshot,
    proof: checked.proof,
    candidate,
    store,
    context: source.context,
  };
}
const p1 = 'aux:{"ends":["A","A1"],"kind":"midpoint"}';
const p2 = 'aux:{"ends":["A1","D1"],"kind":"midpoint"}';
const p3 = 'aux:{"ends":["C1","D1"],"kind":"midpoint"}';
const p4 = 'aux:{"ends":["A","C1"],"kind":"midpoint"}';
export const AREA_CARRIER_WITNESS = {
  choices: {
    auxiliaries: {
      [p1]: {
        origin: 'auxiliary',
        definition: {
          kind: 'midpoint',
          a: 'A',
          b: 'A1',
        },
        preferredName: 'P',
      },
      [p2]: {
        origin: 'auxiliary',
        definition: {
          kind: 'midpoint',
          a: 'A1',
          b: 'D1',
        },
        preferredName: 'P',
      },
      [p3]: {
        origin: 'auxiliary',
        definition: {
          kind: 'midpoint',
          a: 'C1',
          b: 'D1',
        },
        preferredName: 'P',
      },
      [p4]: {
        origin: 'auxiliary',
        definition: {
          kind: 'midpoint',
          a: 'C1',
          b: 'A',
        },
        preferredName: 'O',
      },
    },
    planes: {
      'plane:["A","B","C"]': { triple: ['A', 'B', 'C'] },
      'plane:["A1","B1","C1"]': { triple: ['A1', 'B1', 'C1'] },
      'plane:["A","B","B1"]': { triple: ['A', 'B', 'B1'] },
      'plane:["B","C","C1"]': { triple: ['B', 'C', 'C1'] },
      'plane:["C","D","D1"]': { triple: ['C', 'D', 'D1'] },
      'plane:["A","A1","D"]': { triple: ['D', 'A', 'A1'] },
      'plane:["K","M","N"]': { triple: ['M', 'N', 'K'] },
      'plane:["A","A1","B"]': { triple: ['A', 'B', 'A1'] },
      'plane:["B","B1","C"]': { triple: ['B', 'C', 'B1'] },
    },
    goalCorners: [
      { point: p1, edge: ['A', 'A1'] },
      { point: p2, edge: ['A1', 'D1'] },
      { point: p3, edge: ['C1', 'D1'] },
    ],
  },
  nodes: [
    {
      binding: {
        kind: 'definition.box',
        source: 'figure',
        planes: [
          'plane:["A","A1","B"]',
          'plane:["A","A1","D"]',
          'plane:["A","B","B1"]',
          'plane:["A","B","C"]',
          'plane:["A1","B1","C1"]',
          'plane:["B","B1","C"]',
          'plane:["B","C","C1"]',
          'plane:["C","D","D1"]',
          'plane:["K","M","N"]',
        ],
      },
      revision: 1,
      premises: [],
    },
    {
      binding: { kind: 'section.parallelogram', cycle: ['C1', 'C', 'A', 'A1'] },
      revision: 1,
      premises: [{ producer: 0, output: 26 }],
    },
    {
      binding: {
        kind: 'construction.midpoint',
        point: p4,
        a: 'C1',
        b: 'A',
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'section.diagonal-midpoints',
        cycle: ['C1', 'C', 'A', 'A1'],
        point: p4,
      },
      revision: 1,
      premises: [
        { producer: 1, output: 1 },
        { producer: 2, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'construction.midpoint',
        point: p2,
        a: 'A1',
        b: 'D1',
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'construction.midpoint',
        point: p1,
        a: 'A',
        b: 'A1',
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'section.division-solve',
        equations: [
          {
            point: p4,
            a: 'C',
            b: 'A1',
          },
        ],
        target: {
          point: 'C',
          a: p4,
          b: 'A1',
        },
      },
      revision: 1,
      premises: [{ producer: 3, output: 0 }],
    },
    {
      binding: {
        kind: 'section.division-solve',
        equations: [
          {
            point: p4,
            a: 'C1',
            b: 'A',
          },
        ],
        target: {
          point: 'A',
          a: p4,
          b: 'C1',
        },
      },
      revision: 1,
      premises: [{ producer: 2, output: 0 }],
    },
    {
      binding: { kind: 'source.admit', source: 'figure.edge.["B1","C1"]' },
      revision: 1,
      premises: [],
    },
    {
      binding: { kind: 'source.admit', source: 'figure.edge.["B","B1"]' },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'metric.pythagoras',
        at: 'B1',
        a: 'C1',
        b: 'B',
      },
      revision: 1,
      premises: [
        { producer: 0, output: 53 },
        { producer: 8, output: 0 },
        { producer: 9, output: 0 },
      ],
    },
    {
      binding: { kind: 'source.admit', source: 'figure.edge.["A","B"]' },
      revision: 1,
      premises: [],
    },
    {
      binding: { kind: 'source.admit', source: 'figure.edge.["A","A1"]' },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'metric.pythagoras',
        at: 'A',
        a: 'B',
        b: 'A1',
      },
      revision: 1,
      premises: [
        { producer: 0, output: 37 },
        { producer: 11, output: 0 },
        { producer: 12, output: 0 },
      ],
    },
    {
      binding: { kind: 'source.admit', source: 'figure.edge.["A1","B1"]' },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'metric.pythagoras',
        at: 'B1',
        a: 'A1',
        b: 'C1',
      },
      revision: 1,
      premises: [
        { producer: 0, output: 51 },
        { producer: 14, output: 0 },
        { producer: 8, output: 0 },
      ],
    },
    {
      binding: { kind: 'area.heron', triangle: ['C1', 'B', 'A1'] },
      revision: 1,
      premises: [
        { producer: 10, output: 0 },
        { producer: 13, output: 0 },
        { producer: 15, output: 0 },
      ],
    },
    {
      binding: { kind: 'section.parallelogram', cycle: ['C', 'B', 'A1', 'D1'] },
      revision: 1,
      premises: [{ producer: 0, output: 18 }],
    },
    {
      binding: {
        kind: 'section.diagonal-midpoints',
        cycle: ['C', 'B', 'A1', 'D1'],
        point: p4,
      },
      revision: 1,
      premises: [
        { producer: 17, output: 1 },
        { producer: 3, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.division-solve',
        equations: [
          {
            point: p4,
            a: 'B',
            b: 'D1',
          },
        ],
        target: {
          point: 'D1',
          a: p4,
          b: 'B',
        },
      },
      revision: 1,
      premises: [{ producer: 18, output: 0 }],
    },
    {
      binding: {
        kind: 'area.triangle-homothety',
        apex: p4,
        first: ['A', 'D1', 'C'],
        second: ['C1', 'B', 'A1'],
      },
      revision: 1,
      premises: [
        { producer: 16, output: 0 },
        { producer: 7, output: 0 },
        { producer: 19, output: 0 },
        { producer: 6, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'area.triangle-homothety',
        apex: 'A1',
        first: [p1, p2, p4],
        second: ['A', 'D1', 'C'],
      },
      revision: 1,
      premises: [
        { producer: 20, output: 0 },
        { producer: 5, output: 0 },
        { producer: 4, output: 0 },
        { producer: 3, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'construction.midpoint',
        point: p3,
        a: 'C1',
        b: 'D1',
      },
      revision: 1,
      premises: [],
    },
    {
      binding: { kind: 'source.admit', source: 'definition.K' },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'area.triangle-homothety',
        apex: 'C1',
        first: [p3, 'K', p4],
        second: ['D1', 'C', 'A'],
      },
      revision: 1,
      premises: [
        { producer: 20, output: 0 },
        { producer: 22, output: 0 },
        { producer: 23, output: 0 },
        { producer: 2, output: 0 },
      ],
    },
    {
      binding: { kind: 'section.plane-definition', plane: 'plane:["K","M","N"]' },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'incidence.line-in-plane',
        line: ['M', 'N'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 25, output: 0 },
        { producer: 25, output: 1 },
      ],
    },
    {
      binding: {
        kind: 'section.direction-contained',
        line: ['M', 'N'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [{ producer: 26, output: 0 }],
    },
    {
      binding: { kind: 'source.admit', source: 'definition.M' },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'section.native-face',
        cycle: ['A', 'B', 'C', 'D'],
        plane: 'plane:["A","B","C"]',
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'section.noncollinear',
        cycle: ['A', 'B', 'C', 'D'],
        triangle: ['B', 'C', 'A'],
      },
      revision: 1,
      premises: [{ producer: 29, output: 0 }],
    },
    {
      binding: { kind: 'source.admit', source: 'definition.N' },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'section.thales-converse',
        apex: 'B',
        first: ['C', 'A'],
        second: ['N', 'M'],
      },
      revision: 1,
      premises: [
        { producer: 30, output: 0 },
        { producer: 31, output: 0 },
        { producer: 28, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.direction-transfer',
        line: ['C', 'A'],
        reference: ['N', 'M'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 32, output: 0 },
        { producer: 27, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.direction-transfer',
        line: ['C1', 'A1'],
        reference: ['C', 'A'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 1, output: 3 },
        { producer: 33, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'parallel.midpoint-transfer',
        a: 'C1',
        b: 'C',
        p: 'A1',
        q: 'A',
        h: 'K',
        m: p1,
      },
      revision: 1,
      premises: [
        { producer: 0, output: 26 },
        { producer: 23, output: 0 },
        { producer: 5, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.parallel-membership',
        point: p1,
        through: 'K',
        direction: ['C1', 'A1'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 25, output: 2 },
        { producer: 35, output: 1 },
        { producer: 34, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'incidence.affine',
        point: 'N',
        carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' },
      },
      revision: 1,
      premises: [
        { producer: 31, output: 0 },
        { producer: 29, output: 2 },
        { producer: 29, output: 3 },
      ],
    },
    {
      binding: {
        kind: 'incidence.affine',
        point: 'M',
        carrier: { kind: 'plane', plane: 'plane:["A","B","C"]' },
      },
      revision: 1,
      premises: [
        { producer: 28, output: 0 },
        { producer: 29, output: 1 },
        { producer: 29, output: 2 },
      ],
    },
    {
      binding: {
        kind: 'position.native-outside',
        point: 'C1',
        plane: 'plane:["A","B","C"]',
        face: ['A', 'B', 'C', 'D'],
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'position.division-outside',
        point: 'K',
        a: 'C',
        b: 'C1',
        plane: 'plane:["A","B","C"]',
      },
      revision: 1,
      premises: [
        { producer: 23, output: 0 },
        { producer: 29, output: 3 },
        { producer: 39, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'incidence.noncollinear-plane',
        triangle: ['N', 'M', 'K'],
        plane: 'plane:["A","B","C"]',
      },
      revision: 1,
      premises: [
        { producer: 37, output: 0 },
        { producer: 38, output: 0 },
        { producer: 40, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'incidence.definition',
        point: 'D1',
        carrier: { kind: 'line', line: ['C1', 'D1'] },
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'incidence.definition',
        point: 'C1',
        carrier: { kind: 'line', line: ['C1', 'D1'] },
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'incidence.affine',
        point: p3,
        carrier: { kind: 'line', line: ['C1', 'D1'] },
      },
      revision: 1,
      premises: [
        { producer: 22, output: 0 },
        { producer: 43, output: 0 },
        { producer: 42, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'incidence.definition',
        point: 'A',
        carrier: { kind: 'line', line: ['A', 'A1'] },
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'incidence.definition',
        point: 'A1',
        carrier: { kind: 'line', line: ['A', 'A1'] },
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'incidence.affine',
        point: p1,
        carrier: { kind: 'line', line: ['A', 'A1'] },
      },
      revision: 1,
      premises: [
        { producer: 5, output: 0 },
        { producer: 45, output: 0 },
        { producer: 46, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.noncollinear',
        cycle: ['C', 'B', 'A1', 'D1'],
        triangle: ['A1', 'C', 'D1'],
      },
      revision: 1,
      premises: [{ producer: 17, output: 0 }],
    },
    {
      binding: {
        kind: 'section.thales-converse',
        apex: 'A1',
        first: ['C', 'D1'],
        second: [p4, p2],
      },
      revision: 1,
      premises: [
        { producer: 48, output: 0 },
        { producer: 3, output: 0 },
        { producer: 4, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.noncollinear',
        cycle: ['C1', 'C', 'A', 'A1'],
        triangle: ['C1', 'C', 'A'],
      },
      revision: 1,
      premises: [{ producer: 1, output: 0 }],
    },
    {
      binding: {
        kind: 'section.thales-converse',
        apex: 'C1',
        first: ['C', 'A'],
        second: ['K', p4],
      },
      revision: 1,
      premises: [
        { producer: 50, output: 0 },
        { producer: 23, output: 0 },
        { producer: 2, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.parallel-membership',
        point: p4,
        through: 'K',
        direction: ['C', 'A'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 25, output: 2 },
        { producer: 51, output: 0 },
        { producer: 33, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.noncollinear',
        cycle: ['C', 'B', 'A1', 'D1'],
        triangle: ['C', 'B', 'A1'],
      },
      revision: 1,
      premises: [{ producer: 17, output: 0 }],
    },
    {
      binding: {
        kind: 'section.thales-converse',
        apex: 'C',
        first: ['B', 'A1'],
        second: ['N', p4],
      },
      revision: 1,
      premises: [
        { producer: 53, output: 0 },
        { producer: 31, output: 0 },
        { producer: 3, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'incidence.line-in-plane',
        line: ['N', p4],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 25, output: 1 },
        { producer: 52, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.direction-contained',
        line: ['N', p4],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [{ producer: 55, output: 0 }],
    },
    {
      binding: {
        kind: 'section.direction-transfer',
        line: ['B', 'A1'],
        reference: ['N', p4],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 54, output: 0 },
        { producer: 56, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.direction-transfer',
        line: ['C', 'D1'],
        reference: ['B', 'A1'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 17, output: 3 },
        { producer: 57, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.parallel-membership',
        point: p2,
        through: p4,
        direction: ['C', 'D1'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 52, output: 0 },
        { producer: 49, output: 0 },
        { producer: 58, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'incidence.definition',
        point: 'D1',
        carrier: { kind: 'line', line: ['A1', 'D1'] },
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'incidence.definition',
        point: 'A1',
        carrier: { kind: 'line', line: ['A1', 'D1'] },
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'incidence.affine',
        point: p2,
        carrier: { kind: 'line', line: ['A1', 'D1'] },
      },
      revision: 1,
      premises: [
        { producer: 4, output: 0 },
        { producer: 61, output: 0 },
        { producer: 60, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.native-face',
        cycle: ['B', 'C', 'C1', 'B1'],
        plane: 'plane:["B","C","C1"]',
      },
      revision: 1,
      premises: [],
    },
    {
      binding: {
        kind: 'section.noncollinear',
        cycle: ['B', 'C', 'C1', 'B1'],
        triangle: ['C', 'C1', 'B'],
      },
      revision: 1,
      premises: [{ producer: 63, output: 0 }],
    },
    {
      binding: {
        kind: 'section.thales-converse',
        apex: 'C',
        first: ['C1', 'B'],
        second: ['K', 'N'],
      },
      revision: 1,
      premises: [
        { producer: 64, output: 0 },
        { producer: 23, output: 0 },
        { producer: 31, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'incidence.line-in-plane',
        line: ['K', 'N'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 25, output: 2 },
        { producer: 25, output: 1 },
      ],
    },
    {
      binding: {
        kind: 'section.direction-contained',
        line: ['K', 'N'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [{ producer: 66, output: 0 }],
    },
    {
      binding: {
        kind: 'section.direction-transfer',
        line: ['C1', 'B'],
        reference: ['K', 'N'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 65, output: 0 },
        { producer: 67, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'parallel.midpoint-transfer',
        a: 'C1',
        b: 'D1',
        p: 'B',
        q: 'A',
        h: p3,
        m: 'M',
      },
      revision: 1,
      premises: [
        { producer: 0, output: 4 },
        { producer: 22, output: 0 },
        { producer: 28, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.parallel-membership',
        point: p3,
        through: 'M',
        direction: ['C1', 'B'],
        plane: 'plane:["K","M","N"]',
      },
      revision: 1,
      premises: [
        { producer: 25, output: 0 },
        { producer: 69, output: 1 },
        { producer: 68, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.boundary',
        plane: 'plane:["K","M","N"]',
        cycle: ['K', 'N', 'M', p1, p2, p3],
        placements: [
          { point: p2, edge: ['A1', 'D1'] },
          { point: p1, edge: ['A', 'A1'] },
          { point: p3, edge: ['C1', 'D1'] },
          { point: 'M', edge: ['A', 'B'] },
          { point: 'N', edge: ['B', 'C'] },
          { point: 'K', edge: ['C', 'C1'] },
        ],
        faces: [
          ['B', 'C', 'C1', 'B1'],
          ['A', 'B', 'C', 'D'],
          ['A', 'B', 'B1', 'A1'],
          ['D', 'A', 'A1', 'D1'],
          ['A1', 'B1', 'C1', 'D1'],
          ['C', 'D', 'D1', 'C1'],
        ],
      },
      revision: 1,
      premises: [
        { producer: 25, output: 2 },
        { producer: 25, output: 1 },
        { producer: 25, output: 0 },
        { producer: 36, output: 0 },
        { producer: 59, output: 0 },
        { producer: 70, output: 0 },
        { producer: 23, output: 0 },
        { producer: 31, output: 0 },
        { producer: 28, output: 0 },
        { producer: 5, output: 0 },
        { producer: 47, output: 0 },
        { producer: 4, output: 0 },
        { producer: 62, output: 0 },
        { producer: 22, output: 0 },
        { producer: 44, output: 0 },
        { producer: 41, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'area.triangle-homothety',
        apex: 'B',
        first: ['N', 'M', p4],
        second: ['C', 'A', 'D1'],
      },
      revision: 1,
      premises: [
        { producer: 20, output: 0 },
        { producer: 31, output: 0 },
        { producer: 28, output: 0 },
        { producer: 18, output: 0 },
      ],
    },
    {
      binding: { kind: 'section.parallelogram', cycle: ['C1', 'D1', 'A', 'B'] },
      revision: 1,
      premises: [{ producer: 0, output: 4 }],
    },
    {
      binding: {
        kind: 'section.parallelogram-bimedian',
        cycle: ['C1', 'D1', 'A', 'B'],
        centre: p4,
        first: p3,
        second: 'M',
      },
      revision: 2,
      premises: [
        { producer: 73, output: 1 },
        { producer: 2, output: 0 },
        { producer: 22, output: 0 },
        { producer: 28, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'area.triangle-homothety',
        apex: 'D1',
        first: [p2, p3, p4],
        second: ['A1', 'C1', 'B'],
      },
      revision: 1,
      premises: [
        { producer: 16, output: 0 },
        { producer: 4, output: 0 },
        { producer: 22, output: 0 },
        { producer: 18, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'area.triangle-homothety',
        apex: 'A',
        first: ['M', p1, p4],
        second: ['B', 'A1', 'C1'],
      },
      revision: 1,
      premises: [
        { producer: 16, output: 0 },
        { producer: 28, output: 0 },
        { producer: 5, output: 0 },
        { producer: 2, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'area.triangle-homothety',
        apex: 'C',
        first: ['K', 'N', p4],
        second: ['C1', 'B', 'A1'],
      },
      revision: 1,
      premises: [
        { producer: 16, output: 0 },
        { producer: 23, output: 0 },
        { producer: 31, output: 0 },
        { producer: 3, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.area-interior-fan',
        cycle: ['K', 'N', 'M', p1, p2, p3],
        centre: p4,
        diagonal: [p3, 'M'],
      },
      revision: 1,
      premises: [
        { producer: 71, output: 1 },
        { producer: 74, output: 0 },
        { producer: 77, output: 0 },
        { producer: 72, output: 0 },
        { producer: 76, output: 0 },
        { producer: 21, output: 0 },
        { producer: 75, output: 0 },
        { producer: 24, output: 0 },
      ],
    },
    {
      binding: {
        kind: 'section.area-goal',
        plane: 'plane:["K","M","N"]',
        cycle: ['K', 'N', 'M', p1, p2, p3],
      },
      revision: 1,
      premises: [
        { producer: 71, output: 0 },
        { producer: 78, output: 0 },
      ],
    },
  ],
  root: { producer: 79, output: 0 },
} satisfies CheckedSectionWitness;
