import { coordinateFanIndices } from './areaAlgebra';
import { requireCoordinateC1Application, requireCoordinateC1Proof } from './c1Compatibility';
import { coordinateDefinition, coordinateDirections } from './semanticPlanes';
import { coordinateC2PhaseRowBases } from './presentationStructure';
/** Typed coordinate fragments read checked operands and values; they never evaluate a new operation. */
import { tr } from '../../i18n/messages';
import {
  displayName,
  escapeName,
  lengthAnswer,
  radToTex,
  radToPlain,
  valueInContextTex,
  vecToTex,
  type CoordinateSymbols,
} from '../../math/format';
import {
  RAD_ONE,
  radAbs,
  radAsRat,
  radDiv,
  radEq,
  radFromInt,
  radIsZero,
  radNeg,
  radMul,
  radSign,
  radSqrt,
  radToNumber,
  type Rad,
} from '../../math/rad';
import { beyondEdge, vEq, vMid, vNeg, type V3 } from '../../math/vec3';
import { normalPlaneCues } from '../coordinateCueGeometry';
import type { CoordinatePointAlias } from './pointAliases';
import type { GraphBlockTemplate, GraphNamingContext } from '../claim/renderGraphTypes';
import {
  approximateWidth,
  CHAIN_GLYPHS,
  crossDeterminantTex,
  signedSumTex,
  substitutedTerm,
  quotientSubstitutionTex,
  type SignedTerm,
} from '../helpers';
import { fitNote, type Cue } from '../types';
import { createCoordinateScalarEquality, type CoordinateScalarDisplayNames } from './answerDefinitions';
import { prepareCoordinatePresentation, coordinateScalarKey, coordinateScalarReference } from './presentationScalars';
import type { CheckedCoordinatePresentation, CoordinateAxis, CoordinatePresentationNode, CoordinateScalarSlot } from './presentationTypes';
import type { CheckedCoordinateProof, CoordinateApplication, CoordinateOutput, CoordinateTarget } from './types';

type Fragment = { lines: string[]; cues: Cue[]; uses: string[]; label?: string };
const components = (v: V3) => [v.x, v.y, v.z];
const isNativeOrigin = (proof: CheckedCoordinateProof, point: string) =>
  proof.applications.some((frame) => frame.output.kind === 'frame' && frame.output.origin === point);
const factor = (value: Rad) => valueInContextTex(value, 'factor');
/** The product a normal was cut from is written with its own letter; the normal keeps `\mathbf n`. */
const CROSS_SYMBOL = '\\mathbf m';
/** The positive factor that cuts the product to the normal, read off the first non-zero coordinate of both. */
function reductionFactor(output: Extract<CoordinateOutput, { kind: 'vector' }>): Rad {
  const cross = output.cross!;
  const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(cross[key]))!;
  return radDiv(output.value[axis], cross[axis])!;
}

/**
 * A fan side whose two points are the ends of a plane direction already computed is that vector, read the same
 * way or the other way round; point identity decides, never an equal value.
 */
function fanSideReuse(proof: CheckedCoordinateProof, from: string, to: string): { app: CoordinateApplication; sign: 1 | -1 } | null {
  for (const app of proof.applications) {
    if (app.binding.kind !== 'vector.difference') continue;
    if (app.binding.from === from && app.binding.to === to) return { app, sign: 1 };
    if (app.binding.from === to && app.binding.to === from) return { app, sign: -1 };
  }
  return null;
}
export interface FanReuse {
  /** The earlier vector each of the two sides is, when it is one. */
  readonly sides: readonly [ReturnType<typeof fanSideReuse>, ReturnType<typeof fanSideReuse>];
  /** The raw cross product of the plane directions that the whole fan triangle is, with its sign. */
  readonly cross: { readonly normal: CoordinateApplication; readonly sign: 1 | -1 } | null;
}
/** What a fan triangle takes from the plane's own directions; the sides and the cross product are checked against the values. */
export function fanReuse(
  proof: CheckedCoordinateProof,
  app: CoordinateApplication,
  boundary: Extract<CoordinateOutput, { kind: 'boundary' }>,
): FanReuse {
  if (app.binding.kind !== 'area.fan-cross' || app.output.kind !== 'vector') throw new Error('Foreign fan operation');
  const [p, q, r] = coordinateFanIndices(app.binding, boundary.cycle.length).map((index) => boundary.cycle[index].point);
  const sides = [fanSideReuse(proof, p, q), fanSideReuse(proof, p, r)] as const;
  const [first, second] = sides;
  const normal = proof.applications.find((candidate) => candidate.binding.kind === 'plane.normal');
  if (!first || !second || !normal || normal.output.kind !== 'vector' || first.app === second.app) return { sides, cross: null };
  const [u, v] = normal.premises.map((ref) => ref.app);
  if (!((first.app.id === u && second.app.id === v) || (first.app.id === v && second.app.id === u))) return { sides, cross: null };
  const raw = normal.output.cross ?? normal.output.value;
  const sign = (first.sign * second.sign * (first.app.id === u ? 1 : -1)) as 1 | -1;
  return { sides, cross: vEq(app.output.value, sign === 1 ? raw : vNeg(raw)) ? { normal, sign } : null };
}
/** Rows a fan triangle prints: the sides it computes itself (the first side of a later triangle is the previous triangle's second) and the product. */
function fanPrintedRows(reuse: FanReuse, firstTriangle: boolean): number {
  if (reuse.cross) return 1;
  return 1 + (firstTriangle && !reuse.sides[0] ? 1 : 0) + (reuse.sides[1] ? 0 : 1);
}

/** Count matrix and aligned rows, not entries in a formula array. */
/**
 * The boundary written in the order the task names its plane when that order is a rotation or a reflection of the
 * cycle; the proof itself keeps its canonical start (checked proofs do not depend on how the plane was written).
 */
function namedCycle(cycle: readonly string[], target: CoordinateTarget): readonly string[] {
  if (target.kind !== 'section') return cycle;
  const named = target.displayOrder,
    n = cycle.length;
  if (named.length !== n) return cycle;
  for (const direction of [1, n - 1])
    for (let start = 0; start < n; start++) if (named.every((id, i) => id === cycle[(start + direction * i) % n])) return named;
  return cycle;
}

export function coordinatePhysicalRows(lines: readonly string[]): number {
  return lines.reduce((rows, line) => rows + line.split('\\\\').length, 0);
}
export function coordinateStage(app: CoordinateApplication, c2 = false): number {
  if (!c2) requireCoordinateC1Application(app);
  switch (app.binding.kind) {
    case 'source.regular-dimension':
    case 'regular.frame':
    case 'regular.base':
    case 'regular.vertex':
    case 'source.division':
    case 'point.affine':
    case 'source.length':
    case 'length.from-source':
    case 'frame':
    case 'template.vertex':
      return 0;
    case 'vector.difference':
    case 'plane.normal':
      return 1;
    case 'plane.equation-defined':
      return 2;
    case 'plane.equation':
      return c2 ? 1 : 2;
    case 'plane.value':
    case 'edge.meet-authored':
    case 'edge.meet':
      return 3;
    case 'section.boundary':
      // Identify the checked polygon beside the area calculation, once all edge meets are established.
      return c2 ? 4 : 3;
    case 'section.parallelogram':
    case 'area.from-axis-trapezoid':
    case 'area.parallelogram-cross':
    case 'area.from-parallelogram':
    case 'area.fan-cross':
    case 'area.edge-cross':
      return 4;
    case 'vector.sum':
    case 'area.from-cross':
      return c2 ? 4 : 5;
  }
}
function evaluationGroups(apps: readonly CoordinateApplication[]) {
  const groups: { value: Rad; apps: CoordinateApplication[] }[] = [];
  for (const app of apps)
    if (app.output.kind === 'evaluation') {
      const value = app.output.value;
      let group = groups.find((entry) => radEq(entry.value, value));
      if (!group) {
        group = { value, apps: [] };
        groups.push(group);
      }
      group.apps.push(app);
    }
  return groups;
}
function equationLines(
  output: Extract<CoordinateOutput, { kind: 'plane' }>,
  position: V3,
  variables: CoordinateSymbols = ['x', 'y', 'z'],
  c2 = false,
): string[] {
  const terms = components(output.normal)
    .map((value, i) =>
      radIsZero(value)
        ? null
        : { negative: radSign(value) < 0, tex: `${radEq(radAbs(value), RAD_ONE) ? '' : factor(radAbs(value))}${variables[i]}` },
    )
    .filter((term) => term !== null);
  const chain = (items: typeof terms) => items.map((term, i) => `${term.negative ? '-' : i ? '+' : ''}${term.tex}`).join('');
  const lines: string[] = [`d=\\mathbf n\\cdot ${vecToTex(position)}=${radToTex(output.offset)}`];
  // The auxiliary function only keeps a long left-hand side within a row: the integer form `ax+by+cz` is written whole.
  const integral = components(output.normal).every((value) => radAsRat(value)?.d === 1n);
  const flat = terms.length <= 2 || (!c2 && integral && approximateWidth(chain(terms)) <= CHAIN_GLYPHS);
  if (flat) lines.push(`f(${variables.join(',')})=${chain(terms)}`);
  else
    lines.push(
      `g(${variables.slice(0, 2).join(',')})=${chain(terms.slice(0, 2))}`,
      `f(${variables.join(',')})=g(${variables.slice(0, 2).join(',')})${terms[2].negative ? '' : '+'}${chain(terms.slice(2))}`,
    );
  lines.push(`\\alpha:\ ${flat ? chain(terms) : `f(${variables.join(',')})`}=d=${radToTex(output.offset)}`);
  return lines;
}
const boundaryOf = (proof: CheckedCoordinateProof): Extract<CoordinateOutput, { kind: 'boundary' }> => {
  const output = proof.applications.find((app) => app.output.kind === 'boundary')?.output;
  if (output?.kind !== 'boundary') throw new Error('Coordinate template requires a checked section boundary');
  return output;
};
/** The square's half-side offsets are immediate in a centered pyramid frame. */
function centeredSquareTrapezoid(proof: CheckedCoordinateProof): boolean {
  return (
    proof.candidate.recipe === 'axis-trapezoid' &&
    proof.source.regular?.kind === 'pyramid' &&
    proof.source.regular.n === 4 &&
    proof.source.regular.origin === 'center'
  );
}

const isMidpoint = (division: CoordinateOutput | undefined) =>
  division?.kind === 'division' && radEq(division.share, radDiv(RAD_ONE, radFromInt(2))!);

function groupedMidpoints(apps: readonly CoordinateApplication[]): ReadonlySet<string> {
  const divisions = new Set(apps.filter((app) => isMidpoint(app.output)).map((app) => app.id));
  return new Set(
    apps.flatMap((app) => (app.binding.kind === 'point.affine' && divisions.has(app.premises[0].app) ? [app.id, app.premises[0].app] : [])),
  );
}

