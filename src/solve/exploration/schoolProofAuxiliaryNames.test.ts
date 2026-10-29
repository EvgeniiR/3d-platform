/** Actual ordinary rival arguments exercise naming across root replacement, separately from interior replacement contracts. */
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { escapeName, plainName } from '../../math/format';
import { activeCompetitionScope, withCompetitionScope } from '../claim/competitionScope';
import { competitionKey } from '../claim/competitionScope';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { ORDINARY_CONSTRUCTOR_FRAME } from '../planning/ordinaryConstructorFrame';
import { applicationId, auxiliaryId, freezeSnapshot, immutable, planeId, factKey } from '../claim/identity';
import { searchLimits } from '../claim/replay';
import type { Application, EvidenceRef, PlaneRecord, PointDefinition, RuleBinding } from '../claim/types';
import { proofSemanticSignature } from '../claim/proofQuality';
import { checkPrintedProof } from '../claim/presentationFinalize';
import { stableKey } from '../claim/identity';
import { prepareAngle } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { solvePreparedAngle } from '../angles/solve';
import { renderAngleSolution } from '../angles/templates';
import type { PreparedAngleTask } from '../angles/types';
import * as solvers from '../solvers';
import { answerKey } from '../types';
import { world } from '../worlds.testSupport';
import { adoptSchoolProofs } from './index';
import { createSchoolProofProvider, registerSchoolProofSession } from './schoolProofProvider';
import type { SchoolProofTransfer } from './schoolProofSearchTypes';
import { createGuidedSession } from './session';
import { expectOk, walkToCompletion } from './schoolProofExploration.testSupport';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

interface WitnessFixture {
  readonly definitions: Readonly<Record<string, PointDefinition>>;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly steps: readonly { readonly binding: RuleBinding; readonly premises: readonly (readonly [number, number])[] }[];
  readonly root: readonly [number, number];
}

