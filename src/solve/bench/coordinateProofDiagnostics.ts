import { checkCoordinatePointAliases } from '../coordinates/pointAliases';
import { plainName } from '../../math/format';
import { isCoordinateC1Binding, requireCoordinateC1Application, requireCoordinateC1Proof } from '../coordinates/c1Compatibility';
/** JSON evidence for coordinate proofs. Inspection checks structure, never replays mathematics. */
import { coordinateC2PhaseRowBases } from '../coordinates/presentationStructure';
import type { CoordinateBinding, CoordinateOutput } from '../coordinates/types';
import { stableKey } from '../claim/identity';
import { COORDINATE_COST, COORDINATE_LIMITS, coordinateOperationCost } from '../coordinates/replay';
import { coordinateScalarKey } from '../coordinates/presentationScalars';
import type {
  CoordinateNodeMetadata,
  CoordinatePresentationNode,
  CoordinatePresentationPayload,
  CoordinateScalarDefinition,
  CoordinateScalarSlot,
} from '../coordinates/presentationTypes';
import type { CoordinateLimits, CoordinateOutputKind, CoordinateRef } from '../coordinates/types';
import type { CoordinateProofDiagnostics, Solution, SolutionMethod, SolutionStep } from '../types';
import { appLocale, type AppLocale } from '../../i18n/locale';
import type { CoordinateAnswerDefinitionEvidence } from '../coordinates/answerDefinitionTypes';
import {
  copyPublicAnswer,
  inspectAnswerDefinitionAttachment,
  type AnswerDefinitionAssessment,
  type SerializedPublicAnswer,
} from './answerDefinitions';

