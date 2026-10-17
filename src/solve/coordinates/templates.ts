import { requireCoordinateC1Application, requireCoordinateC1Proof } from './c1Compatibility';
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
import { RAD_ONE, radAbs, radAsRat, radDiv, radEq, radFromInt, radIsZero, radMul, radSign, radToNumber, type Rad } from '../../math/rad';
import type { V3 } from '../../math/vec3';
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
import type { Cue } from '../types';
import { createCoordinateScalarEquality, type CoordinateScalarDisplayNames } from './answerDefinitions';
import { prepareCoordinatePresentation, coordinateScalarKey, coordinateScalarReference } from './presentationScalars';
import type { CheckedCoordinatePresentation, CoordinateAxis, CoordinatePresentationNode, CoordinateScalarSlot } from './presentationTypes';
import type { CheckedCoordinateProof, CoordinateApplication, CoordinateOutput, CoordinateTarget } from './types';

type Fragment = { lines: string[]; cues: Cue[]; uses: string[]; label?: string };
const components = (v: V3) => [v.x, v.y, v.z];
const factor = (value: Rad) => valueInContextTex(value, 'factor');
/** The product a normal was cut from is written with its own letter; the normal keeps `\mathbf n`. */
const CROSS_SYMBOL = '\\mathbf m';
/** The positive factor that cuts the product to the normal, read off the first non-zero coordinate of both. */
function reductionFactor(output: Extract<CoordinateOutput, { kind: 'vector' }>): Rad {
  const cross = output.cross!;
  const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(cross[key]))!;
  return radDiv(output.value[axis], cross[axis])!;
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
export function coordinateStage(app: CoordinateApplication): number {
  requireCoordinateC1Application(app);
  switch (app.binding.kind) {
    case 'source.length':
    case 'length.from-source':
    case 'frame':
    case 'template.vertex':
      return 0;
    case 'vector.difference':
    case 'plane.normal':
      return 1;
    case 'plane.equation':
      return 2;
    case 'plane.value':
    case 'edge.meet':
    case 'section.boundary':
      return 3;
    case 'area.fan-cross':
      return 4;
    case 'vector.sum':
    case 'area.from-cross':
      return 5;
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
  const flat = terms.length <= 2 || (integral && approximateWidth(chain(terms)) <= CHAIN_GLYPHS);
  if (flat) lines.push(`f(${variables.join(',')})=${chain(terms)}`);
  else
    lines.push(
      `g(${variables.slice(0, 2).join(',')})=${chain(terms.slice(0, 2))}`,
      `f(${variables.join(',')})=g(${variables.slice(0, 2).join(',')})${terms[2].negative ? '' : '+'}${chain(terms.slice(2))}`,
    );
  lines.push(`\\alpha:\ ${flat ? chain(terms) : `f(${variables.join(',')})`}=d=${radToTex(output.offset)}`);
  return lines;
}
/** Structural envelopes include collective classification, with every application retained. */
function wholeBlockRows(proof: CheckedCoordinateProof, apps: readonly CoordinateApplication[]): number {
  let rows = 0;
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
): GraphBlockTemplate<CoordinatePresentationNode> {
  requireCoordinateC1Proof(proof);
  const target = proof.source.target;
  if (target.kind !== 'section') throw new Error('C1 presentation requires a points plane');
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
            : o.role === 'fan'
              ? `\\mathbf w_{${o.triangles![0]}}`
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
  function wholeFragment(app: CoordinateApplication, context: GraphNamingContext): Fragment {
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
    requireCoordinateC1Application(app);
    const output = app.output;
    let label: string | undefined;
    switch (output.kind) {
      case 'length': {
        const actual = edge(output.edge),
          given = edge(output.givenEdge);
        lines.push(`${actual}=${actual === given ? '' : `${given}=`}${scalar({ owner: app.id, kind: 'length.value' })}`);
        segment(...output.edge);
        break;
      }
      case 'frame': {
        lines.push(
          `O=${tex(output.origin)},\\quad O${variables[0]}\\uparrow\\uparrow ${edge([output.origin, output.ends[0]])}`,
          `O${variables[1]}\\uparrow\\uparrow ${edge([output.origin, output.ends[1]])},\\quad O${variables[2]}\\uparrow\\uparrow ${edge([output.origin, output.ends[2]])}`,
        );
        for (const end of output.ends) segment(output.origin, end);
        break;
      }
      case 'position':
        lines.push(`${tex(output.point)}${tuple(vectorSlots(app.id, 'position.value'), output.value)}`);
        cues.push({ kind: 'point', at: point(output.point).position, label: displayName(point(output.point).name), color: 'aux' });
        break;
      case 'vector': {
        const name = symbol(output.symbol);
        if (output.role === 'difference') {
          const a = read(app, 0, 'position'),
            b = read(app, 1, 'position');
          lines.push(
            `\\overrightarrow{${edge([a.point, b.point])}}=${tuple(vectorSlots(parent(app, 1).id, 'position.value'), b.value)}-${tuple(vectorSlots(parent(app, 0).id, 'position.value'), a.value)}`,
            `${name}=\\overrightarrow{${edge([a.point, b.point])}}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
          );
          segment(a.point, b.point);
        } else if (output.role === 'normal') {
          const a = read(app, 0, 'vector'),
            b = read(app, 1, 'vector');
          const product = output.cross ? CROSS_SYMBOL : name;
          const determinant = [...vectorSlots(parent(app, 0).id, 'vector.value'), ...vectorSlots(parent(app, 1).id, 'vector.value')].every(
            (slot) => coordinateScalarReference(presentation, slot).kind === 'literal',
          )
            ? crossDeterminantTex(a.value, b.value)
            : matrix(vectorSlots(parent(app, 0).id, 'vector.value'), vectorSlots(parent(app, 1).id, 'vector.value'));
          lines.push(`${product}=${symbol(a.symbol)}\\times ${symbol(b.symbol)}`);
          if (output.cross)
            // The product closes on the determinant's row, so the reduction below does not cost a row of the step.
            lines.push(
              `${product}=${determinant}=${tuple(vectorSlots(app.id, 'normal.cross'), output.cross)}`,
              `${name}=${radToTex(reductionFactor(output))}\\cdot ${CROSS_SYMBOL}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
            );
          else lines.push(`${name}=${determinant}`, `${name}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`);
          polygon(target.displayOrder);
          segment(target.through[0], target.through[1]);
          segment(target.through[0], target.through[2]);
        } else if (output.role === 'fan') {
          const i = output.triangles![0],
            [p, q, r] = [boundary.cycle[0], boundary.cycle[i], boundary.cycle[i + 1]];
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
          lines.push(
            `${name}=\\overrightarrow{${edge([p.point, q.point])}}\\times\\overrightarrow{${edge([p.point, r.point])}}`,
            `${name}=\\begin{vmatrix}\\vec i&\\vec j&\\vec k\\\\${entries(i)}\\\\${entries(i + 1)}\\end{vmatrix}`,
            `${name}=${tuple(vectorSlots(app.id, 'vector.value'), output.value)}`,
          );
          polygon([p.point, q.point, r.point]);
          segment(p.point, q.point);
          segment(p.point, r.point);
        } else {
          const a = read(app, 0, 'vector'),
            b = read(app, 1, 'vector');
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
        const baseLines = equationLines(output, read(app, 1, 'position').value, variables);
        baseLines[0] = `d=\\mathbf n\\cdot ${tuple(vectorSlots(parent(app, 1).id, 'position.value'), read(app, 1, 'position').value)}=${scalar({ owner: app.id, kind: 'plane.offset' })}`;
        lines.push(...baseLines);
        polygon(target.displayOrder);
        break;
      case 'evaluation':
        label = `f(${tex(output.point)})-d`;
        cues.push({ kind: 'point', at: point(output.point).position, label: displayName(point(output.point).name), color: 'aux' });
        break;
      case 'edge': {
        label = `[${edge(output.edge)}]`;
        segment(...output.edge);
        if (output.meeting.kind === 'crossing') {
          const a = read(app, 1, 'evaluation'),
            b = read(app, 2, 'evaluation'),
            corner = output.meeting.corner;
          lines.push(
            `t=\\dfrac{f(${tex(a.point)})-d}{f(${tex(a.point)})-f(${tex(b.point)})}`,
            `t=${scalar({ owner: app.id, kind: 'edge.share' })}`,
            `${tex(corner.point)}${tuple(
              axes.map((axis): CoordinateScalarSlot => ({ owner: app.id, kind: 'edge.corner', index: 0, axis })),
              corner.position,
            )}`,
          );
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
        const vector = read(app, 1, 'vector');
        const [x, y, z] = vectorSlots(parent(app, 1).id, 'vector.value');
        lines.push(
          `S=\\dfrac12\\left\\|${symbol(vector.symbol)}\\right\\|`,
          `\\begin{aligned}4S^2&=${squared(x)}+${squared(y)}\\\\&{}+${squared(z)}${fourSquaredArea(app.id)}\\end{aligned}`,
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
    requireCoordinateC1Application(app);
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
    else if (output.kind === 'frame') output.ends.forEach((end) => segment([output.origin, end]));
    else if (output.kind === 'vector' && output.role === 'difference' && app.binding.kind === 'vector.difference')
      segment([app.binding.from, app.binding.to]);
    else if (ids.length >= 3) cues.push({ kind: 'polygon', points: ids.map((id) => point(id).position), color: 'result' });
    const axisName = (axis: CoordinateAxis) => variables[axes.indexOf(axis)];
    const slotName = (slot: CoordinateScalarSlot): string => {
      switch (slot.kind) {
        case 'length.value':
          if (output.kind === 'length') return edge(output.edge);
          break;
        case 'frame.position':
          return `O_{${axisName(slot.axis)}}`;
        case 'frame.axis':
          return `(\\mathbf e_{${slot.index + 1}})_{${axisName(slot.axis)}}`;
        case 'frame.length':
          if (output.kind === 'frame') return edge([output.origin, output.ends[slot.index]]);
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
            return `(\\overrightarrow{${edge([boundary.cycle[0].point, boundary.cycle[app.binding.index + slot.side - 1].point])}})_{${axisName(slot.axis)}}`;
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
      if (slot.kind === 'fan-side-component') {
        if (app.binding.kind !== 'area.fan-cross') throw new Error('Missing checked fan selector');
        const end: CoordinateScalarSlot = {
          owner: parent(app, 0).id,
          kind: 'boundary.corner',
          index: app.binding.index + slot.side - 1,
          axis: slot.axis,
        };
        const start: CoordinateScalarSlot = { ...end, index: 0 };
        lines.push(`${slotName(slot)}=${scalar(end, 'factor')}-${scalar(start, 'subtrahend')}`);
      } else if (slot.kind === 'vector.value' && output.kind === 'vector' && output.cross)
        lines.push(
          `${slotName(slot)}=${radToTex(reductionFactor(output))}\\cdot ${slotName({ owner: app.id, kind: 'normal.cross', axis: slot.axis })}=${scalar(slot)}`,
        );
      else lines.push(`${slotName(slot)}=${scalar(slot)}`);
    } else if (payload.phase === 'formula') {
      if (output.kind === 'frame')
        lines.push(
          `O=${tex(output.origin)},\\quad O${variables[0]}\\uparrow\\uparrow ${edge([output.origin, output.ends[0]])}`,
          `O${variables[1]}\\uparrow\\uparrow ${edge([output.origin, output.ends[1]])},\\quad O${variables[2]}\\uparrow\\uparrow ${edge([output.origin, output.ends[2]])}`,
        );
      else if (output.kind === 'length')
        lines.push(`${edge(output.edge)}${edge(output.edge) === edge(output.givenEdge) ? '>0' : `=${edge(output.givenEdge)}`}`);
      else if (output.kind === 'position')
        lines.push(`${tex(output.point)}=O+\\overrightarrow{${edge([proof.source.vertices[0], output.point])}}`);
      else if (output.kind === 'vector') {
        const name = symbol(output.symbol);
        if (app.binding.kind === 'vector.difference') lines.push(`${name}=\\overrightarrow{${edge([app.binding.from, app.binding.to])}}`);
        else if (output.role === 'normal')
          lines.push(
            `${output.cross ? CROSS_SYMBOL : name}=${symbol(read(app, 0, 'vector').symbol)}\\times${symbol(read(app, 1, 'vector').symbol)}`,
          );
        else if (app.binding.kind === 'area.fan-cross')
          lines.push(
            `${name}=\\overrightarrow{${edge([boundary.cycle[0].point, boundary.cycle[app.binding.index].point])}}\\times\\overrightarrow{${edge([boundary.cycle[0].point, boundary.cycle[app.binding.index + 1].point])}}`,
          );
        else lines.push(`${name}=${symbol(read(app, 0, 'vector').symbol)}+${symbol(read(app, 1, 'vector').symbol)}`);
      } else if (output.kind === 'plane') lines.push(`\\mathbf n\\cdot(${variables.join(';')})=d`);
      else if (output.kind === 'evaluation') lines.push(`\\epsilon=f(${tex(output.point)})-d`);
      else if (output.kind === 'edge') lines.push(`[${edge(output.edge)}]\\cap\\alpha\\ne\\varnothing`);
      else if (output.kind === 'boundary') lines.push('\\Gamma=\\alpha\\cap\\mathcal B');
      else lines.push(`S=\\dfrac12\\left\|${symbol(read(app, 1, 'vector').symbol)}\\right\|`);
    } else if (payload.phase === 'substitution') {
      if (output.kind === 'vector' && (output.role === 'difference' || output.role === 'sum')) {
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
        lines.push(`\\begin{aligned}4S^2&=${squared(x)}+${squared(y)}\\\\&{}+${squared(z)}\\end{aligned}`);
      } else if (output.kind === 'length') lines.push(`${edge(output.givenEdge)}>0`);
      else if (output.kind === 'frame') lines.push('\\mathbf e_i\\cdot\\mathbf e_j=\\delta_{ij}');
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
      if (output.kind === 'length') lines.push(`${edge(output.edge)}=${scalar({ owner: app.id, kind: 'length.value' })}`);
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
      else {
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
    const stage = coordinateStage(archive.get(block.applications[0].owner)!);
    if (block.applications.some((node) => coordinateStage(archive.get(node.owner)!) !== stage))
      throw new Error('Coordinate block crosses presentation stages');
    const fragments = new Map<string, Fragment>();
    for (const node of block.applications) {
      if (nodeArchive.get(node.id) !== node) throw new Error('Coordinate fragment is outside its checked presentation');
      const local = block.grouped ? context.forApplication(node.id) : context;
      fragments.set(
        node.id,
        node.payload.kind === 'operation' && node.payload.phase === 'whole'
          ? wholeFragment(archive.get(node.owner)!, local)
          : phasedFragment(node, local),
      );
    }
    const apps = block.applications
      .filter((node) => node.payload.kind === 'operation' && node.payload.phase === 'whole')
      .map((node) => archive.get(node.owner)!);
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
                'Координаты остальных вершин получаем переносом вдоль рёбер в выбранном ортонормированном базисе. Имена принадлежат вершинам задачи.',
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
        'Подставляем вершины в f и сравниваем с d. Ребро с двумя нулевыми значениями f−d лежит в плоскости, с одинаковыми ненулевыми знаками — вне её. {{0}} рёбер имеют только общий конец с плоскостью. Соседство граней задаёт порядок границы.',
        [String(endpoints)],
      );
    } else if (stage === 4) {
      const app = block.applications
        .map((node) => archive.get(node.owner)!)
        .find((app) => app.output.kind === 'vector' && app.output.role === 'fan')!;
      if (app.output.kind !== 'vector') throw new Error('Missing checked fan');
      const i = app.output.triangles![0];
      const fan = [boundary.cycle[0], boundary.cycle[i], boundary.cycle[i + 1]].map((corner) => corner.point);
      title = tr('Векторное произведение для треугольника {{0}}', [
        (boundary.cycle.length === 3 ? namedCycle(fan, target) : fan).map((id) => displayName(proof.source.points[id].name)).join(''),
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
    const expanded = block.applications.some((node) => node.payload.kind !== 'operation' || node.payload.phase !== 'whole');
    if (expanded) {
      const ordinal = presentation.nodes.findIndex((node) => node.id === block.applications[0].id) + 1;
      if (stage === 3 || block.applications.some((node) => node.payload.kind !== 'operation')) {
        title = tr('Точные значения');
        note = tr(
          'Записываем заданное или вычисленное значение по частям. Каждое равенство содержит не больше двух слагаемых; последнее обозначение сохраняет всю сумму. Обозначения относятся к той же геометрической величине.',
        );
      } else if (stage === 0) {
        title = tr('Координаты и заданные длины');
        note = tr(
          'Используем заданные длины и выбранный ортонормированный базис. Координаты и компоненты записываем с уже определёнными точными обозначениями.',
        );
      }
      title = tr('{{0}} · {{1}}', [title, String(ordinal)]);
    }
    if (stage === 3 && block.applications.some((node) => archive.get(node.owner)!.output.kind === 'boundary'))
      note = `𝓑 — ${proof.source.template === 'cube' ? tr('Куб') : tr('Прямоугольный параллелепипед')}. ${note}`;
    if (coordinatePhysicalRows(lines) > coordinateBlockRows(proof, block.applications, presentation) || coordinatePhysicalRows(lines) > 9)
      throw new Error('Coordinate fragment exceeds its physical-row profile');
    return { title, lines, note, cues, uses: [...uses] };
  };
}