/** Two original theorem programs; every output is recomputed, never stored as fixture authority. */
function projectionWitness(): WitnessFixture {
  const point0 = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' });
  const point2 = auxiliaryId({ kind: 'foot-line', point: 'C', line: ['D', 'S'] });
  const point1 = auxiliaryId({ kind: 'foot-line', point: 'A', line: ['C', point2] });
  const plane0 = planeId(['S', 'C', 'D']);
  const plane1 = planeId(['A', 'B', 'C']);
  const plane2 = planeId(['A', point2, 'C']);
  return {
    definitions: {
      [point0]: { kind: 'midpoint', a: 'A', b: 'C' },
      [point1]: { kind: 'foot-line', point: 'A', line: ['C', point2] },
      [point2]: { kind: 'foot-line', point: 'C', line: ['D', 'S'] },
    },
    planes: {
      [plane0]: { triple: ['S', 'C', 'D'], displayOrder: ['S', 'C', 'D'] },
      [plane1]: { triple: ['A', 'B', 'C'] },
      [plane2]: { triple: ['A', point2, 'C'] },
    },
    steps: [
      { binding: { kind: 'incidence.definition', point: 'D', carrier: { kind: 'plane', plane: plane0 } }, premises: [] },
      { binding: { kind: 'construction.foot-line', point: 'C', line: ['D', 'S'], foot: point2 }, premises: [] },
      { binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: plane2 } }, premises: [[1, 0]] },
      { binding: { kind: 'incidence.definition', point: point2, carrier: { kind: 'plane', plane: plane2 } }, premises: [[1, 0]] },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['A', point2], plane: plane2 },
        premises: [
          [2, 0],
          [3, 0],
        ],
      },
      { binding: { kind: 'construction.midpoint', point: point0, a: 'A', b: 'C' }, premises: [] },
      {
        binding: { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D'], planes: [plane1, plane0] },
        premises: [],
      },
      {
        binding: { kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D'], centre: point0 },
        premises: [
          [6, 0],
          [5, 0],
        ],
      },
      { binding: { kind: 'source.admit', source: 'template.side.0' }, premises: [] },
      {
        binding: { kind: 'regular.radius', cycle: ['A', 'B', 'C', 'D'], centre: point0, vertex: 'C' },
        premises: [
          [6, 0],
          [7, 0],
          [8, 0],
        ],
      },
      { binding: { kind: 'pyramid.height-direction', apex: 'S', centre: point0, base: plane1 }, premises: [[7, 0]] },
      { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: plane1 } }, premises: [] },
      { binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: plane1 } }, premises: [] },
      {
        binding: { kind: 'incidence.affine', point: point0, carrier: { kind: 'plane', plane: plane1 } },
        premises: [
          [5, 0],
          [12, 0],
          [11, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['C', point0], plane: plane1 },
        premises: [
          [11, 0],
          [13, 0],
        ],
      },
      {
        binding: { kind: 'perpendicular.plane-direction', normal: ['S', point0], line: ['C', point0], plane: plane1 },
        premises: [
          [10, 0],
          [14, 0],
        ],
      },
      { binding: { kind: 'pyramid.stated-height', apex: 'S', centre: point0, base: plane1 }, premises: [[7, 0]] },
      {
        binding: { kind: 'metric.pythagoras', at: point0, a: 'S', b: 'C' },
        premises: [
          [15, 0],
          [16, 0],
          [9, 0],
        ],
      },
      {
        binding: { kind: 'regular.radius', cycle: ['A', 'B', 'C', 'D'], centre: point0, vertex: 'D' },
        premises: [
          [6, 0],
          [7, 0],
          [8, 0],
        ],
      },
      { binding: { kind: 'source.admit', source: 'template.base.3' }, premises: [] },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['D', point0], plane: plane1 },
        premises: [
          [19, 0],
          [13, 0],
        ],
      },
      {
        binding: { kind: 'perpendicular.plane-direction', normal: ['S', point0], line: ['D', point0], plane: plane1 },
        premises: [
          [10, 0],
          [20, 0],
        ],
      },
      {
        binding: { kind: 'metric.pythagoras', at: point0, a: 'S', b: 'D' },
        premises: [
          [21, 0],
          [16, 0],
          [18, 0],
        ],
      },
      { binding: { kind: 'source.admit', source: 'template.side.2' }, premises: [] },
      {
        binding: { kind: 'metric.foot-line-lengths', point: 'C', a: 'D', b: 'S', foot: point2 },
        premises: [
          [1, 0],
          [22, 0],
          [23, 0],
          [17, 0],
        ],
      },
      {
        binding: { kind: 'metric.division-length', point: point2, a: 'D', b: 'S' },
        premises: [
          [24, 0],
          [22, 0],
        ],
      },
      { binding: { kind: 'source.admit', source: 'template.side.3' }, premises: [] },
      {
        binding: { kind: 'regular.radius', cycle: ['A', 'B', 'C', 'D'], centre: point0, vertex: 'A' },
        premises: [
          [6, 0],
          [7, 0],
          [8, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } }, premises: [] },
      { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['A', 'C'] } }, premises: [] },
      {
        binding: { kind: 'incidence.affine', point: point0, carrier: { kind: 'line', line: ['A', 'C'] } },
        premises: [
          [5, 0],
          [28, 0],
          [29, 0],
        ],
      },
      {
        binding: { kind: 'parallel.on-line', first: ['A', point0], second: ['A', 'C'] },
        premises: [
          [28, 0],
          [30, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['A', 'C'], plane: plane1 },
        premises: [
          [12, 0],
          [11, 0],
        ],
      },
      {
        binding: { kind: 'perpendicular.plane-direction', normal: ['S', point0], line: ['A', 'C'], plane: plane1 },
        premises: [
          [10, 0],
          [32, 0],
        ],
      },
      {
        binding: { kind: 'parallel.perpendicular-transfer', first: ['A', 'C'], second: ['A', point0], normal: ['S', point0] },
        premises: [
          [31, 0],
          [33, 0],
        ],
      },
      {
        binding: { kind: 'metric.pythagoras', at: point0, a: 'A', b: 'S' },
        premises: [
          [34, 0],
          [27, 0],
          [16, 0],
        ],
      },
      {
        binding: { kind: 'metric.affine-length', point: point2, a: 'D', b: 'S', vertex: 'A' },
        premises: [
          [24, 0],
          [26, 0],
          [35, 0],
          [22, 0],
        ],
      },
      {
        binding: { kind: 'metric.pythagoras-converse', at: point2, a: 'A', b: 'D' },
        premises: [
          [36, 0],
          [25, 0],
          [26, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['D', 'S'] } }, premises: [] },
      {
        binding: { kind: 'parallel.on-line', first: ['D', point2], second: ['D', 'S'] },
        premises: [
          [38, 0],
          [1, 1],
        ],
      },
      {
        binding: { kind: 'parallel.perpendicular-transfer', first: ['D', point2], second: ['D', 'S'], normal: ['A', point2] },
        premises: [
          [39, 0],
          [37, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: plane2 } }, premises: [[1, 0]] },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['C', point2], plane: plane2 },
        premises: [
          [41, 0],
          [3, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: point2, carrier: { kind: 'line', line: ['A', point2] } }, premises: [[1, 0]] },
      { binding: { kind: 'incidence.definition', point: point2, carrier: { kind: 'line', line: ['C', point2] } }, premises: [[1, 0]] },
      {
        binding: {
          kind: 'perpendicular.two-directions',
          line: ['D', 'S'],
          first: ['A', point2],
          second: ['C', point2],
          plane: plane2,
          intersection: point2,
        },
        premises: [
          [40, 0],
          [1, 2],
          [4, 0],
          [42, 0],
          [43, 0],
          [44, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: plane0 } }, premises: [] },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['D', 'S'], plane: plane0 },
        premises: [
          [0, 0],
          [46, 0],
        ],
      },
      {
        binding: { kind: 'perpendicular.planes', first: plane0, second: plane2, line: ['D', 'S'] },
        premises: [
          [47, 0],
          [45, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: plane0 } }, premises: [] },
      {
        binding: { kind: 'incidence.point-on-contained-line', point: point2, line: ['D', 'S'], plane: plane0 },
        premises: [
          [1, 1],
          [47, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['C', point2], plane: plane0 },
        premises: [
          [49, 0],
          [50, 0],
        ],
      },
      { binding: { kind: 'construction.foot-line', point: 'A', line: ['C', point2], foot: point1 }, premises: [[1, 0]] },
      { binding: { kind: 'incidence.definition', point: point1, carrier: { kind: 'line', line: ['A', point1] } }, premises: [[52, 0]] },
      {
        binding: { kind: 'incidence.point-on-contained-line', point: point1, line: ['C', point2], plane: plane2 },
        premises: [
          [52, 1],
          [42, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['A', point1], plane: plane2 },
        premises: [
          [2, 0],
          [54, 0],
        ],
      },
      {
        binding: {
          kind: 'perpendicular.plane-section',
          first: plane2,
          second: plane0,
          edge: ['C', point2],
          line: ['A', point1],
          at: point1,
        },
        premises: [
          [48, 0],
          [42, 0],
          [51, 0],
          [55, 0],
          [52, 2],
          [52, 1],
          [53, 0],
        ],
      },
      {
        binding: { kind: 'incidence.point-on-contained-line', point: point1, line: ['C', point2], plane: plane0 },
        premises: [
          [52, 1],
          [51, 0],
        ],
      },
      {
        binding: { kind: 'projection.foot-plane', point: 'A', foot: point1, plane: plane0 },
        premises: [
          [57, 0],
          [56, 0],
        ],
      },
      { binding: { kind: 'source.admit', source: 'template.side.1' }, premises: [] },
      {
        binding: { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' },
        premises: [
          [6, 1],
          [8, 0],
          [59, 0],
        ],
      },
      {
        binding: { kind: 'metric.foot-line-lengths', point: 'A', a: 'C', b: point2, foot: point1 },
        premises: [
          [52, 0],
          [24, 1],
          [60, 0],
          [36, 0],
        ],
      },
      {
        binding: { kind: 'metric.affine-length', point: point1, a: 'C', b: point2, vertex: 'D' },
        premises: [
          [61, 0],
          [23, 0],
          [25, 0],
          [24, 1],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['D', point1], plane: plane0 },
        premises: [
          [0, 0],
          [57, 0],
        ],
      },
      {
        binding: { kind: 'perpendicular.plane-direction', normal: ['A', point1], line: ['D', point1], plane: plane0 },
        premises: [
          [56, 0],
          [63, 0],
        ],
      },
      {
        binding: { kind: 'angle.right-tangent', at: 'D', a: 'A', b: point1, right: point1 },
        premises: [
          [64, 0],
          [61, 1],
          [62, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'D'] } }, premises: [] },
      { binding: { kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['A', 'D'] } }, premises: [] },
      {
        binding: { kind: 'angle.line-plane-projection', line: ['A', 'D'], plane: plane0, at: 'D', far: 'A', foot: point1 },
        premises: [
          [0, 0],
          [67, 0],
          [66, 0],
          [58, 0],
          [65, 0],
        ],
      },
    ],
    root: [68, 0],
  };
}
function distanceWitness(): WitnessFixture {
  const point0 = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' });
  const point1 = auxiliaryId({ kind: 'midpoint', a: 'C', b: 'D' });
  const point2 = auxiliaryId({ kind: 'foot-line', point: point0, line: ['S', point1] });
  const plane0 = planeId([point0, 'S', point1]);
  const plane1 = planeId(['A', 'B', 'C']);
  const plane2 = planeId(['S', 'C', 'D']);
  const plane3 = planeId(['S', 'A', 'B']);
  const plane4 = planeId(['S', 'B', 'C']);
  const plane5 = planeId(['S', 'D', 'A']);
  return {
    definitions: {
      [point0]: { kind: 'midpoint', a: 'A', b: 'C' },
      [point1]: { kind: 'midpoint', a: 'C', b: 'D' },
      [point2]: { kind: 'foot-line', point: point0, line: ['S', point1] },
    },
    planes: {
      [plane0]: { triple: [point0, 'S', point1] },
      [plane1]: { triple: ['A', 'B', 'C'] },
      [plane2]: { triple: ['S', 'C', 'D'], displayOrder: ['S', 'C', 'D'] },
      [plane3]: { triple: ['S', 'A', 'B'] },
      [plane4]: { triple: ['S', 'B', 'C'] },
      [plane5]: { triple: ['S', 'D', 'A'] },
    },
    steps: [
      { binding: { kind: 'incidence.definition', point: 'D', carrier: { kind: 'plane', plane: plane2 } }, premises: [] },
      { binding: { kind: 'incidence.definition', point: 'D', carrier: { kind: 'line', line: ['A', 'D'] } }, premises: [] },
      { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: plane2 } }, premises: [] },
      { binding: { kind: 'construction.midpoint', point: point0, a: 'A', b: 'C' }, premises: [] },
      { binding: { kind: 'construction.midpoint', point: point1, a: 'C', b: 'D' }, premises: [] },
      {
        binding: { kind: 'incidence.affine', point: point1, carrier: { kind: 'plane', plane: plane2 } },
        premises: [
          [4, 0],
          [2, 0],
          [0, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: plane2 } }, premises: [] },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['S', point1], plane: plane2 },
        premises: [
          [6, 0],
          [5, 0],
        ],
      },
      {
        binding: { kind: 'incidence.definition', point: 'S', carrier: { kind: 'plane', plane: plane0 } },
        premises: [
          [3, 0],
          [4, 0],
        ],
      },
      {
        binding: { kind: 'incidence.definition', point: point1, carrier: { kind: 'plane', plane: plane0 } },
        premises: [
          [3, 0],
          [4, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['S', point1], plane: plane0 },
        premises: [
          [8, 0],
          [9, 0],
        ],
      },
      {
        binding: { kind: 'construction.foot-line', point: point0, line: ['S', point1], foot: point2 },
        premises: [
          [3, 0],
          [4, 0],
        ],
      },
      {
        binding: { kind: 'incidence.point-on-contained-line', point: point2, line: ['S', point1], plane: plane0 },
        premises: [
          [11, 1],
          [10, 0],
        ],
      },
      {
        binding: { kind: 'incidence.definition', point: point0, carrier: { kind: 'plane', plane: plane0 } },
        premises: [
          [3, 0],
          [4, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: [point0, point2], plane: plane0 },
        premises: [
          [13, 0],
          [12, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['C', 'D'], plane: plane2 },
        premises: [
          [2, 0],
          [0, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['S', point0], plane: plane0 },
        premises: [
          [8, 0],
          [13, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: [point0, point1], plane: plane0 },
        premises: [
          [13, 0],
          [9, 0],
        ],
      },
      {
        binding: {
          kind: 'definition.regular-base',
          source: 'figure',
          cycle: ['A', 'B', 'C', 'D'],
          planes: [plane1, plane3, plane5, plane4, plane2],
        },
        premises: [],
      },
      {
        binding: { kind: 'regular.centre', cycle: ['A', 'B', 'C', 'D'], centre: point0 },
        premises: [
          [18, 0],
          [3, 0],
        ],
      },
      { binding: { kind: 'source.admit', source: 'template.side.2' }, premises: [] },
      {
        binding: { kind: 'regular.radius', cycle: ['A', 'B', 'C', 'D'], centre: point0, vertex: 'A', sideMidpoint: point1 },
        premises: [
          [18, 0],
          [19, 0],
          [4, 0],
          [20, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: point0, carrier: { kind: 'line', line: ['S', point0] } }, premises: [[3, 0]] },
      { binding: { kind: 'source.admit', source: 'template.base.3' }, premises: [] },
      { binding: { kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane: plane1 } }, premises: [] },
      {
        binding: { kind: 'incidence.line-in-plane', line: ['C', 'D'], plane: plane1 },
        premises: [
          [24, 0],
          [23, 0],
        ],
      },
      { binding: { kind: 'pyramid.height-direction', apex: 'S', centre: point0, base: plane1 }, premises: [[19, 0]] },
      {
        binding: { kind: 'perpendicular.plane-direction', normal: ['S', point0], line: ['C', 'D'], plane: plane1 },
        premises: [
          [26, 0],
          [25, 0],
        ],
      },
      {
        binding: { kind: 'incidence.definition', point: point0, carrier: { kind: 'line', line: [point0, point1] } },
        premises: [
          [3, 0],
          [4, 0],
        ],
      },
      {
        binding: {
          kind: 'perpendicular.two-directions',
          line: ['C', 'D'],
          first: ['S', point0],
          second: [point0, point1],
          plane: plane0,
          intersection: point0,
        },
        premises: [
          [27, 0],
          [21, 1],
          [16, 0],
          [17, 0],
          [22, 0],
          [28, 0],
        ],
      },
      {
        binding: { kind: 'perpendicular.planes', first: plane2, second: plane0, line: ['C', 'D'] },
        premises: [
          [15, 0],
          [29, 0],
        ],
      },
      {
        binding: { kind: 'incidence.definition', point: point2, carrier: { kind: 'line', line: [point0, point2] } },
        premises: [
          [3, 0],
          [11, 0],
        ],
      },
      {
        binding: {
          kind: 'perpendicular.plane-section',
          first: plane0,
          second: plane2,
          edge: ['S', point1],
          line: [point0, point2],
          at: point2,
        },
        premises: [
          [30, 0],
          [10, 0],
          [7, 0],
          [14, 0],
          [11, 2],
          [11, 1],
          [31, 0],
        ],
      },
      {
        binding: { kind: 'incidence.point-on-contained-line', point: point2, line: ['S', point1], plane: plane2 },
        premises: [
          [11, 1],
          [7, 0],
        ],
      },
      {
        binding: { kind: 'projection.foot-plane', point: point0, plane: plane2, foot: point2 },
        premises: [
          [33, 0],
          [32, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'plane', plane: plane1 } }, premises: [] },
      {
        binding: { kind: 'incidence.affine', point: point0, carrier: { kind: 'plane', plane: plane1 } },
        premises: [
          [3, 0],
          [35, 0],
          [24, 0],
        ],
      },
      {
        binding: { kind: 'incidence.affine', point: point1, carrier: { kind: 'plane', plane: plane1 } },
        premises: [
          [4, 0],
          [24, 0],
          [23, 0],
        ],
      },
      {
        binding: { kind: 'incidence.line-in-plane', line: [point0, point1], plane: plane1 },
        premises: [
          [36, 0],
          [37, 0],
        ],
      },
      {
        binding: { kind: 'perpendicular.plane-direction', normal: ['S', point0], line: [point0, point1], plane: plane1 },
        premises: [
          [26, 0],
          [38, 0],
        ],
      },
      { binding: { kind: 'pyramid.stated-height', apex: 'S', centre: point0, base: plane1 }, premises: [[19, 0]] },
      {
        binding: { kind: 'metric.pythagoras', at: point0, a: 'S', b: point1 },
        premises: [
          [39, 0],
          [40, 0],
          [21, 2],
        ],
      },
      {
        binding: { kind: 'metric.foot-line-lengths', point: point0, a: 'S', b: point1, foot: point2 },
        premises: [
          [11, 0],
          [41, 0],
          [40, 0],
          [21, 2],
        ],
      },
      {
        binding: { kind: 'distance.from-foot', point: point0, plane: plane2, foot: point2 },
        premises: [
          [34, 0],
          [42, 1],
        ],
      },
      {
        binding: { kind: 'distance.affine-scale', point: point0, a: 'C', b: 'A', plane: plane2, inverse: true },
        premises: [
          [2, 0],
          [3, 0],
          [43, 0],
        ],
      },
      { binding: { kind: 'incidence.definition', point: 'A', carrier: { kind: 'line', line: ['A', 'D'] } }, premises: [] },
      { binding: { kind: 'source.admit', source: 'template.side.3' }, premises: [] },
      {
        binding: { kind: 'angle.line-plane-distance', line: ['A', 'D'], plane: plane2, at: 'D', far: 'A' },
        premises: [
          [0, 0],
          [1, 0],
          [45, 0],
          [44, 0],
          [46, 0],
        ],
      },
    ],
    root: [47, 0],
  };
}
function retainedProjection(task: PreparedAngleTask, transfer: boolean) {
  if (!task.incremental) throw Error('The original angle source is required');
  const fixture = transfer ? distanceWitness() : projectionWitness(),
    { id: _id, ...source } = task.incremental.source;
  const declared = freezeSnapshot({ ...source, planes: { ...source.planes, ...fixture.planes } });
  const admitted = admitConstructionWorld(
    declared,
    Object.fromEntries(
      Object.entries(fixture.definitions).map(([id, definition]) => [
        id,
        {
          origin: 'auxiliary' as const,
          definition,
          preferredName:
            definition.kind === 'foot-line'
              ? 'H'
              : definition.kind === 'midpoint' && definition.a === 'A' && definition.b === 'C'
                ? 'O'
                : 'M',
        },
      ]),
    ),
    ORDINARY_CONSTRUCTOR_FRAME,
  );
  if (!admitted.ok) throw Error(admitted.reason);
  const snapshot = admitted.snapshot,
    applications: Application[] = [];
  for (const step of fixture.steps) {
    const rule = ANGLE_RULES.find((rule) => rule.id === step.binding.kind);
    if (!rule) throw Error(`Missing original theorem ${step.binding.kind}`);
    const premises: EvidenceRef[] = step.premises.map(([producer, output]) => {
      const app = applications[producer];
      if (!app?.outputs[output]) throw Error('The semantic witness has a missing or late premise');
      return { app: app.id, output, fact: factKey(app.outputs[output]) };
    });
    const checked = rule.check(
      snapshot,
      step.binding,
      step.premises.map(([producer, output]) => applications[producer].outputs[output]),
    );
    if (!checked) throw Error(`The original theorem rejects ${step.binding.kind}`);
    const data = immutable({ snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding: step.binding, premises, ...checked });
    applications.push(immutable({ ...data, id: applicationId(data) }));
  }
  const [producer, output] = fixture.root,
    root = applications[producer],
    selected = {
      limits: searchLimits(),
      plan: 'ordinary.angle.acyclic-v1',
      snapshot,
      candidate: { root: { app: root.id, output, fact: factKey(root.outputs[output]) }, applications: applications.map((app) => app.id) },
      store: Object.fromEntries(applications.map((app) => [app.id, app])),
    };
  const result = withCompetitionScope({ id: 'publish-original-angle-witness', inject: () => selected }, () =>
    solvePreparedAngle(task, { rules: ANGLE_RULES }),
  );
  if (result.status !== 'proved' || result.finish !== 'semantic-proof') throw Error(`Ordinary argument refused: ${result.status}`);
  const limits = result.attempts.find((attempt) => attempt.id === result.planId)?.allocatedLimits;
  if (!limits) throw Error('No original plan limits');
  const foot = Object.entries(result.rendered.names).find(
    ([id, name]) =>
      name === 'H' && result.snapshot.points[id]?.origin === 'auxiliary' && result.snapshot.points[id].definition.kind === 'foot-line',
  )?.[0];
  if (!foot) throw Error('The ordinary argument does not print its constructed foot as H');
  expect(result.derivation.gaps).toEqual([]);
  if (!transfer) {
    const original = stableKey([result.snapshot, result.proof]);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const printed = renderAngleSolution(result.snapshot, result.proof, ANGLE_RULES, task.question);
      expect(checkPrintedProof(result.proof, printed, result.snapshot).gaps).toEqual([]);
      const app = result.proof.applications.find(
        (app) => app.rule === 'metric.foot-line-lengths' && app.binding.kind === 'metric.foot-line-lengths' && app.binding.foot === foot,
      )!;
      const stage = Object.keys(printed.rendered.diagnostics).find((id) => printed.rendered.diagnostics[id].includes(app.id))!;
      const changed = {
        ...printed,
        solution: {
          ...printed.solution,
          steps: printed.solution.steps.map((step) =>
            step.id === stage ? { ...step, lines: [...step.lines, 'DH=\\dfrac{9\\sqrt{34}}{17}'] } : step,
          ),
        },
      };
      expect(() => checkPrintedProof(result.proof, changed, result.snapshot)).toThrow();
    }
    setAppLocale('en');
    expect(stableKey([result.snapshot, result.proof])).toBe(original);
  }
  const data: SchoolProofTransfer = {
    competition: competitionKey([{ id: result.planId }]),
    plan: result.planId,
    snapshot: result.snapshot,
    candidate: result.candidate,
    store: result.store,
    limits,
    signature: proofSemanticSignature(result.proof),
  };
  return { data, foot, names: result.rendered.names };
}

it('keeps checked worksheet feet H and H1 while a root replacement announces its different foot H2', () => {
  setAppLocale('en');
  const figure = world('pyramid', { n: '4', a: '6', h: '4' }, []);
  const point = (id: string) => figure.points.find((entry) => entry.id === id)!;
  const input = {
    ...figure.input,
    method: 'synthetic' as const,
    slots: { line: ['A', 'D'].map(point), plane: ['S', 'C', 'D'].map(point) },
  };
  const task = prepareAngle('angle-line-plane', input);
  if (task.status !== 'ready') throw Error(`Angle not prepared: ${task.status}`);
  const old = retainedProjection(task, false),
    alternate = retainedProjection(task, true);
  expect(old.foot).not.toBe(alternate.foot);
  expect(old.names[old.foot]).toBe('H');
  expect(alternate.names[alternate.foot]).toBe('H');
  const ordinarySolve = solvers.solve;
  // Steer only acquisition to an actual retained ordinary argument. Every injected
  // proof still passes the ordinary competition, original replay and publication.
  vi.spyOn(solvers, 'solve').mockImplementation((kind, request) => {
    const scope = activeCompetitionScope();
    if (!scope || scope.inject) return ordinarySolve(kind, request);
    return withCompetitionScope(
      { ...scope, inject: (competition) => (competition === alternate.data.competition ? alternate.data : undefined) },
      () => ordinarySolve(kind, request),
    );
  });
  const provider = createSchoolProofProvider({ kind: 'angle-line-plane', input, constraints: { method: 'synthetic' } });
  provider.advance();
  expect(provider.witnesses, provider.stops.join('; ')).toHaveLength(1);
  const session = createGuidedSession(provider);
  registerSchoolProofSession(session, provider);
  const initial = expectOk(session.view());
  const adopted = expectOk(adoptSchoolProofs(session, initial.state, [old.data]));
  expect(adopted.adoption.refused).toEqual([]);
  expect(adopted.adoption.adopted).toBe(1);
  const oldWitness = provider.witnesses.find((witness) => witness.id === old.data.signature)!;
  expect(oldWitness).toBeDefined();
  const done = walkToCompletion(session, adopted.view, (view) =>
    view.choices.findIndex((choice) => oldWitness.projection.macros.some((macro) => provider.sameChoice(macro.action, choice.action))),
  );
  expect(done.status).toBe('complete');
  const before = expectOk(session.complete(done.state));
  expect(before.evidence.names?.[old.foot]).toBe('H');
  const oldFootEvents = done.history.flatMap((entry, index) =>
    entry.kind === 'perform'
      ? (entry.explanation.drawing?.points ?? [])
          .filter((entry) => /^H(?:1)?$/.test(plainName(entry.name)))
          .map((point) => ({ point, index }))
      : [],
  );
  expect(oldFootEvents.map(({ point }) => plainName(point.name)).sort()).toEqual(['H', 'H1']);
  const focused = expectOk(session.view(done.state, done.outline!.root));
  const alternative = focused.choices.find(
    (choice) => choice.kind === 'replace-method' && choice.action.rule === 'angle.line-plane-distance',
  );
  expect(alternative).toBeDefined();
  const replaced = expectOk(session.choose(focused.state, alternative!.ref));
  const event = replaced.history.at(-1)!;
  expect(event.kind).toBe('replace');
  if (event.kind !== 'replace') throw Error('No replacement event');
  expect(replaced.history.slice(0, done.history.length)).toEqual(done.history);
  const completed = expectOk(session.complete(replaced.state));
  expect(answerKey(completed.solution)).toBe(answerKey(before.solution));
  expect(completed.evidence.derivation?.gaps).toEqual([]);
  expect(replaced.proofOrder).toContain(replaced.history.length - 1);
  expect(replaced.proofOrder).not.toContain(event.replaces);
  for (const { point, index } of oldFootEvents) {
    expect(replaced.worksheet).toContain(index);
    const historical = replaced.history[index];
    if (historical.kind !== 'perform') throw Error('A checked constructor changed kind');
    expect(historical.explanation.drawing?.points.find((entry) => entry.id === point.id)?.name).toBe(point.name);
  }
  const names = completed.evidence.names!;
  expect(names[alternate.foot]).toBe('H2');
  for (const entry of done.history) {
    if (entry.kind !== 'perform') continue;
    for (const point of entry.explanation.drawing?.points ?? [])
      if (names[point.id] !== undefined) expect(names[point.id]).toBe(point.name);
  }
  for (const id of ['A', 'B', 'C', 'D', 'S']) expect(names[id]).toBe(id);
  const newPoint = event.explanation.drawing?.points.find((point) => point.id === alternate.foot);
  expect(newPoint?.name).toBe('H2');
  const label = escapeName(names[alternate.foot]);
  const announcement = event.explanation.lines.findIndex((line) => line.includes(label));
  expect(announcement).toBeGreaterThanOrEqual(0);
  expect(event.explanation.lines[announcement]).toMatch(/\\in|\\perp/);
  expect(event.explanation.lines.slice(announcement + 1).some((line) => line.includes(label))).toBe(true);
  const oldBoard = new Set(
    done.history.flatMap((entry) => (entry.kind === 'perform' ? (entry.explanation.drawing?.points.map((point) => point.id) ?? []) : [])),
  );
  for (const point of event.explanation.drawing?.points ?? []) {
    expect(point.name).toBe(names[point.id]);
    if (!oldBoard.has(point.id)) expect(event.explanation.lines.some((line) => line.includes(escapeName(point.name)))).toBe(true);
  }
  expect(new Set(Object.values(names).map(plainName)).size).toBe(Object.keys(names).length);
}, 120_000);