export const COORDINATE_MANIFEST = 'coordinate-native-v1' as const;
type ProofStep = Pick<SolutionStep, 'id' | 'dependsOn' | 'defines' | 'definedPoints'>;
interface Issue {
  code: string;
  at: string;
}
interface DiagnosticApplication {
  id: string;
  source: string;
  binding: CoordinateBinding['kind'];
  premises: (CoordinateRef & { key: string })[];
  output: { kind: CoordinateOutput['kind']; key: string; corners: number; crossing: boolean; exactRoot: boolean; reduced: boolean };
  introduces: string[];
  defines: string[];
  uses: string[];
  cuePoints: string[];
}
interface DiagnosticScalar {
  key: string;
  slot: CoordinateScalarSlot;
  termCount: number;
  valueKey: string;
}
export interface SerializedCoordinateProofDiagnostics {
  kind: 'coordinate-proof';
  schemaVersion: 1;
  layoutVersion: 1 | 2 | 3 | 4;
  pointAliases?: {
    point: string;
    target: string;
    owner: string;
    source: string;
    name: string;
    definition: 'midpoint' | 'ratio' | 'on-line';
    edge: string[];
    shareKey: string;
    positionKeys: string[];
  }[];
  regular?: { kind: 'prism' | 'pyramid'; n: 3 | 4; origin: 'vertex' | 'center' };
  answerDefinitions?: CoordinateAnswerDefinitionEvidence;
  answerLocale?: AppLocale;
  answer?: SerializedPublicAnswer;
  method: 'coordinate';
  manifest: typeof COORDINATE_MANIFEST;
  coreReplay: 'completed';
  replayScope: 'reachable-coordinate-dag';
  generatedProse: 'unreviewed';
  pedagogy: 'unreviewed';
  source: string;
  cost: number;
  root: CoordinateRef<'area'>;
  limits: CoordinateLimits;
  usage: CoordinateLimits;
  applications: DiagnosticApplication[];
  scalars: DiagnosticScalar[];
  nodes: (CoordinatePresentationNode & CoordinateNodeMetadata)[];
  symbols: CoordinateScalarDefinition[];
  points: { id: string; owner: string | null; parents: string[] }[];
  completion: Record<string, string>;
  blocks: Record<string, string[]>;
  structuralIssues: Issue[];
}
export interface CoordinateProofAssessment {
  status: 'measured' | 'unmeasured' | 'invalid';
  coreReplay: 'completed' | 'unmeasured' | 'invalid-evidence';
  verification: 'structural-only';
  generatedProse: 'unreviewed';
  pedagogy: 'unreviewed';
  manifest: typeof COORDINATE_MANIFEST;
  cost: number | null;
  applicationCount: number;
  presentationNodeCount: number;
  blockCount: number;
  publicStepCount: number;
  scaleWrapperCount: number;
  operationKinds: string[];
  structuralIssues: Issue[];
  forwardReferences: number;
  answerDefinitions?: AnswerDefinitionAssessment;
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(id);
const same = (a: unknown, b: unknown) => stableKey(a) === stableKey(b);
const unique = (v: readonly string[]) => new Set(v).size === v.length;
const kinds = [
  'length',
  'frame',
  'position',
  'vector',
  'plane',
  'evaluation',
  'edge',
  'boundary',
  'area',
  'division',
  'parallelogram',
  'dimension',
  'regular-base',
];
const isRef = (v: unknown): v is CoordinateRef => record(v) && id(v.app) && kinds.includes(String(v.kind));

/** Diagnostic identity only: the runtime fingerprint contains the original scene and must not be dumped. */
function fingerprint(value: string): string {
  let first = 2166136261,
    second = 2246822519;
  for (let i = 0; i < value.length; i++) {
    first = Math.imul(first ^ value.charCodeAt(i), 16777619);
    second = Math.imul(second ^ value.charCodeAt(i), 3266489917);
  }
  return `coordinate-source:${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`;
}
function slotShape(v: unknown): v is CoordinateScalarSlot {
  if (!record(v) || !id(v.owner) || !id(v.kind)) return false;
  let fields = ['kind', 'owner'];
  switch (v.kind) {
    case 'dimension.value':
    case 'length.value':
    case 'evaluation.value':
    case 'plane.offset':
    case 'area.squared':
    case 'root.exact':
    case 'edge.share':
    case 'division.share':
      break;
    case 'frame.position':
    case 'position.value':
    case 'vector.value':
    case 'normal.cross':
    case 'plane.normal':
    case 'affine.delta':
      fields.push('axis');
      break;
    case 'frame.axis':
      fields.push('axis', 'index');
      if (![0, 1, 2].includes(v.index as number)) return false;
      break;
    case 'frame.length':
      fields.push('index');
      if (![0, 1, 2].includes(v.index as number)) return false;
      break;
    case 'edge.corner':
    case 'boundary.corner':
      fields.push('axis', 'index');
      if (!count(v.index)) return false;
      break;
    case 'parallelogram.side':
      fields.push('axis', 'side');
      if (![0, 1, 2, 3].includes(v.side as number)) return false;
      break;
    case 'fan-side-component':
      fields.push('axis', 'side');
      if (v.side !== 1 && v.side !== 2) return false;
      break;
    default:
      return false;
  }
  return same(Object.keys(v).sort(), fields.sort()) && (!fields.includes('axis') || ['x', 'y', 'z'].includes(v.axis as string));
}
function payloadShape(v: unknown): v is CoordinatePresentationPayload {
  if (!record(v)) return false;
  if (v.kind === 'operation') {
    if (v.phase === 'fan-side') return [1, 2].includes(v.side as number) && same(Object.keys(v).sort(), ['kind', 'phase', 'side']);
    if (v.phase === 'equality') return [0, 1].includes(v.pair as number) && same(Object.keys(v).sort(), ['kind', 'pair', 'phase']);
    return v.phase === 'component'
      ? same(Object.keys(v).sort(), ['kind', 'phase', 'slot']) && slotShape(v.slot)
      : ['whole', 'formula', 'substitution', 'completion'].includes(String(v.phase)) && same(Object.keys(v).sort(), ['kind', 'phase']);
  }
  if (v.kind === 'scalar-prefix')
    return (
      same(Object.keys(v).sort(), ['kind', 'prefixEnd', 'previous', 'slot']) &&
      slotShape(v.slot) &&
      count(v.prefixEnd) &&
      (v.previous === null || id(v.previous))
    );
  return v.kind === 'scalar-alias' && same(Object.keys(v).sort(), ['kind', 'prefix', 'slot']) && slotShape(v.slot) && id(v.prefix);
}
function limitsShape(v: unknown): v is CoordinateLimits {
  return record(v) && same(Object.keys(v).sort(), Object.keys(COORDINATE_LIMITS).sort()) && Object.values(v).every(count);
}
function answerEvidenceShape(v: unknown): v is CoordinateAnswerDefinitionEvidence {
  return (
    record(v) &&
    isRef(v.root) &&
    v.root.kind === 'area' &&
    id(v.rootCompletion) &&
    ids(v.symbolUses) &&
    id(v.unscaledAnswerTex) &&
    id(v.definitionsKey) &&
    Array.isArray(v.rows) &&
    v.rows.every(
      (row) =>
        record(row) &&
        id(row.rowId) &&
        id(row.symbol) &&
        ids(row.uses) &&
        id(row.node) &&
        slotShape(row.slot) &&
        id(row.slotKey) &&
        id(row.valueKey) &&
        record(row.profile) &&
        count(row.profile.physicalRows) &&
        count(row.profile.maxSummands) &&
        Array.isArray(row.profile.rows),
    )
  );
}
function shape(v: unknown): v is SerializedCoordinateProofDiagnostics {
  if (
    !record(v) ||
    (v.regular !== undefined &&
      ((v.layoutVersion !== 3 && v.layoutVersion !== 4) ||
        !record(v.regular) ||
        !['vertex', 'center'].includes(String(v.regular.origin)) ||
        !((v.regular.kind === 'prism' && v.regular.n === 3) || (v.regular.kind === 'pyramid' && v.regular.n === 4)))) ||
    v.kind !== 'coordinate-proof' ||
    v.schemaVersion !== 1 ||
    (v.layoutVersion !== 1 && v.layoutVersion !== 2 && v.layoutVersion !== 3 && v.layoutVersion !== 4) ||
    (v.layoutVersion === 1 && (v.answerDefinitions !== undefined || v.answerLocale !== undefined || v.answer !== undefined)) ||
    (v.layoutVersion === 2 && (!answerEvidenceShape(v.answerDefinitions) || !['ru', 'en'].includes(String(v.answerLocale)))) ||
    (v.layoutVersion === 4 && (!Array.isArray(v.pointAliases) || !v.pointAliases.length)) ||
    (v.pointAliases !== undefined &&
      (v.layoutVersion !== 4 ||
        !Array.isArray(v.pointAliases) ||
        !v.pointAliases.every(
          (a) =>
            record(a) &&
            id(a.point) &&
            id(a.target) &&
            id(a.owner) &&
            id(a.source) &&
            id(a.name) &&
            ['midpoint', 'ratio', 'on-line'].includes(String(a.definition)) &&
            ids(a.edge) &&
            a.edge.length === 2 &&
            id(a.shareKey) &&
            ids(a.positionKeys) &&
            a.positionKeys.length === 3,
        ))) ||
    v.method !== 'coordinate' ||
    v.manifest !== COORDINATE_MANIFEST ||
    v.coreReplay !== 'completed' ||
    v.replayScope !== 'reachable-coordinate-dag' ||
    v.generatedProse !== 'unreviewed' ||
    v.pedagogy !== 'unreviewed' ||
    !id(v.source) ||
    !/^coordinate-source:[0-9a-f]{16}$/.test(v.source) ||
    !count(v.cost) ||
    !isRef(v.root) ||
    v.root.kind !== 'area' ||
    !limitsShape(v.limits) ||
    !limitsShape(v.usage)
  )
    return false;
  return (
    Array.isArray(v.applications) &&
    v.applications.every(
      (a) =>
        record(a) &&
        id(a.id) &&
        id(a.source) &&
        typeof a.binding === 'string' &&
        (isCoordinateC1Binding(a.binding) ||
          ((v.layoutVersion === 3 || v.layoutVersion === 4) && Object.hasOwn(COORDINATE_COST, a.binding))) &&
        Array.isArray(a.premises) &&
        a.premises.every((p) => isRef(p) && record(p) && id(p.key)) &&
        record(a.output) &&
        kinds.includes(String(a.output.kind)) &&
        id(a.output.key) &&
        count(a.output.corners) &&
        a.output.corners <= COORDINATE_LIMITS.sectionCorners &&
        typeof a.output.crossing === 'boolean' &&
        typeof a.output.exactRoot === 'boolean' &&
        typeof a.output.reduced === 'boolean' &&
        ids(a.introduces) &&
        ids(a.defines) &&
        ids(a.uses) &&
        ids(a.cuePoints),
    ) &&
    Array.isArray(v.scalars) &&
    v.scalars.every((s) => record(s) && id(s.key) && slotShape(s.slot) && count(s.termCount) && id(s.valueKey)) &&
    Array.isArray(v.nodes) &&
    v.nodes.every(
      (n) =>
        record(n) &&
        id(n.id) &&
        id(n.owner) &&
        ids(n.introduces) &&
        payloadShape(n.payload) &&
        ids(n.dependencies) &&
        ids(n.symbolDefinitions) &&
        ids(n.symbolUses) &&
        ids(n.pointUses) &&
        id(n.cueOwner) &&
        record(n.profile) &&
        count(n.profile.physicalRows) &&
        count(n.profile.maxSummands) &&
        Array.isArray(n.profile.rows) &&
        n.profile.rows.every(
          (r) =>
            record(r) &&
            count(r.summands) &&
            Array.isArray(r.scalars) &&
            r.scalars.every(
              (s) =>
                record(s) &&
                slotShape(s.slot) &&
                (s.kind === 'literal' || (s.kind === 'term' && count(s.index)) || (s.kind === 'symbol' && id(s.symbol) && id(s.node))),
            ),
        ),
    ) &&
    Array.isArray(v.symbols) &&
    v.symbols.every(
      (s) =>
        record(s) &&
        id(s.id) &&
        id(s.node) &&
        id(s.owner) &&
        slotShape(s.slot) &&
        ['prefix', 'alias'].includes(String(s.kind)) &&
        count(s.prefixEnd),
    ) &&
    Array.isArray(v.points) &&
    v.points.every((p) => record(p) && id(p.id) && (p.owner === null || id(p.owner)) && ids(p.parents)) &&
    record(v.completion) &&
    Object.values(v.completion).every(id) &&
    record(v.blocks) &&
    Object.values(v.blocks).every(ids)
  );
}
function legalSlots(app: DiagnosticApplication, root: string): CoordinateScalarSlot[] {
  const owner = app.id,
    axes = ['x', 'y', 'z'] as const;
  const vector = (kind: 'frame.position' | 'position.value' | 'vector.value' | 'normal.cross' | 'plane.normal') =>
    axes.map((axis) => ({ owner, kind, axis }));
  let result: CoordinateScalarSlot[];
  switch (app.output.kind) {
    case 'dimension':
      result = [{ owner, kind: 'dimension.value' }];
      break;
    case 'regular-base':
      result = [];
      break;
    case 'length':
      result = [{ owner, kind: 'length.value' }];
      break;
    case 'frame':
      result = [
        ...vector('frame.position'),
        ...([0, 1, 2] as const).flatMap((index) => axes.map((axis) => ({ owner, kind: 'frame.axis' as const, index, axis }))),
        ...([0, 1, 2] as const).map((index) => ({ owner, kind: 'frame.length' as const, index })),
      ];
      break;
    case 'division':
      result = [{ owner, kind: 'division.share' }];
      break;
    case 'parallelogram':
      result = ([0, 1, 2, 3] as const).flatMap((side) => axes.map((axis) => ({ owner, kind: 'parallelogram.side' as const, side, axis })));
      break;
    case 'position':
      result = vector('position.value');
      break;
    case 'vector':
      result = [...(app.output.reduced ? vector('normal.cross') : []), ...vector('vector.value')];
      break;
    case 'plane':
      result = [...vector('plane.normal'), { owner, kind: 'plane.offset' }];
      break;
    case 'evaluation':
      result = [{ owner, kind: 'evaluation.value' }];
      break;
    case 'edge':
      result = app.output.crossing ? [{ owner, kind: 'edge.share' }] : [];
      break;
    case 'boundary':
      result = [];
      break;
    case 'area':
      result = [
        { owner, kind: 'area.squared' },
        ...(owner === root && app.output.exactRoot ? [{ owner, kind: 'root.exact' } as const] : []),
      ];
      break;
  }
  if (app.output.kind === 'edge' || app.output.kind === 'boundary')
    for (let index = 0; index < app.output.corners; index++)
      result.push(
        ...axes.map((axis) => ({
          owner,
          kind: app.output.kind === 'edge' ? ('edge.corner' as const) : ('boundary.corner' as const),
          index,
          axis,
        })),
      );
  if (app.binding === 'point.affine') result.push(...axes.map((axis) => ({ owner, kind: 'affine.delta' as const, axis })));
  if (app.binding === 'area.fan-cross')
    result.push(...([1, 2] as const).flatMap((side) => axes.map((axis) => ({ owner, kind: 'fan-side-component' as const, side, axis }))));
  return result;
}

function rowBases(
  app: DiagnosticApplication,
  payload: CoordinatePresentationPayload,
  scalars: ReadonlyMap<string, DiagnosticScalar>,
  c2 = false,
): readonly number[] {
  if (c2 && payload.kind === 'operation')
    return coordinateC2PhaseRowBases(app.binding, payload, {
      planeTerms: ['x', 'y', 'z'].filter(
        (axis) => scalars.get(coordinateScalarKey({ owner: app.id, kind: 'plane.normal', axis: axis as 'x' | 'y' | 'z' }))?.termCount,
      ).length,
      crossing: app.output.crossing,
      reduced: app.output.reduced,
    });
  if (payload.kind !== 'operation') return [payload.kind === 'scalar-prefix' ? 2 : 1];
  if (payload.phase === 'formula') return app.binding === 'frame' ? [1, 1] : [1];
  if (payload.phase === 'component') return [payload.slot.kind === 'fan-side-component' ? 2 : 1];
  if (payload.phase === 'completion')
    return app.binding === 'plane.equation' ? [2, 2, 1] : app.binding === 'plane.normal' && app.output.reduced ? [1, 1] : [1];
  if (payload.phase === 'substitution')
    switch (app.binding) {
      case 'vector.difference':
      case 'vector.sum':
        return [2, 2, 2];
      case 'plane.normal':
      case 'area.fan-cross':
        return [1, 1, 1];
      case 'plane.equation':
      case 'area.from-cross':
        return [2, 1];
      case 'plane.value':
        return [2, 2];
      case 'edge.meet':
        return [2];
      default:
        return [1];
    }
  switch (app.binding) {
    case 'frame':
      return [1, 1];
    case 'vector.difference':
      return [2, 1];
    case 'plane.normal':
    case 'area.fan-cross':
      return [1, 1, 1, 1, 1];
    case 'plane.equation': {
      const terms = ['x', 'y', 'z'].filter(
        (axis) => scalars.get(coordinateScalarKey({ owner: app.id, kind: 'plane.normal', axis: axis as 'x' | 'y' | 'z' }))?.termCount,
      ).length;
      return [1, Math.min(2, terms), ...(terms > 2 ? [2] : []), terms > 2 ? 1 : terms];
    }
    case 'edge.meet':
      return app.output.crossing ? [2, 1, 1] : [1];
    case 'vector.sum':
      return [2, 2, 1];
    case 'area.from-cross':
      return [1, 2, 1, 1, 1];
    default:
      return [1];
  }
}

export function inspectCoordinateProofDiagnostics(
  value: unknown,
  steps: readonly ProofStep[],
  method: SolutionMethod,
  answer?: unknown,
): CoordinateProofAssessment {
  const result: CoordinateProofAssessment = {
    status: 'unmeasured',
    coreReplay: 'unmeasured',
    verification: 'structural-only',
    generatedProse: 'unreviewed',
    pedagogy: 'unreviewed',
    manifest: COORDINATE_MANIFEST,
    cost: null,
    applicationCount: 0,
    presentationNodeCount: 0,
    blockCount: 0,
    publicStepCount: steps.length,
    scaleWrapperCount: 0,
    operationKinds: [],
    structuralIssues: [],
    forwardReferences: 0,
  };
  if (value === undefined) return result;
  const issue = (code: string, at: string) => {
    result.structuralIssues.push({ code, at });
  };
  if (!shape(value)) issue('invalid-schema', 'coordinateProof');
  else {
    const p = value;
    if (method !== 'coordinate') issue('method-mismatch', 'method');
    const apps = new Map(p.applications.map((a, index) => [a.id, { app: a, index }]));
    const nodes = new Map(p.nodes.map((n, index) => [n.id, { node: n, index }]));
    const scalars = new Map(p.scalars.map((s) => [s.key, s]));
    const symbols = new Map(p.symbols.map((s) => [s.id, s]));
    const points = new Map(p.points.map((v) => [v.id, v]));
    if (!apps.size || apps.size !== p.applications.length) issue('empty-or-duplicate-application', 'applications');
    if (!nodes.size || nodes.size !== p.nodes.length) issue('empty-or-duplicate-node', 'nodes');
    if (scalars.size !== p.scalars.length) issue('duplicate-scalar', 'scalars');
    if (symbols.size !== p.symbols.length) issue('duplicate-symbol', 'symbols');
    if (points.size !== p.points.length) issue('duplicate-point', 'points');
    for (const key of Object.keys(COORDINATE_LIMITS) as (keyof CoordinateLimits)[])
      if (p.usage[key] > p.limits[key] || p.limits[key] > COORDINATE_LIMITS[key]) issue('invalid-limit-usage', key);
    // The native replay manifest charges each geometric introduction once, never each printed fragment.
    if (
      p.cost !==
      p.applications.reduce(
        (sum, a) =>
          sum +
          (a.binding === 'regular.base' && p.regular
            ? p.regular.n - 1 + (p.regular.kind === 'pyramid' || p.regular.origin === 'center' ? p.regular.n : 0)
            : coordinateOperationCost(
                a.binding,
                !p.applications.some((app) => ['length.from-source', 'regular.frame', 'point.affine'].includes(app.binding)),
              )) +
          2 * a.introduces.length,
        0,
      )
    )
      issue('manifest-cost-mismatch', 'cost');
    if (p.applications.length > p.usage.applications) issue('usage-application-mismatch', 'usage');
    const nativeDefinitions = new Map<string, string>(),
      introduced = new Map<string, string>(),
      ancestry = new Map<string, Set<string>>();
    const outputKinds: Record<CoordinateBinding['kind'], CoordinateOutputKind> = {
      'source.regular-dimension': 'dimension',
      'regular.frame': 'frame',
      'regular.base': 'regular-base',
      'regular.vertex': 'position',
      'source.division': 'division',
      'point.affine': 'position',
      'plane.equation-defined': 'plane',
      'edge.meet-authored': 'edge',
      'section.parallelogram': 'parallelogram',
      'area.parallelogram-cross': 'vector',
      'area.from-parallelogram': 'area',
      'area.from-axis-trapezoid': 'area',
      'source.length': 'length',
      'length.from-source': 'length',
      frame: 'frame',
      'template.vertex': 'position',
      'vector.difference': 'vector',
      'plane.normal': 'vector',
      'plane.equation': 'plane',
      'plane.value': 'evaluation',
      'edge.meet': 'edge',
      'section.boundary': 'boundary',
      'area.fan-cross': 'vector',
      'area.edge-cross': 'vector',
      'vector.sum': 'vector',
      'area.from-cross': 'area',
    };
    for (const [index, a] of p.applications.entries()) {
      const ancestors = new Set<string>();
      if (a.source !== p.source) issue('source-mismatch', a.id);
      if (a.output.kind !== outputKinds[a.binding]) issue('binding-output-mismatch', a.id);
      if (!unique(a.defines) || !unique(a.uses) || !unique(a.introduces) || a.introduces.length > 1)
        issue('invalid-owner-allocation', a.id);
      if (
        a.output.corners > p.limits.sectionCorners ||
        (a.output.kind === 'edge' && a.output.corners > 2) ||
        (!['edge', 'boundary'].includes(a.output.kind) && a.output.corners !== 0) ||
        (a.output.crossing &&
          (a.output.kind !== 'edge' || a.output.corners !== 1 || a.introduces.length !== (a.binding === 'edge.meet-authored' ? 0 : 1))) ||
        (a.output.exactRoot && (a.id !== p.root.app || a.output.kind !== 'area')) ||
        (a.output.reduced && a.binding !== 'plane.normal')
      )
        issue('invalid-output-layout', a.id);
      for (const ref of a.premises) {
        const producer = apps.get(ref.app);
        if (!producer || producer.app.output.kind !== ref.kind || producer.app.output.key !== ref.key)
          issue('invalid-typed-reference', a.id);
        if ((producer?.index ?? -1) >= index) issue('application-forward-reference', a.id);
        ancestors.add(ref.app);
        for (const earlier of ancestry.get(ref.app) ?? []) ancestors.add(earlier);
      }
      ancestry.set(a.id, ancestors);
      for (const name of a.uses) {
        const owner = nativeDefinitions.get(name);
        if (!owner) issue('native-symbol-forward-reference', a.id);
        else if (!ancestors.has(owner)) issue('foreign-native-symbol', a.id);
      }
      for (const name of a.defines) {
        if (nativeDefinitions.has(name) || symbols.has(name) || points.has(name)) issue('duplicate-native-symbol', a.id);
        nativeDefinitions.set(name, a.id);
      }
      for (const point of a.introduces) {
        if (introduced.has(point)) issue('duplicate-introduction', a.id);
        introduced.set(point, a.id);
      }
      const expected = legalSlots(a, p.root.app).map(coordinateScalarKey).sort();
      const actual = p.scalars
        .filter((s) => s.slot.owner === a.id)
        .map((s) => s.key)
        .sort();
      if (!same(expected, actual)) issue('incomplete-scalar-layout', a.id);
      if (!a.cuePoints.length || !unique(a.cuePoints) || a.cuePoints.some((point) => !points.has(point)))
        issue('invalid-cue-allocation', a.id);
    }
    const pointAliases = new Set<string>(),
      aliasTargets = new Set<string>(),
      aliasNames = new Set<string>();
    for (const alias of p.pointAliases ?? []) {
      const app = apps.get(alias.owner)?.app;
      const share = scalars.get(coordinateScalarKey({ owner: alias.owner, kind: 'edge.share' }));
      const positions = (['x', 'y', 'z'] as const).map(
        (axis) => scalars.get(coordinateScalarKey({ owner: alias.owner, kind: 'edge.corner', index: 0, axis }))?.valueKey,
      );
      if (
        alias.source !== p.source ||
        app?.binding !== 'edge.meet' ||
        !app.output.crossing ||
        !same(app.introduces, [alias.point]) ||
        points.get(alias.point)?.owner !== alias.owner ||
        !same(points.get(alias.point)?.parents, alias.edge) ||
        share?.valueKey !== alias.shareKey ||
        !same(positions, alias.positionKeys) ||
        introduced.has(alias.target) ||
        pointAliases.has(alias.point) ||
        aliasTargets.has(alias.target) ||
        aliasNames.has(plainName(alias.name))
      )
        issue('invalid-point-alias', alias.point);
      pointAliases.add(alias.point);
      aliasTargets.add(alias.target);
      aliasNames.add(plainName(alias.name));
    }
    for (const scalar of p.scalars)
      if (!apps.has(scalar.slot.owner) || scalar.key !== coordinateScalarKey(scalar.slot)) issue('invalid-scalar-owner', scalar.key);
    if (apps.get(p.root.app)?.app.output.kind !== 'area') issue('invalid-root', 'root');
    const reachable = new Set<string>(),
      pending = [p.root.app];
    while (pending.length) {
      const id = pending.pop()!;
      if (reachable.has(id) || !apps.has(id)) continue;
      reachable.add(id);
      pending.push(...apps.get(id)!.app.premises.map((r) => r.app));
    }
    for (const id of apps.keys()) if (!reachable.has(id)) issue('unreachable-application', id);
    for (const point of p.points) {
      if (point.owner !== null && introduced.get(point.id) !== point.owner) issue('point-owner-mismatch', point.id);
      if (point.owner !== null) {
        const app = apps.get(point.owner)?.app;
        if (
          !app ||
          !same(
            point.parents,
            app.cuePoints.filter((id) => !app.introduces.includes(id)),
          )
        )
          issue('point-parent-owner-mismatch', point.id);
      } else if (point.parents.length) issue('given-point-parents', point.id);
      if (point.owner === null && introduced.has(point.id)) issue('given-point-reintroduced', point.id);
      if (!unique(point.parents) || point.parents.some((id) => !points.has(id) || id === point.id)) issue('invalid-point-parent', point.id);
    }
    for (const [id, owner] of introduced) if (points.get(id)?.owner !== owner) issue('missing-introduced-point', id);
    if (!same(Object.keys(p.completion).sort(), [...apps.keys()].sort())) issue('incomplete-owner-completion', 'completion');
    const ownerNodes = new Map<string, typeof p.nodes>();
    for (const node of p.nodes) {
      const list = ownerNodes.get(node.owner) ?? [];
      list.push(node);
      ownerNodes.set(node.owner, list);
    }
    for (const owner of apps.keys()) if (!ownerNodes.has(owner)) issue('unassigned-owner', owner);
    for (const [owner, list] of ownerNodes) {
      const app = apps.get(owner)?.app;
      if (!app) {
        issue('unknown-node-owner', owner);
        continue;
      }
      if (p.completion[owner] !== list.at(-1)!.id) issue('completion-mismatch', owner);
      let cursor = 0;
      const consume = (payload: CoordinatePresentationPayload) => {
        const node = list[cursor++];
        if (!node || !same(node.payload, payload)) issue('invalid-fragment-sequence', owner);
        return node;
      };
      function expand(slot: CoordinateScalarSlot) {
        const terms = scalars.get(coordinateScalarKey(slot))?.termCount ?? 0;
        let previous: string | null = null;
        // Bound reconstruction by actual node count, not a new mathematical term cap.
        if (terms > list.length + 1) {
          issue('incomplete-prefix-coverage', owner);
          return;
        }
        if (terms < 2) return;
        for (let end = 2; end <= terms; end++) previous = consume({ kind: 'scalar-prefix', slot, prefixEnd: end, previous })?.id ?? null;
        consume({ kind: 'scalar-alias', slot, prefix: previous ?? '' });
      }
      if (list[0].payload.kind === 'operation' && list[0].payload.phase === 'whole') {
        consume({ kind: 'operation', phase: 'whole' });
        if (
          p.scalars.some((s) => s.slot.owner === owner && !['fan-side-component', 'affine.delta'].includes(s.slot.kind) && s.termCount > 1)
        )
          issue('omitted-scalar-expansion', owner);
      } else {
        consume({ kind: 'operation', phase: 'formula' });
        const slots = legalSlots(app, p.root.app);
        for (const slot of slots.filter((s) => s.kind === 'fan-side-component' || s.kind === 'affine.delta')) {
          consume({ kind: 'operation', phase: 'component', slot });
          expand(slot);
        }
        if (p.layoutVersion >= 3 && app.binding === 'area.fan-cross') {
          consume({ kind: 'operation', phase: 'fan-side', side: 1 });
          consume({ kind: 'operation', phase: 'fan-side', side: 2 });
        } else if (app.binding !== 'section.parallelogram') consume({ kind: 'operation', phase: 'substitution' });
        for (const slot of slots.filter((s) => s.kind !== 'fan-side-component' && s.kind !== 'affine.delta')) {
          expand(slot);
          consume({ kind: 'operation', phase: 'component', slot });
        }
        if (app.binding === 'section.parallelogram') {
          consume({ kind: 'operation', phase: 'equality', pair: 0 });
          consume({ kind: 'operation', phase: 'equality', pair: 1 });
        }
        consume({ kind: 'operation', phase: 'completion' });
      }
      if (cursor !== list.length) issue('repeated-or-omitted-fragment', owner);
      for (const [at, node] of list.entries())
        if (!same(node.introduces, at ? [] : app.introduces)) issue('fragment-point-allocation', node.id);
    }
    const symbolNodes = new Map<string, string>();
    const firstNode = new Map([...ownerNodes].map(([owner, ns]) => [owner, ns[0].id]));
    const priorOwner = new Map<string, string>();
    for (const [index, n] of p.nodes.entries()) {
      const app = apps.get(n.owner)?.app;
      if (!app) continue;
      const expectedDependencies = new Set<string>();
      const prior = priorOwner.get(n.owner);
      if (prior) expectedDependencies.add(prior);
      else for (const r of app.premises) expectedDependencies.add(p.completion[r.app]);
      priorOwner.set(n.owner, n.id);
      const expectedUses = new Set<string>();
      if (n.payload.kind === 'operation')
        for (const name of app.uses) {
          expectedUses.add(name);
          expectedDependencies.add(p.completion[nativeDefinitions.get(name)!]);
        }
      if (n.cueOwner !== n.owner || !same(n.pointUses, app.cuePoints)) issue('fragment-cue-owner', n.id);
      for (const point of n.pointUses) {
        const owner = points.get(point)?.owner;
        if (owner && !n.introduces.includes(point)) expectedDependencies.add(firstNode.get(owner)!);
      }
      if (
        n.profile.physicalRows !== n.profile.rows.length ||
        n.profile.physicalRows < 1 ||
        n.profile.physicalRows > 9 ||
        n.profile.maxSummands !== Math.max(0, ...n.profile.rows.map((r) => r.summands)) ||
        n.profile.maxSummands > 2
      )
        issue('invalid-row-profile', n.id);
      const bases = rowBases(app, n.payload, scalars, p.layoutVersion >= 3);
      if (n.profile.rows.length !== bases.length) issue('phase-row-count', n.id);
      for (const [at, row] of n.profile.rows.entries()) {
        const terms = row.scalars.map((ref) => (ref.kind === 'literal' ? (scalars.get(coordinateScalarKey(ref.slot))?.termCount ?? 0) : 1));
        const fanRow =
          n.payload.kind === 'operation' &&
          n.payload.phase === 'whole' &&
          app.binding === 'area.fan-cross' &&
          p.layoutVersion < 3 &&
          (at === 2 || at === 3);
        const nested = fanRow ? [0, 2, 4].map((i) => (terms[i] ?? 0) + (terms[i + 1] ?? 0)) : terms;
        const expected = Math.max(
          bases[at] ?? 0,
          nested.filter((n) => n > 1).reduce((sum, n) => sum + n, 0),
        );
        if (row.summands !== expected) issue('row-summand-mismatch', n.id);
      }
      for (const row of n.profile.rows)
        for (const ref of row.scalars) {
          const scalar = scalars.get(coordinateScalarKey(ref.slot));
          if (!scalar) {
            issue('unknown-scalar-reference', n.id);
            continue;
          }
          if (scalar.slot.owner !== n.owner && !ancestry.get(n.owner)?.has(scalar.slot.owner)) issue('foreign-scalar-reference', n.id);
          if (ref.kind === 'term' && (ref.index >= scalar.termCount || n.payload.kind !== 'scalar-prefix'))
            issue('invalid-term-reference', n.id);
          if (ref.kind === 'symbol') {
            const s = symbols.get(ref.symbol);
            if (!s || s.node !== ref.node || !same(s.slot, ref.slot)) issue('invalid-symbol-reference', n.id);
            expectedUses.add(ref.symbol);
            expectedDependencies.add(ref.node);
          }
        }
      const definitions: string[] = [];
      if (n.payload.kind !== 'operation') {
        const payload = n.payload,
          prefix = payload.kind === 'scalar-prefix' ? payload.previous : payload.prefix;
        const own = p.symbols.filter((s) => s.node === n.id);
        const end = payload.kind === 'scalar-prefix' ? payload.prefixEnd : scalars.get(coordinateScalarKey(payload.slot))?.termCount;
        if (
          own.length !== 1 ||
          own[0].owner !== n.owner ||
          !same(own[0].slot, payload.slot) ||
          own[0].prefixEnd !== end ||
          own[0].kind !== (payload.kind === 'scalar-prefix' ? 'prefix' : 'alias')
        )
          issue('invalid-scalar-definition', n.id);
        definitions.push(...own.map((s) => s.id));
        const refs = [];
        if (prefix) {
          const prev = p.symbols.find((s) => s.node === prefix);
          if (!prev) issue('missing-prefix-symbol', n.id);
          else {
            expectedUses.add(prev.id);
            expectedDependencies.add(prefix);
            refs.push({ kind: 'symbol', slot: payload.slot, symbol: prev.id, node: prefix });
          }
        }
        if (payload.kind === 'scalar-prefix') {
          if (!prefix) refs.push({ kind: 'term', slot: payload.slot, index: 0 });
          refs.push({ kind: 'term', slot: payload.slot, index: payload.prefixEnd - 1 });
        }
        if (!same(n.profile, { rows: [{ summands: refs.length, scalars: refs }], physicalRows: 1, maxSummands: refs.length }))
          issue('invalid-prefix-profile', n.id);
      }
      if (p.completion[n.owner] === n.id) definitions.push(...app.defines);
      if (!same(n.symbolDefinitions, definitions)) issue('symbol-definition-allocation', n.id);
      if (!same([...expectedUses].sort(), [...n.symbolUses].sort()) || !unique(n.symbolUses)) issue('symbol-use-allocation', n.id);
      for (const name of n.symbolUses) if (!symbolNodes.has(name)) issue('symbol-forward-reference', n.id);
      for (const name of n.symbolDefinitions) {
        if (symbolNodes.has(name)) issue('duplicate-symbol-definition', n.id);
        symbolNodes.set(name, n.id);
      }
      if (!unique(n.dependencies) || !same([...expectedDependencies].sort(), [...n.dependencies].sort()))
        issue('node-dependency-mismatch', n.id);
      for (const dep of n.dependencies)
        if (!nodes.has(dep)) issue('missing-node-dependency', n.id);
        else if (nodes.get(dep)!.index >= index) issue('node-forward-reference', n.id);
    }
    for (const s of p.symbols)
      if (symbolNodes.get(s.id) !== s.node || points.has(s.id) || !nodes.has(s.node)) issue('orphan-or-point-symbol', s.id);

    const printed = new Map(steps.map((s, index) => [s.id, { step: s, index }]));
    if (printed.size !== steps.length || steps.some((s) => !id(s.id))) issue('duplicate-printed-step', 'steps');
    const owners = new Map<string, { block: string; index: number }>();
    for (const [block, members] of Object.entries(p.blocks)) {
      if (!printed.has(block) || !members.length || ['scale-normalization', 'scale-restore'].includes(block))
        issue('invalid-proof-block', block);
      for (const [index, node] of members.entries()) {
        if (!nodes.has(node)) issue('unknown-block-node', block);
        if (owners.has(node)) issue('repeated-block-node', block);
        owners.set(node, { block, index });
      }
    }
    const wrappers = steps.filter((s) => !Object.hasOwn(p.blocks, s.id));
    result.scaleWrapperCount = wrappers.length;
    if (
      wrappers.length &&
      (wrappers.length !== 2 ||
        steps[0]?.id !== 'scale-normalization' ||
        steps.at(-1)?.id !== 'scale-restore' ||
        wrappers[0].id !== 'scale-normalization' ||
        wrappers[1]?.id !== 'scale-restore' ||
        wrappers.some((s) => s.defines !== undefined || s.definedPoints !== undefined || !!s.dependsOn?.length))
    )
      issue('unowned-printed-step', 'steps');
    const requiredBlocks = new Map<string, Set<string>>();
    for (const n of p.nodes) {
      const child = owners.get(n.id);
      if (!child) {
        issue('unassigned-node', n.id);
        continue;
      }
      const deps = requiredBlocks.get(child.block) ?? new Set<string>();
      requiredBlocks.set(child.block, deps);
      for (const dependency of n.dependencies) {
        const parent = owners.get(dependency);
        if (!parent) continue;
        if (parent.block === child.block) {
          if (parent.index >= child.index) issue('block-node-forward-reference', child.block);
        } else {
          deps.add(parent.block);
          if ((printed.get(parent.block)?.index ?? -1) >= (printed.get(child.block)?.index ?? -1))
            issue('block-forward-reference', child.block);
        }
      }
    }
    for (const [block, members] of Object.entries(p.blocks)) {
      const step = printed.get(block)?.step,
        deps = step?.dependsOn ?? [];
      if (!ids(deps) || !unique(deps) || !same([...deps].sort(), [...(requiredBlocks.get(block) ?? [])].sort()))
        issue('block-dependency-mismatch', block);
      const intros = members.flatMap((id) => nodes.get(id)?.node.introduces ?? []).filter((id) => !pointAliases.has(id));
      const names = step?.definedPoints ?? (step?.defines ? [step.defines] : []);
      // C0 defines display names, not point IDs; allocation still has to match the geometric count.
      if (!ids(names) || names.length !== intros.length || !unique(names) || (step?.defines !== undefined && names[0] !== step.defines))
        issue('printed-point-allocation', block);
    }
    const rootKind = apps.get(p.root.app)?.app.output.exactRoot ? 'root.exact' : 'area.squared';
    const rootAlias = p.symbols.find((s) => s.kind === 'alias' && s.owner === p.root.app && s.slot.kind === rootKind);
    const expectedUses = rootAlias ? [rootAlias.id] : [];
    if (p.layoutVersion === 2 || p.answerDefinitions) {
      const beforeAttachment = result.structuralIssues.length;
      const evidence = p.answerDefinitions!;
      if (!same(evidence.root, p.root) || evidence.rootCompletion !== p.completion[p.root.app])
        issue('answer-root-owner-mismatch', 'answerDefinitions.root');
      if (!same(evidence.symbolUses, expectedUses) || !expectedUses.length)
        issue('answer-root-branch-mismatch', 'answerDefinitions.symbolUses');
      for (const row of evidence.rows) {
        const node = nodes.get(row.node)?.node,
          symbol = symbols.get(row.symbol),
          scalar = scalars.get(row.slotKey);
        if (
          !node ||
          node.payload.kind === 'operation' ||
          !symbol ||
          !scalar ||
          row.rowId !== `${node.id}:numeric` ||
          symbol.node !== node.id ||
          symbol.owner !== node.owner ||
          row.slot.owner !== node.owner ||
          row.slotKey !== coordinateScalarKey(row.slot) ||
          !same(row.slot, node.payload.slot) ||
          !same(row.slot, symbol.slot) ||
          !same(row.slot, scalar.slot) ||
          row.valueKey !== scalar.valueKey ||
          !same(row.profile, node.profile) ||
          !same(row.uses, node.symbolUses) ||
          !same(node.symbolDefinitions, [row.symbol])
        )
          issue('answer-scalar-owner-mismatch', row.rowId);
      }
      if (answer !== undefined && !same(answer, p.answer)) issue('public-answer-copy-mismatch', 'answer');
      const publicAnswer = answer === undefined ? p.answer : answer;
      result.answerDefinitions = inspectAnswerDefinitionAttachment(publicAnswer, evidence, {
        locale: p.answerLocale,
      });
      result.structuralIssues.push(...result.answerDefinitions.structuralIssues);
      if (
        record(publicAnswer) &&
        record(publicAnswer.definitions) &&
        record(publicAnswer.definitions.scale) &&
        publicAnswer.definitions.scale.power !== 2
      )
        issue('answer-dimension-mismatch', 'answer.definitions.scale.power');
      if (result.structuralIssues.length > beforeAttachment) {
        result.answerDefinitions.status = 'invalid';
        result.answerDefinitions.structuralIssues.splice(
          0,
          result.answerDefinitions.structuralIssues.length,
          ...result.structuralIssues.slice(beforeAttachment),
        );
      }
    } else if (expectedUses.length || (record(answer) && answer.definitions !== undefined)) {
      result.answerDefinitions = inspectAnswerDefinitionAttachment(answer, undefined, { legacyAliases: expectedUses.length > 0 });
      result.structuralIssues.push(...result.answerDefinitions.structuralIssues);
    }
    result.applicationCount = apps.size;
    result.presentationNodeCount = nodes.size;
    result.blockCount = Object.keys(p.blocks).length;
    result.operationKinds = [...new Set(p.applications.map((a) => a.binding))].sort();
    if (!result.structuralIssues.length) result.cost = p.cost;
  }
  result.status = result.structuralIssues.length ? 'invalid' : 'measured';
  result.coreReplay = result.status === 'measured' ? 'completed' : 'invalid-evidence';
  result.forwardReferences = result.structuralIssues.filter((i) => i.code.endsWith('forward-reference')).length;
  return result;
}

export function serializeCoordinateProofDiagnostics(
  diagnostics: CoordinateProofDiagnostics,
  steps: readonly ProofStep[],
  method: SolutionMethod,
  answer?: Pick<Solution, 'answerTex' | 'answerText' | 'answerDefinitions'>,
): SerializedCoordinateProofDiagnostics {
  const { proof, presentation } = diagnostics;
  const pointAliases = checkCoordinatePointAliases(proof, diagnostics.pointAliases ?? []);
  if (presentation.layout !== 'c2a') requireCoordinateC1Proof(proof);
  const source = fingerprint(proof.source.fingerprint);
  const appMap = new Map(proof.applications.map((a) => [a.id, a]));
  const first = new Map<string, (typeof presentation.nodes)[number]>();
  for (const node of presentation.nodes) if (!first.has(node.owner)) first.set(node.owner, node);
  const result: SerializedCoordinateProofDiagnostics = {
    kind: 'coordinate-proof',
    schemaVersion: 1,
    ...(proof.source.regular
      ? { regular: { kind: proof.source.regular.kind, n: proof.source.regular.n, origin: proof.source.regular.origin } }
      : {}),
    layoutVersion: pointAliases.length ? 4 : presentation.layout === 'c2a' ? 3 : diagnostics.answerDefinitions ? 2 : 1,
    ...(pointAliases.length
      ? {
          pointAliases: pointAliases.map((alias) => ({
            point: alias.point,
            target: alias.target,
            owner: alias.owner,
            source,
            name: alias.name,
            definition: alias.definition,
            edge: [...alias.edge],
            shareKey: stableKey(alias.share),
            positionKeys: [alias.position.x, alias.position.y, alias.position.z].map(stableKey),
          })),
        }
      : {}),
    ...(diagnostics.answerDefinitions
      ? {
          answerDefinitions: structuredClone(diagnostics.answerDefinitions),
          answerLocale: appLocale(),
          ...(answer ? { answer: copyPublicAnswer(answer) } : {}),
        }
      : {}),
    method: 'coordinate',
    manifest: COORDINATE_MANIFEST,
    coreReplay: 'completed',
    replayScope: 'reachable-coordinate-dag',
    generatedProse: 'unreviewed',
    pedagogy: 'unreviewed',
    source,
    cost: proof.cost,
    root: { ...proof.candidate.root },
    limits: { ...proof.candidate.limits },
    usage: { ...proof.usage },
    applications: proof.applications.map((a) => {
      if (presentation.layout !== 'c2a') requireCoordinateC1Application(a);
      return {
        id: a.id,
        source: fingerprint(a.source),
        binding: a.binding.kind,
        premises: a.premises.map((r) => ({ ...r, key: stableKey(appMap.get(r.app)!.output) })),
        output: {
          kind: a.output.kind,
          key: stableKey(a.output),
          corners:
            a.output.kind === 'boundary'
              ? a.output.cycle.length
              : a.output.kind === 'edge'
                ? a.output.meeting.kind === 'none'
                  ? 0
                  : a.output.meeting.kind === 'contained'
                    ? 2
                    : 1
                : 0,
          crossing: a.output.kind === 'edge' && a.output.meeting.kind === 'crossing',
          exactRoot: a.id === proof.candidate.root.app && proof.value.exact !== null,
          reduced: a.output.kind === 'vector' && a.output.cross !== undefined,
        },
        introduces: [...a.introduces],
        defines: [...a.defines],
        uses: [...a.uses],
        cuePoints: [...(presentation.metadata.get(first.get(a.id)!.id)?.pointUses ?? [])],
      };
    }),
    scalars: [...presentation.scalars].map(([key, s]) => ({ key, slot: { ...s.slot }, termCount: s.termCount, valueKey: s.valueKey })),
    nodes: presentation.nodes.map((n) => ({ ...n, ...presentation.metadata.get(n.id)! })),
    symbols: [...presentation.symbols.values()].map((s) => ({ ...s })),
    points: [
      ...Object.keys(proof.source.points).map((id) => ({ id, owner: null as string | null, parents: [] as string[] })),
      ...proof.applications.flatMap((a) =>
        a.introduces.map((id) => ({ id, owner: a.id, parents: a.output.kind === 'edge' ? [...a.output.edge] : [] })),
      ),
    ],
    completion: Object.fromEntries(presentation.completion),
    blocks: Object.fromEntries(Object.entries(diagnostics.blocks).map(([id, members]) => [id, [...members]])),
    structuralIssues: [],
  };
  result.structuralIssues = inspectCoordinateProofDiagnostics(
    result,
    steps,
    method,
    answer ? copyPublicAnswer(answer) : undefined,
  ).structuralIssues;
  return result;
}