/** Structural envelopes include collective classification, with every application retained. */
function wholeBlockRows(proof: CheckedCoordinateProof, apps: readonly CoordinateApplication[], c2 = false): number {
  let rows = 0;
  if (c2) {
    const compact = centeredSquareTrapezoid(proof);
    const midpoints = compact ? groupedMidpoints(apps) : new Set<string>();
    for (const app of apps) {
      if (compact && app.output.kind === 'regular-base') continue;
      if (compact && (app.output.kind === 'frame' || midpoints.has(app.id))) {
        rows += app.output.kind === 'division' ? 0 : 1;
        continue;
      }
      if (
        app.binding.kind === 'source.length' ||
        app.binding.kind === 'length.from-source' ||
        (app.output.kind === 'position' && app.binding.kind === 'template.vertex' && isNativeOrigin(proof, app.output.point)) ||
        app.output.kind === 'evaluation' ||
        app.binding.kind === 'edge.meet-authored' ||
        (app.output.kind === 'edge' && app.output.meeting.kind !== 'crossing')
      )
        continue;
      const bases = coordinateC2PhaseRowBases(
        app.binding.kind,
        { kind: 'operation', phase: 'whole' },
        {
          planeTerms: app.output.kind === 'plane' ? components(app.output.normal).filter((v) => !radIsZero(v)).length : undefined,
          crossing: app.output.kind === 'edge' && app.output.meeting.kind === 'crossing',
        },
      );
      rows +=
        app.binding.kind === 'vector.difference'
          ? 1
          : app.binding.kind === 'plane.normal'
            ? app.output.kind === 'vector' && app.output.cross
              ? 2
              : 1
            : app.binding.kind === 'section.parallelogram'
              ? 2
              : app.binding.kind === 'area.parallelogram-cross' || app.binding.kind === 'vector.sum'
                ? 1
                : app.binding.kind === 'area.fan-cross' && app.output.kind === 'vector'
                  ? fanPrintedRows(fanReuse(proof, app, boundaryOf(proof)), app.output.triangles![0] === 1)
                  : bases.length;
    }
    rows += Math.ceil(apps.filter((app) => app.binding.kind === 'edge.meet-authored').length / 3);
    for (const group of evaluationGroups(apps)) rows += Math.ceil(group.apps.length / 3);
    for (const kind of ['contained', 'none'] as const)
      rows += Math.ceil(apps.filter((app) => app.output.kind === 'edge' && app.output.meeting.kind === kind).length / 3);
    return rows;
  }
  for (const app of apps)
    switch (app.binding.kind) {
      case 'source.length':
      case 'length.from-source':
      case 'template.vertex':
        rows++;
        break;
      case 'frame':
        rows += 2;
        break;
      case 'vector.difference':
        rows += 2;
        break;
      case 'plane.normal':
      case 'area.fan-cross':
        rows += 5;
        break;
      case 'plane.equation':
        if (app.output.kind === 'plane' && 'through' in app.output)
          rows += equationLines(app.output, proof.source.points[app.output.through[0]].position).length;
        break;
      case 'plane.value':
        break;
      case 'edge.meet':
        if (app.output.kind === 'edge' && app.output.meeting.kind === 'crossing') rows += 3;
        break;
      case 'section.boundary':
        rows++;
        break;
      case 'vector.sum':
        rows += 3;
        break;
      case 'area.from-cross':
        rows += 5;
        break;
    }
  for (const group of evaluationGroups(apps)) rows += Math.ceil(group.apps.length / 3);
  for (const kind of ['contained', 'none'] as const)
    rows += Math.ceil(apps.filter((app) => app.output.kind === 'edge' && app.output.meeting.kind === kind).length / 3);
  return rows;
}

export function coordinateBlockRows(
  proof: CheckedCoordinateProof,
  nodes: readonly CoordinatePresentationNode[],
  presentation = prepareCoordinatePresentation(proof),
): number {
  const owners = new Map(proof.applications.map((app) => [app.id, app]));
  const whole = nodes.filter((node) => node.payload.kind === 'operation' && node.payload.phase === 'whole');
  return (
    wholeBlockRows(
      proof,
      whole.map((node) => owners.get(node.owner)!),
      presentation.layout === 'c2a',
    ) +
    nodes.filter((node) => !whole.includes(node)).reduce((rows, node) => rows + presentation.metadata.get(node.id)!.profile.physicalRows, 0)
  );
}

/** Algebraic display names occupy their own namespace; none are geometric labels or the scale a. */
export function coordinateScalarNames(presentation: CheckedCoordinatePresentation, reserved: readonly string[] = []) {
  const names = new Map<string, { tex: string; plain: string }>();
  const occupied = new Set(['a', ...reserved.map(displayName)]);
  let prefix = 0,
    alias = 0;
  for (const [id, definition] of presentation.symbols) {
    let n = definition.kind === 'prefix' ? ++prefix : ++alias;
    const glyph =
      definition.kind === 'prefix'
        ? '\\rho'
        : definition.slot.kind === 'length.value' || definition.slot.kind === 'frame.length'
          ? 'L'
          : definition.slot.kind === 'root.exact'
            ? '\\sigma'
            : definition.slot.kind === 'area.squared'
              ? 'Q'
              : 'c';
    const plainGlyph = glyph === '\\rho' ? 'ρ' : glyph === '\\sigma' ? 'σ' : glyph;
    while (occupied.has(displayName(`${plainGlyph}${n}`))) n = definition.kind === 'prefix' ? ++prefix : ++alias;
    const plain = displayName(`${plainGlyph}${n}`);
    occupied.add(plain);
    names.set(id, { tex: `${glyph}_{${n}}`, plain });
  }
  return names;
}
export function coordinateAreaTex(
  proof: CheckedCoordinateProof,
  presentation: CheckedCoordinatePresentation,
  names: CoordinateScalarDisplayNames = coordinateScalarNames(
    presentation,
    Object.values(proof.source.points).map((point) => point.name),
  ),
) {
  const root = proof.candidate.root.app;
  const exact = proof.value.exact === null ? undefined : presentation.aliases.get(coordinateScalarKey({ owner: root, kind: 'root.exact' }));
  const squared = presentation.aliases.get(coordinateScalarKey({ owner: root, kind: 'area.squared' }));
  const selected = exact ?? (proof.value.exact === null ? squared : undefined);
  const tex = exact
    ? names.get(exact.symbol)!.tex
    : proof.value.exact === null && squared
      ? `\\sqrt{${names.get(squared.symbol)!.tex}}`
      : proof.value.exact === null
        ? `\\sqrt{${radToTex(proof.value.squared)}}`
        : radToTex(proof.value.exact);
  // The proof retains the exact root decision; formatting does not extract it again.
  const value = {
    exact: proof.value.exact,
    tex,
    plain: proof.value.exact === null ? `√(${radToPlain(proof.value.squared)})` : radToPlain(proof.value.exact),
    approx: proof.value.exact === null ? Math.sqrt(Math.max(0, radToNumber(proof.value.squared))) : radToNumber(proof.value.exact),
    sum: false,
  };
  return { exact: tex, answer: lengthAnswer(value), symbolUses: selected ? [selected.symbol] : [] };
}

export function createCoordinateTemplate(
  proof: CheckedCoordinateProof,
  presentation: CheckedCoordinatePresentation = prepareCoordinatePresentation(proof),
  variables: CoordinateSymbols = ['x', 'y', 'z'],
  scalarNames: CoordinateScalarDisplayNames = coordinateScalarNames(
    presentation,
    Object.values(proof.source.points).map((point) => point.name),
  ),
  pointAliases: readonly CoordinatePointAlias[] = [],
): GraphBlockTemplate<CoordinatePresentationNode> {
  const c2 = presentation.layout === 'c2a';
  const compactTrapezoid = c2 && centeredSquareTrapezoid(proof);
  const alongX = (value: V3) => !radIsZero(value.x) && radIsZero(value.y) && radIsZero(value.z);
  const axisPlane =
    compactTrapezoid &&
    proof.applications.some(({ output }) => output.kind === 'vector' && output.role === 'difference' && alongX(output.value));
  if (!c2) requireCoordinateC1Proof(proof);
  const target = proof.source.target;
  const planeCues = (point: (id: string) => { position: V3 }, showDirections = true) => {
    const definition = coordinateDefinition(target);
    const anchor = definition.form === 'points' || definition.form === 'parallel-line' ? definition.through[0] : definition.through;
    const directions = coordinateDirections(definition).map(
      ([a, b]) => [point(a).position, point(b).position] as const,
    ) as unknown as readonly [readonly [V3, V3], readonly [V3, V3]];
    return normalPlaneCues(
      point(anchor).position,
      directions,
      'n',
      definition.form === 'points' ? definition.through.map((id) => point(id).position) : undefined,
      showDirections,
    );
  };
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const nodeArchive = new Map(presentation.nodes.map((node) => [node.id, node]));
  const boundaryOutput = proof.applications.find((app) => app.output.kind === 'boundary')?.output;
  if (boundaryOutput?.kind !== 'boundary') throw new Error('Coordinate template requires a checked section boundary');
  const boundary = boundaryOutput;
  const symbols = new Map<string, string>();
  let difference = 0,
    sum = 0;
  for (const app of proof.applications) {
    const o = app.output;
    if (o.kind === 'vector') {
      const name =
        o.role === 'difference'
          ? ['\\mathbf u', '\\mathbf v'][difference++]
          : o.role === 'normal'
            ? '\\mathbf n'
            : o.role === 'fan' || o.role === 'edge-cross'
              ? `\\mathbf w_{${o.triangles?.[0] ?? o.boundaryEdges![0] + 1}}`
              : `\\mathbf W_{${++sum}}`;
      if (!name) throw new Error('Coordinate symbol exceeds the finite presentation vocabulary');
      symbols.set(o.symbol, name);
    }
  }
  const symbol = (id: string) => {
    const name = symbols.get(id);
    if (!name) throw new Error('Missing checked algebraic symbol');
    return name;
  };
  const read = <K extends CoordinateOutput['kind']>(
    app: CoordinateApplication,
    at: number,
    kind: K,
  ): Extract<CoordinateOutput, { kind: K }> => {
    const ref = app.premises[at],
      o = ref && archive.get(ref.app)?.output;
    if (!o || o.kind !== kind) throw new Error('Coordinate fragment lacks its typed operand');
    return o as Extract<CoordinateOutput, { kind: K }>;
  };
  const numericEquality = createCoordinateScalarEquality(presentation, scalarNames);
  const axes = ['x', 'y', 'z'] as const;
  const scalarValue = (slot: CoordinateScalarSlot) => {
    const record = presentation.scalars.get(coordinateScalarKey(slot));
    if (!record) throw new Error('Missing checked scalar slot');
    return record.value;
  };
  const scalar = (slot: CoordinateScalarSlot, context?: 'factor' | 'power-base' | 'subtrahend') => {
    const reference = coordinateScalarReference(presentation, slot);
    const value = reference.kind === 'symbol' ? scalarNames.get(reference.symbol)!.tex : scalarValue(slot);
    return context ? valueInContextTex(value, context) : typeof value === 'string' ? value : radToTex(value);
  };
  const vectorSlots = (
    owner: string,
    kind: 'position.value' | 'vector.value' | 'normal.cross' | 'plane.normal' | 'frame.position',
  ): CoordinateScalarSlot[] => axes.map((axis) => ({ owner, kind, axis }));
  const tuple = (slots: readonly CoordinateScalarSlot[], value?: V3) =>
    value && slots.every((slot) => coordinateScalarReference(presentation, slot).kind === 'literal')
      ? vecToTex(value)
      : `\\left(${slots.map((slot) => scalar(slot)).join(';\\ ')}\\right)`;
  const matrix = (first: readonly CoordinateScalarSlot[], second: readonly CoordinateScalarSlot[]) =>
    `\\begin{vmatrix}\\vec i&\\vec j&\\vec k\\\\${first.map((slot) => scalar(slot)).join('&')}\\\\${second.map((slot) => scalar(slot)).join('&')}\\end{vmatrix}`;
  const parent = (app: CoordinateApplication, at: number) => archive.get(app.premises[at].app)!;
  const squared = (slot: CoordinateScalarSlot) => `${scalar(slot, 'power-base')}^2`;
  /** The value of `4S²`, which the sum of the squared cross-product components comes out at; empty where S² is a named symbol. */
  const fourSquaredArea = (owner: string): string => {
    const slot: CoordinateScalarSlot = { owner, kind: 'area.squared' };
    if (coordinateScalarReference(presentation, slot).kind === 'symbol') return '';
    return `=${radToTex(radMul(scalarValue(slot), radFromInt(4)))}`;
  };
  function wholeFragment(app: CoordinateApplication, context: GraphNamingContext, midpoints: ReadonlySet<string>): Fragment {
    if (archive.get(app.id) !== app) throw new Error('Coordinate fragment is outside its checked proof');
    const uses = new Set<string>(),
      lines: string[] = [],
      cues: Cue[] = [];
    const point = (id: string) => {
      uses.add(id);
      return context.point(id);
    };
    const tex = (id: string) => escapeName(point(id).name),
      edge = (ids: readonly string[]) => ids.map(tex).join('');
    const segment = (a: string, b: string) => cues.push({ kind: 'segment', from: point(a).position, to: point(b).position, color: 'a' });
    const polygon = (ids: readonly string[] = boundary.cycle.map((corner) => corner.point)) =>
      cues.push({ kind: 'polygon', points: ids.map((id) => point(id).position), color: 'result' });
    if (!c2) requireCoordinateC1Application(app);
    const output = app.output;
    let label: string | undefined;
    switch (output.kind) {
      case 'dimension': {
        lines.push(`${output.parameter === 'a' ? '\\ell' : 'h'}=${scalar({ owner: app.id, kind: 'dimension.value' })}`);
        segment(proof.source.vertices[0], proof.source.vertices[1]);
        break;
      }
      case 'regular-base': {
        const a = proof.source.regular!;
        if (!compactTrapezoid)
          lines.push(
            a.kind === 'prism' ? '\\eta=\\dfrac{\\sqrt3}{2}\\ell' : '\\eta=\\ell',
            a.kind === 'prism' ? '\\mathbf c=(\\ell/2;\\eta/3;0)' : '\\mathbf c=(\\ell/2;\\ell/2;0)',
            a.origin === 'center' ? '\\mathbf r_{\\mathrm{center}}=\\mathbf r_{\\mathrm{vertex}}-\\mathbf c' : 'z_{\\mathrm{upper}}=h',
          );
        polygon(proof.source.vertices.slice(0, a.n));
        break;
      }
      case 'length': {
        if (c2 && (app.binding.kind === 'source.length' || app.binding.kind === 'length.from-source')) {
          segment(...output.edge);
          break;
        }
        const actual = edge(output.edge),
          given = edge(output.givenEdge);
        lines.push(`${actual}=${actual === given ? '' : `${given}=`}${scalar({ owner: app.id, kind: 'length.value' })}`);
        segment(...output.edge);
        break;
      }
      case 'frame': {
        if (proof.source.regular) {
          lines.push(`O${variables[0]}\\uparrow\\uparrow ${edge(proof.source.vertices.slice(0, 2))}`);
          if (!compactTrapezoid)
            lines.push(`O${variables[1]}\\perp O${variables[0]},\\quad O${variables[2]}\\perp O${variables[0]}${variables[1]}`);
          polygon(proof.source.vertices.slice(0, proof.source.regular.n));
          if (compactTrapezoid) cues.push({ kind: 'coordinate-frame', color: 'aux' });
          break;
        }
        if (!output.origin || !output.ends) throw new Error('Native frame requires axis endpoints');
        lines.push(
          `O=${tex(output.origin)},\\quad O${variables[0]}\\uparrow\\uparrow ${edge([output.origin, output.ends[0]])}`,
          `O${variables[1]}\\uparrow\\uparrow ${edge([output.origin, output.ends[1]])},\\quad O${variables[2]}\\uparrow\\uparrow ${edge([output.origin, output.ends[2]])}`,
        );
        for (const end of output.ends) segment(output.origin, end);
        break;
      }
      case 'division': {
        const share = scalar({ owner: app.id, kind: 'division.share' });
        const t = `t_{${tex(output.point)}}`;
        if (!midpoints.has(app.id))
          lines.push(
            output.ratio
              ? `${t}=${quotientSubstitutionTex([{ tex: radToTex(output.ratio.m) }], [`${radToTex(output.ratio.m)}+${radToTex(output.ratio.n)}`])}=${share}`
              : `${t}=${share}`,
          );
        segment(output.from, output.to);
        break;
      }
      case 'parallelogram': {
        if (c2) {
          for (const side of [0, 1] as const) {
            const pair = (i: number) => edge([output.cycle[i], output.cycle[(i + 1) % 4]]);
            lines.push(`\\overrightarrow{${pair(side)}}=-\\overrightarrow{${pair(side + 2)}}=${vecToTex(output.sides[side])}`);
          }
          polygon();
          break;
        }
        for (const side of [0, 1, 2, 3] as const) {
          const a = output.cycle[side],
            b = output.cycle[(side + 1) % 4];
          lines.push(`\\overrightarrow{${edge([a, b])}}=${tex(b)}-${tex(a)}=${vecToTex(output.sides[side])}`);
        }
        for (const side of [0, 1]) {
          const pair = (i: number) => edge([output.cycle[i], output.cycle[(i + 1) % 4]]);
          lines.push(`\\overrightarrow{${pair(side)}}=-\\overrightarrow{${pair(side + 2)}}`);
        }
        polygon();
        break;
      }
      case 'position':
        if (app.binding.kind === 'point.affine') {
          const division = read(app, 0, 'division');
          if (midpoints.has(app.id)) {
            lines.push(
              `${tex(output.point)}=\\dfrac{${tex(division.from)}+${tex(division.to)}}{2}=${tuple(vectorSlots(app.id, 'position.value'), output.value)}`,
            );
            segment(division.from, division.to);
            const midpoint = point(output.point);
            cues.push({ kind: 'point', at: midpoint.position, label: displayName(midpoint.name), color: 'aux' });
            break;
          }
          lines.push(
            `${tex(output.point)}=${tuple(vectorSlots(parent(app, 1).id, 'position.value'))}+${scalar({ owner: parent(app, 0).id, kind: 'division.share' }, 'factor')}\\,(${tuple(vectorSlots(parent(app, 2).id, 'position.value'))}-${tuple(vectorSlots(parent(app, 1).id, 'position.value'))})`,
          );
          segment(division.from, division.to);
        }
        // The origin's coordinates are already fixed by O=A in the frame, not a second calculation.
        if (!(c2 && app.binding.kind === 'template.vertex' && isNativeOrigin(proof, output.point)))
          lines.push(`${tex(output.point)}${tuple(vectorSlots(app.id, 'position.value'), output.value)}`);
        cues.push({ kind: 'point', at: point(output.point).position, label: displayName(point(output.point).name), color: 'aux' });
        break;
      case 'vector': {
        const name = symbol(output.symbol);
        if (output.role === 'difference') {
          const a = read(app, 0, 'position'),
            b = read(app, 1, 'position');
          if (axisPlane && alongX(output.value))
            lines.push(`${edge([a.point, b.point])}\\parallel O${variables[0]}\\quad\\Longrightarrow\\quad n_{${variables[0]}}=0`);
          else if (c2)
            lines.push(
              `${name}=\\overrightarrow{${edge([a.point, b.point])}}=${tex(b.point)}-${tex(a.point)}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
            );
          else
            lines.push(
              `\\overrightarrow{${edge([a.point, b.point])}}=${tuple(vectorSlots(parent(app, 1).id, 'position.value'), b.value)}-${tuple(vectorSlots(parent(app, 0).id, 'position.value'), a.value)}`,
              `${name}=\\overrightarrow{${edge([a.point, b.point])}}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
            );
          cues.push({
            kind: 'vector',
            from: point(a.point).position,
            to: point(b.point).position,
            color: 'a',
            label: name.replace(/\\mathbf /g, ''),
          });
        } else if (output.role === 'normal') {
          const a = read(app, 0, 'vector'),
            b = read(app, 1, 'vector');
          const product = output.cross ? CROSS_SYMBOL : name;
          const determinant = [...vectorSlots(parent(app, 0).id, 'vector.value'), ...vectorSlots(parent(app, 1).id, 'vector.value')].every(
            (slot) => coordinateScalarReference(presentation, slot).kind === 'literal',
          )
            ? crossDeterminantTex(a.value, b.value)
            : matrix(vectorSlots(parent(app, 0).id, 'vector.value'), vectorSlots(parent(app, 1).id, 'vector.value'));
          if (axisPlane && radIsZero(output.value.x)) {
            const transverse = alongX(a.value) ? b : a;
            lines.push(
              `${name}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)},\\quad ${name}\\cdot ${symbol(transverse.symbol)}=0`,
            );
          } else if (c2) {
            lines.push(
              `${product}=${symbol(a.symbol)}\\times ${symbol(b.symbol)}=${tuple(vectorSlots(app.id, output.cross ? 'normal.cross' : 'vector.value'), output.cross ?? output.value)}`,
            );
            if (output.cross)
              lines.push(
                `${name}=${radToTex(reductionFactor(output))}\\cdot ${CROSS_SYMBOL}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
              );
          } else {
            lines.push(`${product}=${symbol(a.symbol)}\\times ${symbol(b.symbol)}`);
            if (output.cross)
              // The product closes on the determinant's row, so the reduction below does not cost a row of the step.
              lines.push(
                `${product}=${determinant}=${tuple(vectorSlots(app.id, 'normal.cross'), output.cross)}`,
                `${name}=${radToTex(reductionFactor(output))}\\cdot ${CROSS_SYMBOL}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
              );
            else lines.push(`${name}=${determinant}`, `${name}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`);
          }
          cues.push(...planeCues(point));
        } else if (output.role === 'fan') {
          const i = output.triangles![0],
            [p, q, r] =
              app.binding.kind === 'area.fan-cross'
                ? coordinateFanIndices(app.binding, boundary.cycle.length).map((index) => boundary.cycle[index])
                : [];
          const entries = (index: number) =>
            axes
              .map((axis) => {
                const end: CoordinateScalarSlot = { owner: parent(app, 0).id, kind: 'boundary.corner', index, axis };
                const start: CoordinateScalarSlot = { owner: parent(app, 0).id, kind: 'boundary.corner', index: 0, axis };
                if (radIsZero(scalarValue(start))) return scalar(end);
                if (radIsZero(scalarValue(end))) return `-${scalar(start, 'subtrahend')}`;
                if (radEq(scalarValue(end), scalarValue(start))) return '0';
                return `${scalar(end, 'factor')}-${scalar(start, 'subtrahend')}`;
              })
              .join('&');
          if (c2) {
            const reuse = fanReuse(proof, app, boundary);
            if (reuse.cross) {
              // The triangle is the plane's own: its product is the one already computed, with its sign.
              const raw = reuse.cross.normal.output;
              if (raw.kind !== 'vector') throw new Error('Foreign plane normal');
              lines.push(
                `${name}=${reuse.cross.sign === -1 ? '-' : ''}${raw.cross ? CROSS_SYMBOL : symbol(raw.symbol)}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
              );
            } else {
              for (const [side, end] of [
                [1, q],
                [2, r],
              ] as const) {
                // Consecutive fan triangles share this directed side, already calculated
                // as the second side of the previous triangle from the same first vertex;
                // a side that is a plane direction is that vector, not a second subtraction.
                if ((side === 1 && i > 1) || reuse.sides[side - 1]) continue;
                const delta = axes.map((axis): CoordinateScalarSlot => ({ owner: app.id, kind: 'fan-side-component', side, axis }));
                lines.push(`\\overrightarrow{${edge([p.point, end.point])}}=${tex(end.point)}-${tex(p.point)}=${tuple(delta)}`);
              }
              const operand = (side: 0 | 1, end: string) => {
                const reused = reuse.sides[side];
                if (!reused || reused.app.output.kind !== 'vector') return `\\overrightarrow{${edge([p.point, end])}}`;
                const vector = symbol(reused.app.output.symbol);
                return reused.sign === -1 ? `\\left(-${vector}\\right)` : vector;
              };
              lines.push(
                `${name}=${operand(0, q.point)}\\times${operand(1, r.point)}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
              );
            }
          } else
            lines.push(
              `${name}=\\overrightarrow{${edge([p.point, q.point])}}\\times\\overrightarrow{${edge([p.point, r.point])}}`,
              `${name}=\\begin{vmatrix}\\vec i&\\vec j&\\vec k\\\\${entries(i)}\\\\${entries(i + 1)}\\end{vmatrix}`,
              `${name}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
            );
          polygon([p.point, q.point, r.point]);
          segment(p.point, q.point);
          segment(p.point, r.point);
        } else if (output.role === 'edge-cross') {
          if (app.binding.kind !== 'area.edge-cross') throw new Error('Missing boundary cross operation');
          const i = app.binding.index,
            j = (i + 1) % boundary.cycle.length;
          const at = (index: number) =>
            axes.map((axis): CoordinateScalarSlot => ({ owner: parent(app, 0).id, kind: 'boundary.corner', index, axis }));
          lines.push(
            `${name}=\\mathbf r_{${tex(boundary.cycle[i].point)}}\\times\\mathbf r_{${tex(boundary.cycle[j].point)}}`,
            `${name}=${tuple(at(i))}\\times ${tuple(at(j))}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
          );
          polygon();
        } else if (output.role === 'parallelogram') {
          const equality = read(app, 1, 'parallelogram');
          const [a, b, c] = equality.cycle;
          if (c2)
            lines.push(
              `${name}=\\overrightarrow{${edge([a, b])}}\\times\\overrightarrow{${edge([b, c])}}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
            );
          else
            lines.push(
              `${name}=\\overrightarrow{${edge([a, b])}}\\times\\overrightarrow{${edge([b, c])}}`,
              `${name}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
            );
          polygon();
        } else {
          const a = read(app, 0, 'vector'),
            b = read(app, 1, 'vector');
          if (c2) lines.push(`${name}=${symbol(a.symbol)}+${symbol(b.symbol)}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`);
          else
            lines.push(
              `${name}=${symbol(a.symbol)}+${symbol(b.symbol)}`,
              `${name}=${tuple(vectorSlots(parent(app, 0).id, 'vector.value'), a.value)}+${tuple(vectorSlots(parent(app, 1).id, 'vector.value'), b.value)}`,
              `${name}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
            );
          polygon();
        }
        break;
      }
      case 'plane':
        if ('definition' in output) lines.push(`\\alpha\\ni ${tex(output.anchor)}`);
        const baseLines = equationLines(output, read(app, 1, 'position').value, variables, c2);
        baseLines[0] = `d=\\mathbf n\\cdot ${tuple(vectorSlots(parent(app, 1).id, 'position.value'), read(app, 1, 'position').value)}=${scalar({ owner: app.id, kind: 'plane.offset' })}`;
        lines.push(...baseLines);
        cues.push(...planeCues(point, false));
        break;
      case 'evaluation':
        label = `f(${tex(output.point)})-d`;
        cues.push({ kind: 'point', at: point(output.point).position, label: displayName(point(output.point).name), color: 'aux' });
        break;
      case 'edge': {
        label = `[${edge(output.edge)}]`;
        segment(...output.edge);
        if (app.binding.kind === 'edge.meet-authored') {
          label = `${tex(app.binding.point)}\\in[${edge(output.edge)}]\\cap\\alpha`;
        } else if (output.meeting.kind === 'crossing') {
          const a = read(app, 1, 'evaluation'),
            b = read(app, 2, 'evaluation'),
            corner = output.meeting.corner;
          const coordinate = tuple(
            axes.map((axis): CoordinateScalarSlot => ({ owner: app.id, kind: 'edge.corner', index: 0, axis })),
            corner.position,
          );
          const parameter = scalar({ owner: app.id, kind: 'edge.share' });
          if (compactTrapezoid && radEq(a.value, radNeg(b.value))) {
            lines.push(
              `f(${tex(a.point)})-d=-\\bigl(f(${tex(b.point)})-d\\bigr),\\quad t=${parameter}`,
              `${tex(corner.point)}=\\frac{${tex(a.point)}+${tex(b.point)}}{2}=${coordinate}`,
            );
          } else {
            lines.push(
              `t=\\dfrac{f(${tex(a.point)})-d}{f(${tex(a.point)})-f(${tex(b.point)})}`,
              `t=${parameter},\\quad 0<t<1`,
              `${tex(corner.point)}=${tex(output.edge[0])}+${scalar({ owner: app.id, kind: 'edge.share' }, 'factor')}\\,\\overrightarrow{${edge(output.edge)}}=${coordinate}`,
            );
          }
          point(corner.point);
        }
        break;
      }
      case 'boundary':
        lines.push(
          `\\alpha\\cap\\mathcal B=${edge(
            namedCycle(
              output.cycle.map((corner) => corner.point),
              target,
            ),
          )}`,
        );
        polygon();
        break;
      case 'area': {
        if (output.trapezoid) {
          const { start, bases, offset, heightSquared } = output.trapezoid;
          const [a, b, c, d] = [0, 1, 2, 3].map((i) => boundary.cycle[(start + i) % 4].point);
          const left = edge([a, b]),
            right = edge([d, c]);
          const height = radSqrt(heightSquared);
          const exactHeight = height ? radToTex(height) : `\\sqrt{${radToTex(heightSquared)}}`;
          lines.push(
            `${left}\\parallel Ox,\\quad ${right}\\parallel Ox`,
            `${left}=${radToTex(bases[0])},\\quad ${right}=${radToTex(bases[1])}`,
            `h_s=\\sqrt{${valueInContextTex(offset[0], 'power-base')}^{2}+${valueInContextTex(offset[1], 'power-base')}^{2}}=${exactHeight}`,
            `S=\\dfrac{${radToTex(bases[0])}+${radToTex(bases[1])}}{2}\\cdot ${exactHeight}=${coordinateAreaTex(proof, presentation, scalarNames).exact}`,
          );
          polygon();
          const [p, q, r, t] = [a, b, c, d].map((id) => point(id).position);
          const midpoint = vMid(p, q);
          const foot = { ...t, x: midpoint.x };
          const extension = beyondEdge({ from: t, to: r }, foot);
          const name = (first: string, last: string) => displayName(point(first).name) + displayName(point(last).name);
          cues.push(
            { kind: 'segment', from: p, to: q, label: name(a, b), color: 'a' },
            { kind: 'segment', from: t, to: r, label: name(d, c), color: 'a' },
            { kind: 'segment', from: midpoint, to: foot, label: 'hₛ', color: 'b' },
            { kind: 'angle', at: midpoint, toward1: q, toward2: foot, color: 'b' },
            ...(extension
              ? [{ kind: 'segment' as const, from: extension === 'from' ? t : r, to: foot, dashed: true, color: 'aux' as const }]
              : []),
          );
          break;
        }
        const vector = read(app, 1, 'vector');
        const [x, y, z] = vectorSlots(parent(app, 1).id, 'vector.value');
        lines.push(
          `S=${app.binding.kind === 'area.from-parallelogram' ? '' : '\\dfrac12'}\\left\\|${symbol(vector.symbol)}\\right\\|`,
          `\\begin{aligned}${app.binding.kind === 'area.from-parallelogram' ? '' : '4'}S^2&=${squared(x)}+${squared(y)}\\\\&{}+${squared(z)}${app.binding.kind === 'area.from-parallelogram' ? '' : fourSquaredArea(app.id)}\\end{aligned}`,
          `S^2=${scalar({ owner: app.id, kind: 'area.squared' })}`,
          `S=${coordinateAreaTex(proof, presentation, scalarNames).exact}`,
        );
        polygon();
        break;
      }
    }
    return { lines, cues, uses: [...uses], ...(label ? { label } : {}) };
  }
  function phasedFragment(node: CoordinatePresentationNode, context: GraphNamingContext): Fragment {
    const app = archive.get(node.owner)!;
    if (!c2) requireCoordinateC1Application(app);
    const output = app.output,
      payload = node.payload;
    const uses = new Set<string>(),
      cues: Cue[] = [],
      lines: string[] = [];
    const point = (id: string) => {
      uses.add(id);
      return context.point(id);
    };
    const tex = (id: string) => escapeName(point(id).name);
    const edge = (ids: readonly string[]) => ids.map(tex).join('');
    const segment = (ids: readonly [string, string]) =>
      cues.push({ kind: 'segment', from: point(ids[0]).position, to: point(ids[1]).position, color: 'a' });
    const ids = presentation.metadata.get(node.id)!.pointUses;
    ids.forEach((id) => {
      const p = point(id);
      cues.push({ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' });
    });
    if (output.kind === 'length' || output.kind === 'edge') segment(output.edge);
    else if (output.kind === 'frame' && output.origin && output.ends) {
      const origin = output.origin;
      output.ends.forEach((end) => segment([origin, end]));
    } else if (output.kind === 'vector' && output.role === 'difference' && app.binding.kind === 'vector.difference')
      cues.push({
        kind: 'vector',
        from: point(app.binding.from).position,
        to: point(app.binding.to).position,
        color: 'a',
        label: symbol(output.symbol).replace(/\\mathbf /g, ''),
      });
    else if ((output.kind === 'vector' && output.role === 'normal') || output.kind === 'plane')
      cues.push(...planeCues(point, output.kind === 'vector'));
    else if (ids.length >= 3) cues.push({ kind: 'polygon', points: ids.map((id) => point(id).position), color: 'result' });
    const axisName = (axis: CoordinateAxis) => variables[axes.indexOf(axis)];
    const slotName = (slot: CoordinateScalarSlot): string => {
      switch (slot.kind) {
        case 'dimension.value':
          if (output.kind === 'dimension') return output.parameter === 'a' ? '\\ell' : 'h';
          break;
        case 'division.share':
          return `t_{${output.kind === 'division' ? tex(output.point) : ''}}`;
        case 'affine.delta':
          return `\\Delta_{${axisName(slot.axis)}}`;
        case 'parallelogram.side': {
          if (output.kind === 'parallelogram')
            return `(\\overrightarrow{${edge([output.cycle[slot.side], output.cycle[(slot.side + 1) % 4]])}})_{${axisName(slot.axis)}}`;
          break;
        }
        case 'length.value':
          if (output.kind === 'length') return edge(output.edge);
          break;
        case 'frame.position':
          return `O_{${axisName(slot.axis)}}`;
        case 'frame.axis':
          return `(\\mathbf e_{${slot.index + 1}})_{${axisName(slot.axis)}}`;
        case 'frame.length':
          if (output.kind === 'frame')
            return output.origin && output.ends ? edge([output.origin, output.ends[slot.index]]) : ['\\ell', '\\ell', 'h'][slot.index];
          break;
        case 'position.value':
          if (output.kind === 'position') return `(${tex(output.point)})_{${axisName(slot.axis)}}`;
          break;
        case 'vector.value':
          if (output.kind === 'vector') return `(${symbol(output.symbol)})_{${axisName(slot.axis)}}`;
          break;
        case 'normal.cross':
          return `(${CROSS_SYMBOL})_{${axisName(slot.axis)}}`;
        case 'plane.normal':
          return `(\\mathbf n)_{${axisName(slot.axis)}}`;
        case 'plane.offset':
          return 'd';
        case 'evaluation.value':
          if (output.kind === 'evaluation') return `f(${tex(output.point)})-d`;
          break;
        case 'area.squared':
          return 'S^2';
        case 'root.exact':
          return 'S';
        case 'fan-side-component':
          if (app.binding.kind === 'area.fan-cross')
            return `(\\overrightarrow{${edge([boundary.cycle[coordinateFanIndices(app.binding, boundary.cycle.length)[0]].point, boundary.cycle[coordinateFanIndices(app.binding, boundary.cycle.length)[slot.side]].point])}})_{${axisName(slot.axis)}}`;
          break;
        case 'boundary.corner':
          if (output.kind === 'boundary') return `(${tex(output.cycle[slot.index].point)})_{${axisName(slot.axis)}}`;
          break;
        case 'edge.corner':
          if (output.kind === 'edge' && output.meeting.kind !== 'none') {
            const corners = output.meeting.kind === 'contained' ? output.meeting.corners : [output.meeting.corner];
            return `(${tex(corners[slot.index].point)})_{${axisName(slot.axis)}}`;
          }
          break;
        case 'edge.share':
          return 't';
      }
      throw new Error('Scalar field does not belong to its checked owner');
    };
    if (payload.kind === 'scalar-prefix') {
      lines.push(numericEquality(node).tex);
    } else if (payload.kind === 'scalar-alias') {
      lines.push(`${slotName(payload.slot)}=${numericEquality(node).tex}`);
    } else if (payload.phase === 'component') {
      const slot = payload.slot;
      if (slot.kind === 'affine.delta') {
        const a: CoordinateScalarSlot = { owner: parent(app, 1).id, kind: 'position.value', axis: slot.axis };
        const b: CoordinateScalarSlot = { ...a, owner: parent(app, 2).id };
        lines.push(`${slotName(slot)}=${scalar(b, 'factor')}-${scalar(a, 'subtrahend')}`);
      } else if (slot.kind === 'parallelogram.side' && output.kind === 'parallelogram') {
        const a: CoordinateScalarSlot = { owner: parent(app, 0).id, kind: 'boundary.corner', index: slot.side, axis: slot.axis };
        const b: CoordinateScalarSlot = { ...a, index: (slot.side + 1) % 4 };
        lines.push(`${slotName(slot)}=${scalar(b, 'factor')}-${scalar(a, 'subtrahend')}=${scalar(slot)}`);
      } else if (slot.kind === 'fan-side-component') {
        if (app.binding.kind !== 'area.fan-cross') throw new Error('Missing checked fan selector');
        const end: CoordinateScalarSlot = {
          owner: parent(app, 0).id,
          kind: 'boundary.corner',
          index: coordinateFanIndices(app.binding, boundary.cycle.length)[slot.side],
          axis: slot.axis,
        };
        const start: CoordinateScalarSlot = { ...end, index: coordinateFanIndices(app.binding, boundary.cycle.length)[0] };
        lines.push(`${slotName(slot)}=${scalar(end, 'factor')}-${scalar(start, 'subtrahend')}`);
      } else if (slot.kind === 'vector.value' && output.kind === 'vector' && output.cross)
        lines.push(
          `${slotName(slot)}=${radToTex(reductionFactor(output))}\\cdot ${slotName({ owner: app.id, kind: 'normal.cross', axis: slot.axis })}=${scalar(slot)}`,
        );
      else lines.push(`${slotName(slot)}=${scalar(slot)}`);
    } else if (payload.phase === 'fan-side') {
      if (app.binding.kind !== 'area.fan-cross') throw new Error('Foreign fan side');
      const indices = coordinateFanIndices(app.binding, boundary.cycle.length);
      const a = boundary.cycle[indices[0]].point,
        b = boundary.cycle[indices[payload.side]].point;
      lines.push(
        `\\overrightarrow{${edge([a, b])}}=${tex(b)}-${tex(a)}=${tuple(axes.map((axis) => ({ owner: app.id, kind: 'fan-side-component', side: payload.side, axis })))}`,
      );
    } else if (payload.phase === 'equality') {
      if (output.kind !== 'parallelogram') throw new Error('Foreign opposite sides');
      const pair = (side: number) => edge([output.cycle[side], output.cycle[(side + 1) % 4]]);
      lines.push(`\\overrightarrow{${pair(payload.pair)}}=-\\overrightarrow{${pair(payload.pair + 2)}}`);
    } else if (payload.phase === 'formula') {
      if (output.kind === 'division')
        lines.push(
          `${tex(output.point)}=${tex(output.from)}+${scalar({ owner: app.id, kind: 'division.share' }, 'factor')}\\,\\overrightarrow{${edge([output.from, output.to])}}`,
        );
      else if (output.kind === 'dimension') lines.push(`${output.parameter === 'a' ? '\\ell' : 'h'}>0`);
      else if (output.kind === 'parallelogram') lines.push(`${edge(output.cycle)}\\subset\\alpha`);
      else if (output.kind === 'frame' && proof.source.regular) {
        lines.push(
          `O${variables[0]}\\uparrow\\uparrow ${edge(proof.source.vertices.slice(0, 2))}`,
          `O${variables[1]}\\perp O${variables[0]},\\quad O${variables[2]}\\perp O${variables[0]}${variables[1]}`,
        );
      } else if (output.kind === 'frame' && output.origin && output.ends)
        lines.push(
          `O=${tex(output.origin)},\\quad O${variables[0]}\\uparrow\\uparrow ${edge([output.origin, output.ends[0]])}`,
          `O${variables[1]}\\uparrow\\uparrow ${edge([output.origin, output.ends[1]])},\\quad O${variables[2]}\\uparrow\\uparrow ${edge([output.origin, output.ends[2]])}`,
        );
      else if (output.kind === 'length')
        lines.push(`${edge(output.edge)}${edge(output.edge) === edge(output.givenEdge) ? '>0' : `=${edge(output.givenEdge)}`}`);
      else if (output.kind === 'position' && app.binding.kind === 'point.affine') {
        const d = read(app, 0, 'division');
        lines.push(
          `${tex(output.point)}=${tex(d.from)}+${scalar({ owner: parent(app, 0).id, kind: 'division.share' }, 'factor')}\\,\\overrightarrow{${edge([d.from, d.to])}}`,
        );
      } else if (output.kind === 'position' && app.binding.kind === 'regular.vertex')
        lines.push(`z_{${tex(output.point)}}=${proof.source.vertices.indexOf(output.point) < proof.source.regular!.n ? '0' : 'h'}`);
      else if (output.kind === 'position')
        lines.push(`${tex(output.point)}=O+\\overrightarrow{${edge([proof.source.vertices[0], output.point])}}`);
      else if (output.kind === 'vector') {
        const name = symbol(output.symbol);
        if (app.binding.kind === 'vector.difference') lines.push(`${name}=\\overrightarrow{${edge([app.binding.from, app.binding.to])}}`);
        else if (app.binding.kind === 'area.edge-cross')
          lines.push(
            `${name}=\\mathbf r_{${tex(boundary.cycle[app.binding.index].point)}}\\times\\mathbf r_{${tex(boundary.cycle[(app.binding.index + 1) % boundary.cycle.length].point)}}`,
          );
        else if (output.role === 'normal')
          lines.push(
            `${output.cross ? CROSS_SYMBOL : name}=${symbol(read(app, 0, 'vector').symbol)}\\times${symbol(read(app, 1, 'vector').symbol)}`,
          );
        else if (app.binding.kind === 'area.parallelogram-cross') {
          const [a, b, c] = read(app, 1, 'parallelogram').cycle;
          lines.push(`${name}=\\overrightarrow{${edge([a, b])}}\\times\\overrightarrow{${edge([b, c])}}`);
        } else if (app.binding.kind === 'area.fan-cross')
          lines.push(
            `${name}=\\overrightarrow{${edge([boundary.cycle[coordinateFanIndices(app.binding, boundary.cycle.length)[0]].point, boundary.cycle[coordinateFanIndices(app.binding, boundary.cycle.length)[1]].point])}}\\times\\overrightarrow{${edge([boundary.cycle[coordinateFanIndices(app.binding, boundary.cycle.length)[0]].point, boundary.cycle[coordinateFanIndices(app.binding, boundary.cycle.length)[2]].point])}}`,
          );
        else lines.push(`${name}=${symbol(read(app, 0, 'vector').symbol)}+${symbol(read(app, 1, 'vector').symbol)}`);
      } else if (output.kind === 'plane') lines.push(`\\mathbf n\\cdot(${variables.join(';')})=d`);
      else if (output.kind === 'evaluation') lines.push(`\\epsilon=f(${tex(output.point)})-d`);
      else if (output.kind === 'edge') lines.push(`[${edge(output.edge)}]\\cap\\alpha\\ne\\varnothing`);
      else if (output.kind === 'boundary') lines.push('\\Gamma=\\alpha\\cap\\mathcal B');
      else
        lines.push(
          `S=${app.binding.kind === 'area.from-parallelogram' ? '' : '\\dfrac12'}\\left\\|${symbol(read(app, 1, 'vector').symbol)}\\right\\|`,
        );
    } else if (payload.phase === 'substitution') {
      if (output.kind === 'dimension')
        lines.push(`${output.parameter === 'a' ? '\\ell' : 'h'}=${scalar({ owner: app.id, kind: 'dimension.value' })}`);
      else if (output.kind === 'division')
        lines.push(`${slotName({ owner: app.id, kind: 'division.share' })}=${scalar({ owner: app.id, kind: 'division.share' })}`);
      else if (output.kind === 'position' && app.binding.kind === 'point.affine') {
        for (const axis of axes)
          lines.push(
            `(${tex(output.point)})_{${axisName(axis)}}=${scalar({ owner: parent(app, 1).id, kind: 'position.value', axis }, 'factor')}+${scalar({ owner: parent(app, 0).id, kind: 'division.share' }, 'factor')}\\cdot ${scalar({ owner: app.id, kind: 'affine.delta', axis }, 'factor')}`,
          );
      } else if (output.kind === 'vector' && output.role === 'parallelogram') {
        const slots = (side: 0 | 1) =>
          axes.map((axis): CoordinateScalarSlot => ({ owner: parent(app, 1).id, kind: 'parallelogram.side', side, axis }));
        lines.push(`${symbol(output.symbol)}=${tuple(slots(0))}\\times${tuple(slots(1))}`);
      } else if (output.kind === 'vector' && (output.role === 'difference' || output.role === 'sum')) {
        for (const axis of axes) {
          const a: CoordinateScalarSlot = {
            owner: parent(app, 0).id,
            kind: output.role === 'difference' ? 'position.value' : 'vector.value',
            axis,
          };
          const b: CoordinateScalarSlot = { ...a, owner: parent(app, 1).id };
          lines.push(
            `(${symbol(output.symbol)})_{${axisName(axis)}}=${output.role === 'difference' ? `${scalar(b, 'factor')}-${scalar(a, 'subtrahend')}` : `${scalar(a, 'factor')}+${scalar(b, 'factor')}`}`,
          );
        }
      } else if (output.kind === 'vector' && app.binding.kind === 'area.edge-cross') {
        const at = (index: number) =>
          axes.map((axis): CoordinateScalarSlot => ({ owner: parent(app, 0).id, kind: 'boundary.corner', index, axis }));
        lines.push(`${symbol(output.symbol)}=${matrix(at(app.binding.index), at((app.binding.index + 1) % boundary.cycle.length))}`);
      } else if (output.kind === 'vector' && (output.role === 'normal' || output.role === 'fan')) {
        const first =
          output.role === 'normal'
            ? vectorSlots(parent(app, 0).id, 'vector.value')
            : axes.map((axis): CoordinateScalarSlot => ({ owner: app.id, kind: 'fan-side-component', side: 1, axis }));
        const second =
          output.role === 'normal'
            ? vectorSlots(parent(app, 1).id, 'vector.value')
            : axes.map((axis): CoordinateScalarSlot => ({ owner: app.id, kind: 'fan-side-component', side: 2, axis }));
        lines.push(`${output.kind === 'vector' && output.cross ? CROSS_SYMBOL : symbol(output.symbol)}=${matrix(first, second)}`);
      } else if (output.kind === 'plane' || output.kind === 'evaluation') {
        const normal =
          output.kind === 'plane' ? vectorSlots(parent(app, 0).id, 'vector.value') : vectorSlots(parent(app, 0).id, 'plane.normal');
        const position = vectorSlots(parent(app, 1).id, 'position.value');
        const products = axes.map((_axis, i) => `${scalar(normal[i], 'factor')}\\cdot ${scalar(position[i], 'factor')}`);
        lines.push(`${output.kind === 'plane' ? 'd_1' : '\\epsilon_1'}=${products[0]}+${products[1]}`);
        lines.push(
          output.kind === 'plane'
            ? `d=d_1+${products[2]}`
            : `\\epsilon+${scalar({ owner: parent(app, 0).id, kind: 'plane.offset' }, 'factor')}=\\epsilon_1+${products[2]}`,
        );
      } else if (output.kind === 'area') {
        const [x, y, z] = vectorSlots(parent(app, 1).id, 'vector.value');
        lines.push(
          `\\begin{aligned}${app.binding.kind === 'area.from-parallelogram' ? '' : '4'}S^2&=${squared(x)}+${squared(y)}\\\\&{}+${squared(z)}\\end{aligned}`,
        );
      } else if (output.kind === 'length') lines.push(`${edge(output.givenEdge)}>0`);
      else if (output.kind === 'frame') lines.push('\\mathbf e_i\\cdot\\mathbf e_j=\\delta_{ij}');
      else if (output.kind === 'position' && app.binding.kind === 'regular.vertex')
        lines.push(`z_{${tex(output.point)}}=${proof.source.vertices.indexOf(output.point) < proof.source.regular!.n ? '0' : 'h'}`);
      else if (output.kind === 'position') {
        const source = parent(app, 0).id;
        const refs = axes.map((axis, index): CoordinateScalarSlot =>
          radIsZero(output.value[axis])
            ? { owner: source, kind: 'frame.position', axis }
            : { owner: source, kind: 'frame.length', index: index as 0 | 1 | 2 },
        );
        lines.push(`${tex(output.point)}${tuple(refs)}`);
      } else if (output.kind === 'boundary') lines.push(`\\Gamma=${edge(output.cycle.map((corner) => corner.point))}`);
      else if (output.kind === 'edge' && output.meeting.kind !== 'crossing') {
        const m = output.meeting;
        lines.push(
          m.kind === 'contained'
            ? `[${edge(output.edge)}]\\subset\\alpha`
            : m.kind === 'endpoint'
              ? `[${edge(output.edge)}]\\cap\\alpha=\\{${tex(m.corner.point)}\\}`
              : `[${edge(output.edge)}]\\cap\\alpha=\\varnothing`,
        );
      } else {
        const a: CoordinateScalarSlot = { owner: parent(app, 1).id, kind: 'evaluation.value' },
          b: CoordinateScalarSlot = { owner: parent(app, 2).id, kind: 'evaluation.value' };
        const numerator: SignedTerm =
          coordinateScalarReference(presentation, a).kind === 'symbol' ? { tex: scalar(a) } : substitutedTerm(scalarValue(a));
        const denominator = signedSumTex([{ tex: scalar(a, 'factor') }, { tex: scalar(b, 'subtrahend'), negative: true }]);
        lines.push(`t=${quotientSubstitutionTex([numerator], [`\\left(${denominator}\\right)`])}`);
      }
    } else if (payload.phase === 'completion') {
      if (output.kind === 'dimension')
        lines.push(`${output.parameter === 'a' ? '\\ell' : 'h'}=${scalar({ owner: app.id, kind: 'dimension.value' })}`);
      else if (output.kind === 'division')
        lines.push(`${slotName({ owner: app.id, kind: 'division.share' })}=${scalar({ owner: app.id, kind: 'division.share' })}`);
      else if (output.kind === 'parallelogram')
        lines.push(`\\overrightarrow{${edge(output.cycle.slice(0, 2))}}\\parallel\\overrightarrow{${edge(output.cycle.slice(2, 4))}}`);
      else if (output.kind === 'length') lines.push(`${edge(output.edge)}=${scalar({ owner: app.id, kind: 'length.value' })}`);
      else if (output.kind === 'frame') lines.push(`O=${tuple(vectorSlots(app.id, 'frame.position'), output.position)}`);
      else if (output.kind === 'position') lines.push(`${tex(output.point)}${tuple(vectorSlots(app.id, 'position.value'), output.value)}`);
      else if (output.kind === 'vector' && output.cross)
        lines.push(
          `${CROSS_SYMBOL}=${tuple(vectorSlots(app.id, 'normal.cross'), output.cross)}`,
          `${symbol(output.symbol)}=${radToTex(reductionFactor(output))}\\cdot ${CROSS_SYMBOL}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
        );
      else if (output.kind === 'vector') lines.push(`${symbol(output.symbol)}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`);
      else if (output.kind === 'plane') {
        const terms = axes.map((axis, i): SignedTerm => {
          const slot: CoordinateScalarSlot = { owner: app.id, kind: 'plane.normal', axis };
          const reference = coordinateScalarReference(presentation, slot);
          const term = reference.kind === 'symbol' ? { tex: scalar(slot) } : substitutedTerm(scalarValue(slot));
          return { ...term, tex: `${term.tex}${variables[i]}` };
        });
        lines.push(
          `g(${variables.slice(0, 2).join(',')})=${signedSumTex(terms.slice(0, 2))}`,
          `f(${variables.join(',')})=g(${variables.slice(0, 2).join(',')})${terms[2].negative ? '-' : '+'}${terms[2].tex}`,
          `\\alpha:\ f(${variables.join(',')})=d`,
        );
      } else if (output.kind === 'evaluation')
        lines.push(`f(${tex(output.point)})-d=${scalar({ owner: app.id, kind: 'evaluation.value' })}`);
      else if (output.kind === 'boundary')
        lines.push(
          `\\alpha\\cap\\mathcal B=${edge(
            namedCycle(
              output.cycle.map((corner) => corner.point),
              target,
            ),
          )}`,
        );
      else if (output.kind === 'area')
        lines.push(
          `S^2=${scalar({ owner: app.id, kind: 'area.squared' })},\\quad S=${coordinateAreaTex(proof, presentation, scalarNames).exact}`,
        );
      else if (output.kind === 'edge') {
        const m = output.meeting;
        lines.push(
          m.kind === 'crossing'
            ? `${tex(m.corner.point)}${tuple(
                axes.map((axis) => ({ owner: app.id, kind: 'edge.corner', index: 0, axis })),
                m.corner.position,
              )}`
            : m.kind === 'contained'
              ? `[${edge(output.edge)}]\\subset\\alpha`
              : m.kind === 'endpoint'
                ? `[${edge(output.edge)}]\\cap\\alpha=\\{${tex(m.corner.point)}\\}`
                : `[${edge(output.edge)}]\\cap\\alpha=\\varnothing`,
        );
      }
    } else throw new Error('Unexpected whole operation in the phased fragment');
    if (coordinatePhysicalRows(lines) > presentation.metadata.get(node.id)!.profile.physicalRows)
      throw new Error('Coordinate phase exceeds its checked physical-row profile');
    return { lines, cues, uses: [...uses] };
  }
  return (block, context) => {
    const stage = coordinateStage(archive.get(block.applications[0].owner)!, c2);
    if (block.applications.some((node) => coordinateStage(archive.get(node.owner)!, c2) !== stage))
      throw new Error('Coordinate block crosses presentation stages');
    const apps = block.applications
      .filter((node) => node.payload.kind === 'operation' && node.payload.phase === 'whole')
      .map((node) => archive.get(node.owner)!);
    const midpoints = compactTrapezoid ? groupedMidpoints(apps) : new Set<string>();
    const fragments = new Map<string, Fragment>();
    for (const node of block.applications) {
      if (nodeArchive.get(node.id) !== node) throw new Error('Coordinate fragment is outside its checked presentation');
      const local = block.grouped ? context.forApplication(node.id) : context;
      fragments.set(
        node.id,
        node.payload.kind === 'operation' && node.payload.phase === 'whole'
          ? wholeFragment(archive.get(node.owner)!, local, midpoints)
          : phasedFragment(node, local),
      );
    }
    const lines: string[] = [],
      cues: Cue[] = [],
      uses = new Set<string>();
    for (const f of fragments.values()) {
      lines.push(...f.lines);
      cues.push(...f.cues);
      f.uses.forEach((id) => uses.add(id));
    }
    if (stage === 3) {
      // The same checked value may be displayed once with several named vertices.
      const values: string[] = [];
      for (const group of evaluationGroups(apps))
        for (let i = 0; i < group.apps.length; i += 3)
          values.push(
            `${group.apps
              .slice(i, i + 3)
              .map((app) => fragments.get(app.id)!.label!)
              .join('=')}=${radToTex(group.value)}`,
          );
      if (c2) {
        const authored = apps.filter((app) => app.binding.kind === 'edge.meet-authored');
        for (let i = 0; i < authored.length; i += 3)
          values.push(
            authored
              .slice(i, i + 3)
              .map((app) => fragments.get(app.id)!.label!)
              .join(',\\;'),
          );
      }
      for (const kind of ['contained', 'none'] as const) {
        const edges = apps.filter((app) => app.output.kind === 'edge' && app.output.meeting.kind === kind);
        for (let i = 0; i < edges.length; i += 3) {
          const union = edges
            .slice(i, i + 3)
            .map((app) => fragments.get(app.id)!.label!)
            .join('\\cup');
          values.push(kind === 'contained' ? `${union}\\subset\\alpha` : `\\left(${union}\\right)\\cap\\alpha=\\varnothing`);
        }
      }
      lines.unshift(...values);
    }
    const hasFrame = block.applications.some((node) => archive.get(node.owner)!.output.kind === 'frame');
    const titles = [
      hasFrame ? tr('Система координат из заданных рёбер') : tr('Координаты вершин параллелепипеда'),
      tr('Направления и нормаль сечения'),
      tr('Уравнение секущей плоскости'),
      tr('Рёбра и граница сечения'),
      '',
      tr('Площадь сечения по векторам'),
    ];
    let title = titles[stage],
      note: string;
    if (stage === 0)
      note =
        hasFrame && proof.source.template === 'cube'
          ? tr(
              'Все рёбра куба равны заданному ребру. Оси направляем вдоль трёх взаимно перпендикулярных рёбер; единичные векторы образуют ортонормированный базис. Координаты вершин получаем переносом вдоль этих рёбер.',
            )
          : hasFrame
            ? tr(
                'Заданные длины рёбер используем без повторного вычисления. Оси направляем вдоль трёх взаимно перпендикулярных рёбер; единичные векторы образуют ортонормированный базис. Остальные вершины получаем переносом вдоль этих рёбер.',
              )
            : tr(
                'Координаты остальных вершин получаем переносом вдоль рёбер в выбранном ортонормированном базисе. Имена вершин берём из условия.',
              );
    else if (stage === 1) {
      note = tr(
        'Разности координат задают два направления секущей плоскости. Их векторное произведение даёт указанную нормаль; она перпендикулярна обоим направлениям.',
      );
      if (
        block.applications.some((node) => {
          const o = archive.get(node.owner)!.output;
          return o.kind === 'vector' && o.cross;
        })
      )
        note += ` ${tr('Делим её на общий положительный множитель координат: направление не меняется, числа становятся меньше.')}`;
    } else if (stage === 2)
      note = tr(
        'Коэффициенты берём из вычисленной нормали. Подстановка заданной точки определяет правую часть d; функция f задаёт левую часть уравнения плоскости.',
      );
    else if (stage === 3) {
      const endpoints = apps.filter((app) => app.output.kind === 'edge' && app.output.meeting.kind === 'endpoint').length;
      note = tr(
        'Подставляем вершины в f и сравниваем с d. Ребро с двумя нулевыми значениями f−d лежит в плоскости, с одинаковыми ненулевыми знаками — вне её. Рёбер, имеющих с плоскостью только общий конец: {{0}}. Соседство граней задаёт порядок границы.',
        [String(endpoints)],
      );
    } else if (stage === 4 && !c2) {
      const app = block.applications
        .map((node) => archive.get(node.owner)!)
        .find((app) => app.output.kind === 'vector' && app.output.role === 'fan')!;
      if (app.output.kind !== 'vector') throw new Error('Missing checked fan');
      const i = app.output.triangles![0];
      const fan = [boundary.cycle[0], boundary.cycle[i], boundary.cycle[i + 1]].map((corner) => corner.point);
      title = tr('Векторное произведение для треугольника {{0}}', [
        namedCycle(fan, target)
          .map((id) => displayName(context.point(id).name))
          .join(''),
      ]);
      note =
        boundary.cycle.length === 3
          ? tr(
              'Векторное произведение двух сторон задаёт удвоенную ориентированную площадь треугольника. Компоненты сторон получаем вычитанием координат их концов.',
            )
          : tr(
              'Проводим диагонали из первой вершины границы. Треугольники имеют согласованную ориентацию; векторное произведение двух сторон каждого задаёт его удвоенную ориентированную площадь.',
            );
    } else
      note =
        boundary.cycle.length === 3
          ? tr(
              'Площадь треугольника равна половине длины векторного произведения двух его сторон. Квадрат и точное значение площади получаем из компонентов этого вектора.',
            )
          : tr(
              'Складываем ориентированные векторы всех треугольников без повторений. Площадь сечения равна половине длины итогового вектора; квадрат и точное значение получаем из его компонентов.',
            );
    if (c2 && stage === 4) title = tr('Площадь сечения по векторам');
    if (c2) {
      const blockOwners = [...new Map(block.applications.map((node) => [node.owner, archive.get(node.owner)!])).values()];
      const regular = proof.source.regular;
      if (stage === 0 && regular) {
        note = tr(
          'В основании используем высоту равностороннего треугольника или перпендикулярные стороны квадрата. Oz перпендикулярна основанию; h — заданная высота. При начале в центре вычитаем вектор центра из координат вершин.',
        );
      }
      if (stage === 0 && regular && hasFrame)
        note = tr(
          regular.origin === 'center'
            ? 'Начало координат — центр основания; ℓ — заданная сторона основания, h — заданная высота. Первая ось параллельна первой стороне, вторая перпендикулярна ей в плоскости основания, третья перпендикулярна основанию. Координаты вершин основания выводим из сторон; верхние вершины располагаем на высоте h.'
            : 'Начало координат — первая вершина основания; ℓ — заданная сторона основания, h — заданная высота. Первая ось идёт вдоль первой стороны, вторая перпендикулярна ей в плоскости основания, третья перпендикулярна основанию. Координаты вершин основания выводим из сторон; верхние вершины располагаем на высоте h.',
        );
      if (stage === 0 && blockOwners.some((app) => app.binding.kind === 'point.affine'))
        note = tr(
          'Координаты заданной точки получаем по концам её отрезка. От первого конца откладываем половину вектора для середины или долю m/(m+n) для отношения m : n. Для точки на прямой сохраняем заданный направленный параметр t.',
        );
      if (stage === 0 && !hasFrame) {
        const names = blockOwners.flatMap((app) =>
          app.output.kind === 'position' ? [displayName(context.point(app.output.point).name)] : [],
        );
        title = names.length
          ? tr(names.length === 1 ? 'Координаты точки {{0}}' : 'Координаты точек {{0}}', [names.join(', ')])
          : tr('Координаты и заданные длины');
      }
      if (stage === 1)
        note = tr(
          'Два непараллельных направления секущей плоскости получаем вычитанием координат. Их векторное произведение перпендикулярно обоим и, следовательно, всей плоскости. Пропорциональная нормаль задаёт ту же плоскость.',
        );
      if (stage === 2 && target.kind === 'section-defined') {
        const def = target.definition;
        note =
          def.form === 'parallel-plane'
            ? tr(
                'Параллельные плоскости имеют общую нормаль. Берём вычисленную нормаль заданной плоскости; подстановка точки, через которую проходит сечение, определяет d в уравнении n·X = d.',
              )
            : tr(
                'Направления заданной прямой и двух точек или двух заданных прямых параллельны секущей плоскости. Их нормаль и точка сечения определяют уравнение n·X = d; подстановка этой точки определяет d.',
              );
      }
      if (stage === 3) {
        note = tr(
          'Линейная функция f−d равна нулю в плоскости. Разные знаки на концах дают единственную точку ребра X = A + t·AB, где 0 < t < 1. При двух нулях лежит всё ребро, при одном — его конец; одинаковые ненулевые знаки исключают ребро. Соседние вершины границы лежат на общей грани.',
        );
        const crossing = blockOwners.flatMap((app) =>
          app.output.kind === 'edge' && app.output.meeting.kind === 'crossing'
            ? [app.output.edge.map((id) => displayName(context.point(id).name)).join('')]
            : [],
        );
        if (proof.candidate.recipe === 'axis-trapezoid') {
          note = tr(
            'На ребре с разными знаками f−d есть единственная точка сечения. Нулевое значение отмечает вершину в плоскости. Ребро с двумя нулями целиком лежит в плоскости.',
          );
          const midpoint = blockOwners.find(
            ({ binding, output }) =>
              binding.kind === 'edge.meet' &&
              output.kind === 'edge' &&
              output.meeting.kind === 'crossing' &&
              radEq(output.meeting.share, radDiv(RAD_ONE, radFromInt(2))!),
          )?.output;
          if (midpoint?.kind === 'edge' && midpoint.meeting.kind === 'crossing')
            note = fitNote(
              note +
                ' ' +
                tr('На середине {{1}} среднее двух противоположных остатков равно нулю, поэтому {{0}} лежит в плоскости.', [
                  displayName(context.point(midpoint.meeting.corner.point).name),
                  midpoint.edge.map((p) => displayName(context.point(p).name)).join(''),
                ]),
              note,
            );
        }
        title = crossing.length
          ? tr('Пересечения с рёбрами {{0}}', [crossing.join(', ')])
          : blockOwners.some((app) => app.output.kind === 'boundary')
            ? tr('Вершины сечения')
            : tr('Положение вершин относительно плоскости');
      }
      if (stage === 4) {
        const parallelogram = proof.candidate.recipe === 'box-parallelogram';
        note = parallelogram
          ? tr(
              'Векторы противоположных сторон попарно противоположны, поэтому сечение — параллелограмм. Площадь равна длине векторного произведения соседних сторон; вычисляем её по компонентам этого вектора.',
            )
          : tr(
              'Диагонали из одной вершины разбивают выпуклое сечение на треугольники. Векторные произведения двух сторон перпендикулярны плоскости и сонаправлены, их длины равны удвоенным площадям. Половина длины их суммы даёт площадь сечения.',
            );
        if (proof.candidate.recipe === 'polygon-vector-area')
          note = tr(
            'Складываем векторные произведения радиус-векторов соседних вершин по обходу границы. При переносе начала координат добавленные члены сокращаются. Начало в первой вершине даёт сумму удвоенных векторов площадей треугольников; поэтому площадь — половина длины суммы.',
          );
        const fan = blockOwners.flatMap((app) =>
          app.output.kind === 'vector' && app.output.role === 'fan'
            ? app.output.triangles!.map((index) =>
                coordinateFanIndices(
                  {
                    kind: 'area.fan-cross',
                    plane: '',
                    symbol: '',
                    origin: app.output.kind === 'vector' ? app.output.fanOrigin : undefined,
                    index,
                  },
                  boundary.cycle.length,
                )
                  .map((i) => displayName(context.point(boundary.cycle[i].point).name))
                  .join(''),
              )
            : [],
        );
        title = blockOwners.some((app) => app.output.kind === 'area')
          ? tr('Площадь сечения')
          : fan.length
            ? tr('Векторы площадей треугольников {{0}}', [fan.join(', ')])
            : proof.candidate.recipe === 'polygon-vector-area'
              ? tr('Векторная площадь по границе')
              : tr('Векторы сторон параллелограмма');
        if (proof.candidate.recipe === 'axis-trapezoid') {
          const faces = boundary.cycle.map(({ point }, at) => {
            const next = boundary.cycle[(at + 1) % boundary.cycle.length].point;
            const edgeOf = (p: string) =>
              proof.applications.find(
                ({ output }) => output.kind === 'edge' && output.meeting.kind === 'crossing' && output.meeting.corner.point === p,
              )?.output;
            const support = [point, next].flatMap((p) => {
              const meeting = edgeOf(p);
              return meeting?.kind === 'edge'
                ? [...meeting.edge]
                : proof.source.divisions?.[p]
                  ? [proof.source.divisions[p].from, proof.source.divisions[p].to]
                  : [p];
            });
            return proof.source.faces
              .find((face) => support.every((p) => face.includes(p)))
              ?.map((p) => displayName(proof.source.points[p].name))
              .join('');
          });
          const contour =
            blockOwners.some((app) => app.output.kind === 'boundary') && faces.every(Boolean)
              ? tr('Граница сечения идёт по следам {{0}}.', [
                  boundary.cycle
                    .map(
                      ({ point }, i) =>
                        `${displayName(context.point(point).name)}${displayName(context.point(boundary.cycle[(i + 1) % boundary.cycle.length].point).name)} (${faces[i]})`,
                    )
                    .join(', '),
                ]) + ' '
              : '';
          if (blockOwners.some((app) => app.output.kind === 'area')) {
            title = tr('Площадь трапеции');
            note =
              contour +
              tr(
                'Концы каждого основания имеют одинаковые y и z. Основания параллельны Ox, а высота — расстояние между их проекциями на Oyz. Находим её по Пифагору и умножаем на полусумму оснований.',
              );
          } else {
            note =
              contour ||
              tr('Соединяем соседние вершины на их общих гранях. Замкнутый контур ограничивает всё сечение выпуклого многогранника.');
            title = tr('Вершины сечения');
          }
        } else if (
          blockOwners.every((app) => app.output.kind === 'area') &&
          !parallelogram &&
          proof.candidate.recipe !== 'polygon-vector-area'
        )
          note = tr('Делим длину суммы векторов площадей на два.');
      }
    }
    if (c2 && stage === 4 && block.applications.every((node) => archive.get(node.owner)!.output.kind === 'boundary'))
      title = tr('Вершины сечения');
    if (c2 && stage === 1 && apps.some((app) => app.binding.kind === 'plane.equation')) {
      const [[a, b], [c, d]] = coordinateDirections(coordinateDefinition(target));
      title = tr('Уравнение секущей плоскости');
      note = tr(
        'Нормаль получаем из векторного произведения {{0}}{{1}} и {{2}}{{3}}, сокращая общий ненулевой множитель. В уравнение плоскости с этой нормалью подставляем координаты первой точки; две остальные точки также удовлетворяют полученному уравнению.',
        [a, b, c, d].map((id) => displayName(context.point(id).name)),
      );
      if (axisPlane)
        note = tr(
          'Направление Ox лежит в плоскости. Первая координата нормали равна нулю, а две другие выбираем из условия перпендикулярности второму направлению.',
        );
    }
    const expanded = block.applications.some((node) => node.payload.kind !== 'operation' || node.payload.phase !== 'whole');
    // Titles identify mathematical objects and fragments, independently of presentation-node order.
    const pointName = (id: string) => displayName(context.point(id).name);
    const boundaryEdgeName = (index: number) =>
      [boundary.cycle[index], boundary.cycle[(index + 1) % boundary.cycle.length]].map((corner) => pointName(corner.point)).join('');
    const objectName = (app: CoordinateApplication): string => {
      const output = app.output;
      if (output.kind === 'position') return pointName(output.point);
      if (output.kind === 'evaluation') return `f(${pointName(output.point)})−d`;
      if (output.kind === 'edge') return output.edge.map(pointName).join('');
      if (output.kind === 'vector') {
        if (output.from && output.to) return `${pointName(output.from)}${pointName(output.to)}`;
        if (output.boundaryEdges?.length) return output.boundaryEdges.map(boundaryEdgeName).join(', ');
        if (output.triangles?.length)
          return output.triangles
            .map((i) =>
              coordinateFanIndices(
                { kind: 'area.fan-cross', plane: '', symbol: '', origin: output.fanOrigin, index: i },
                boundary.cycle.length,
              )
                .map((index) => boundary.cycle[index])
                .map((corner) => pointName(corner.point))
                .join(''),
            )
            .join(', ');
        return output.role === 'normal' ? 'n' : output.cycle ? output.cycle.map(pointName).join('') : 'S';
      }
      if (output.kind === 'dimension') return output.parameter === 'a' ? 'ℓ' : 'h';
      if (output.kind === 'division') return `t(${pointName(output.point)})`;
      if (output.kind === 'length') return output.edge.map(pointName).join('');
      if (output.kind === 'area') return 'S²';
      if (output.kind === 'plane') return 'α';
      if (output.kind === 'frame') return 'Oxyz';
      if (output.kind === 'boundary') return output.cycle.map((corner) => pointName(corner.point)).join('');
      return tr('Длины основания и высота');
    };
    const scalarObjectName = (slot: CoordinateScalarSlot, app: CoordinateApplication): string => {
      const output = app.output;
      let name = objectName(app);
      if (slot.kind === 'frame.axis') name = `e${['₁', '₂', '₃'][slot.index]}`;
      else if (slot.kind === 'frame.length' && output.kind === 'frame')
        name =
          output.origin && output.ends ? [output.origin, output.ends[slot.index]].map(pointName).join('') : slot.index === 2 ? 'h' : 'ℓ';
      else if (slot.kind === 'normal.cross') name = 'm';
      else if (slot.kind === 'plane.normal') name = 'n (α)';
      else if (slot.kind === 'plane.offset') name = 'd';
      else if (slot.kind === 'root.exact') name = 'S';
      else if (slot.kind === 'area.squared') name = 'S²';
      else if (slot.kind === 'edge.share') name = `t(${name})`;
      else if (slot.kind === 'parallelogram.side' && output.kind === 'parallelogram')
        name = [output.cycle[slot.side], output.cycle[(slot.side + 1) % 4]].map(pointName).join('');
      else if (slot.kind === 'boundary.corner' && output.kind === 'boundary') name = pointName(output.cycle[slot.index].point);
      else if (slot.kind === 'edge.corner' && output.kind === 'edge' && output.meeting.kind !== 'none')
        name = pointName((output.meeting.kind === 'contained' ? output.meeting.corners : [output.meeting.corner])[slot.index].point);
      else if (slot.kind === 'fan-side-component' && app.binding.kind === 'area.fan-cross') {
        const indices = coordinateFanIndices(app.binding, boundary.cycle.length);
        name = [indices[0], indices[slot.side]].map((i) => pointName(boundary.cycle[i].point)).join('');
      }
      return name + ('axis' in slot ? `, ${slot.axis}` : '');
    };
    if (expanded) {
      const fragments = block.applications.map((node) => {
        const name = objectName(archive.get(node.owner)!);
        const payload = node.payload;
        if (payload.kind === 'scalar-prefix')
          return tr('Сумма первых {{0}} слагаемых: {{1}}', [
            String(payload.prefixEnd),
            scalarObjectName(payload.slot, archive.get(node.owner)!),
          ]);
        if (payload.kind === 'scalar-alias') return tr('Точное значение {{0}}', [scalarObjectName(payload.slot, archive.get(node.owner)!)]);
        switch (payload.phase) {
          case 'formula':
            return tr('Формула: {{0}}', [name]);
          case 'substitution':
            return tr('Вычисление: {{0}}', [name]);
          case 'completion':
            return tr('Значение: {{0}}', [name]);
          case 'component':
            return tr('Компонента {{0}}: {{1}}', [
              'axis' in payload.slot ? payload.slot.axis : '',
              scalarObjectName(payload.slot, archive.get(node.owner)!),
            ]);
          case 'fan-side': {
            const app = archive.get(node.owner)!;
            if (app.binding.kind !== 'area.fan-cross') return name;
            const indices = coordinateFanIndices(app.binding, boundary.cycle.length);
            return tr('Вектор стороны {{0}}', [
              [indices[0], indices[payload.side]].map((i) => pointName(boundary.cycle[i].point)).join(''),
            ]);
          }
          case 'equality': {
            const output = archive.get(node.owner)!.output;
            return output.kind === 'parallelogram'
              ? tr('Противоположные стороны {{0}}', [
                  [payload.pair, payload.pair + 2]
                    .map((i) => [output.cycle[i], output.cycle[(i + 1) % 4]].map(pointName).join(''))
                    .join(', '),
                ])
              : name;
          }
          case 'whole':
            return name;
        }
      });
      title = [...new Set(fragments)].join('; ');
      if (stage === 3 || block.applications.some((node) => node.payload.kind !== 'operation'))
        note = tr(
          'Длинную сумму записываем по частям: каждое равенство добавляет одно слагаемое, а последнее обозначение равно всей сумме.',
        );
      else if (stage === 0)
        note = tr(
          'Используем заданные длины и выбранный ортонормированный базис. Координаты и компоненты записываем с уже определёнными точными обозначениями.',
        );
    } else if (c2 && stage === 4 && proof.candidate.recipe === 'polygon-vector-area') {
      const vectors = block.applications.map((node) => archive.get(node.owner)!).filter((app) => app.output.kind === 'vector');
      const edges = [...new Set(vectors.flatMap((app) => (app.output.kind === 'vector' ? (app.output.boundaryEdges ?? []) : [])))];
      title = block.applications.some((node) => archive.get(node.owner)!.output.kind === 'area')
        ? tr('Площадь сечения')
        : vectors.some((app) => app.binding.kind === 'vector.sum')
          ? tr('Сумма векторов площадей: {{0}}', [edges.map(boundaryEdgeName).join(', ')])
          : tr('Векторы площадей по рёбрам {{0}}', [edges.map(boundaryEdgeName).join(', ')]);
    }
    if (c2 && stage === 0 && proof.source.regular) {
      const ownsFrame = block.applications.some((node) => archive.get(node.owner)!.binding.kind === 'regular.frame');
      const ownsDimension = block.applications.some((node) => archive.get(node.owner)!.binding.kind === 'source.regular-dimension');
      if (ownsFrame && compactTrapezoid)
        note = tr(
          'Начало O — центр квадрата. Ось Ox направлена вдоль первой стороны, Oy — в основание от этой стороны, Oz — вверх к вершине. Координаты вершин основания имеют модуль в половину стороны по обеим осям. Координаты середины усредняем по её концам.',
        );
      else if (ownsFrame)
        note = tr(
          proof.source.regular.origin === 'center'
            ? 'Начало координат — центр основания; ℓ — заданная сторона основания, h — заданная высота. Первая ось параллельна первой стороне, вторая перпендикулярна ей в плоскости основания, третья перпендикулярна основанию. Координаты вершин основания выводим из сторон; верхние вершины располагаем на высоте h.'
            : 'Начало координат — первая вершина основания; ℓ — заданная сторона основания, h — заданная высота. Первая ось идёт вдоль первой стороны, вторая перпендикулярна ей в плоскости основания, третья перпендикулярна основанию. Координаты вершин основания выводим из сторон; верхние вершины располагаем на высоте h.',
        );
      else if (ownsDimension)
        note = tr(
          'ℓ — заданная сторона основания, h — заданная высота призмы или пирамиды. Эти длины берём из условия; при общем положительном масштабе записываем их нормированные значения.',
        );
    }
    const identified = pointAliases.filter((alias) =>
      block.applications.some(
        (node) =>
          node.owner === alias.owner &&
          node.payload.kind === 'operation' &&
          (node.payload.phase === 'whole' || node.payload.phase === 'completion'),
      ),
    );
    const boundaryPrefix = block.applications.some((node) => archive.get(node.owner)!.output.kind === 'boundary')
      ? `𝓑 — ${proof.source.template === 'cube' ? tr('Куб') : proof.source.template === 'prism' ? tr('Призма') : proof.source.template === 'pyramid' ? tr('Пирамида') : tr('Прямоугольный параллелепипед')}. `
      : '';
    if (identified.length)
      note = fitNote(
        boundaryPrefix +
          tr(
            'Разные знаки f−d дают одно пересечение ребра; два нуля — всё ребро, один — конец, одинаковые ненулевые знаки исключают ребро. Вычисленные направленные доли на тех же рёбрах совпадают с определениями заданных точек {{0}}, значит пересечения — эти точки. Общие грани задают порядок границы.',
            [identified.map((alias) => displayName(alias.name)).join(', ')],
          ),
        boundaryPrefix +
          tr(
            'Разные знаки f−d дают одно пересечение; два нуля — всё ребро, один — конец; одинаковые ненулевые знаки исключают ребро. Пересечения с именами заданных точек совпадают с ними: это те же направленные доли на тех же рёбрах. Общие грани задают порядок границы.',
          ),
      );
    else note = boundaryPrefix + note;
    if (coordinatePhysicalRows(lines) > coordinateBlockRows(proof, block.applications, presentation) || coordinatePhysicalRows(lines) > 9)
      throw new Error('Coordinate fragment exceeds its physical-row profile');
    return { title, lines, note, cues, uses: [...uses] };
  };
}
