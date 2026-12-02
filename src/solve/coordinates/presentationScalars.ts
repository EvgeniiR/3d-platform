import { coordinateFanIndices } from './areaAlgebra';
import { requireCoordinateC1Application, requireCoordinateC1Proof } from './c1Compatibility';
/** Exact scalar decomposition only: no new proof operation and no formula formatter. */
import { radSub, type Rad } from '../../math/rad';
import { immutable, stableKey } from '../claim/identity';
import { coordinateC2PhaseRowBases } from './presentationStructure';
import { coordinateDefinition, coordinatePlaneRoles } from './semanticPlanes';
import type { CheckedCoordinateProof, CoordinateApplication, CoordinateOutput } from './types';
import type {
  CheckedCoordinatePresentation,
  CoordinateAxis,
  CoordinatePresentationOptions,
  CoordinateFragmentProfile,
  CoordinateNodeMetadata,
  CoordinatePresentation,
  CoordinatePresentationNode,
  CoordinatePresentationPayload,
  CoordinateRowProfile,
  CoordinateScalarDefinition,
  CoordinateScalarRecord,
  CoordinateScalarReference,
  CoordinateScalarSlot,
} from './presentationTypes';

const axes = ['x', 'y', 'z'] as const;
const indices = [0, 1, 2] as const;
const fail = (message: string): never => {
  throw new Error(`Coordinate presentation: ${message}`);
};
function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) fail(message);
}
export const coordinateScalarKey = (slot: CoordinateScalarSlot): string => stableKey(slot);

/** Closed payloads reject even surplus undefined fields; no caller expression is executable data. */
function sameClosed(expected: unknown, actual: unknown): boolean {
  if (expected === null || typeof expected !== 'object') return Object.is(expected, actual);
  if (!actual || typeof actual !== 'object' || Array.isArray(expected) !== Array.isArray(actual)) return false;
  const a = Object.keys(expected).sort(),
    b = Object.keys(actual).sort();
  return (
    a.length === b.length &&
    a.every((key, i) => key === b[i] && sameClosed((expected as Record<string, unknown>)[key], (actual as Record<string, unknown>)[key]))
  );
}

/** Explicit closed C2 additions; the C1 guard remains the default boundary. */
function requirePresentationApplication(app: CoordinateApplication, layout: CoordinatePresentationOptions['layout']) {
  if (layout === 'c1') {
    requireCoordinateC1Application(app);
    return;
  }
  switch (app.binding.kind) {
    case 'source.regular-dimension':
      requireThat(app.output.kind === 'dimension', 'dimension output mismatch');
      return;
    case 'regular.frame':
      requireThat(app.output.kind === 'frame', 'regular frame output mismatch');
      return;
    case 'regular.base':
      requireThat(app.output.kind === 'regular-base', 'regular base output mismatch');
      return;
    case 'regular.vertex':
      requireThat(app.output.kind === 'position', 'regular vertex output mismatch');
      return;
    case 'source.division':
      requireThat(app.output.kind === 'division', 'division output mismatch');
      return;
    case 'point.affine':
      requireThat(app.output.kind === 'position', 'affine output mismatch');
      return;
    case 'plane.equation-defined':
      requireThat(app.output.kind === 'plane' && 'definition' in app.output, 'semantic plane output mismatch');
      return;
    case 'edge.meet-authored':
      requireThat(
        app.output.kind === 'edge' && app.output.meeting.kind === 'crossing' && app.introduces.length === 0,
        'authored crossing output mismatch',
      );
      return;
    case 'section.parallelogram':
      requireThat(app.output.kind === 'parallelogram', 'equality output mismatch');
      return;
    case 'area.parallelogram-cross':
      requireThat(app.output.kind === 'vector' && app.output.role === 'parallelogram', 'parallelogram cross output mismatch');
      return;
    case 'area.fan-cross':
      requireThat(app.output.kind === 'vector' && app.output.role === 'fan', 'fan output mismatch');
      return;
    case 'area.edge-cross':
      requireThat(app.output.kind === 'vector' && app.output.role === 'edge-cross', 'boundary cross output mismatch');
      return;
    case 'area.from-parallelogram':
      requireThat(app.output.kind === 'area', 'parallelogram area output mismatch');
      return;
    case 'area.from-axis-trapezoid':
      requireThat(app.output.kind === 'area' && !!app.output.trapezoid, 'trapezoid area output mismatch');
      return;
    default:
      requireCoordinateC1Application(app);
  }
}

function archive(
  proof: CheckedCoordinateProof,
  options: CoordinatePresentationOptions = { layout: 'c1' },
): Map<string, CoordinateApplication> {
  if (options.layout === 'c1') requireCoordinateC1Proof(proof);
  const apps = new Map<string, CoordinateApplication>();
  const ancestors = new Map<string, Set<string>>();
  requireThat(proof.candidate.source === proof.source.fingerprint, 'foreign source');
  for (const app of proof.applications) {
    requirePresentationApplication(app, options.layout);
    requireThat(!apps.has(app.id) && app.source === proof.source.fingerprint, 'duplicate or foreign owner');
    requireThat(app.introduces.length <= 1, 'point allocation exceeds its owner');
    const reached = new Set<string>();
    for (const ref of app.premises) {
      requireThat(apps.get(ref.app)?.output.kind === ref.kind, 'missing or forward typed premise');
      reached.add(ref.app);
      for (const ancestor of ancestors.get(ref.app)!) reached.add(ancestor);
    }
    ancestors.set(app.id, reached);
    apps.set(app.id, app);
  }
  const root = proof.candidate.root;
  requireThat(apps.get(root.app)?.output.kind === 'area' && root.kind === 'area', 'missing area root');
  requireThat(ancestors.get(root.app)!.size + 1 === apps.size, 'disconnected owner');
  return apps;
}
function operand<K extends CoordinateOutput['kind']>(
  apps: ReadonlyMap<string, CoordinateApplication>,
  app: CoordinateApplication,
  at: number,
  kind: K,
): CoordinateApplication & { output: Extract<CoordinateOutput, { kind: K }> } {
  const ref = app.premises[at],
    found = ref && apps.get(ref.app);
  requireThat(found?.output.kind === kind, 'missing scalar operand');
  return found as CoordinateApplication & { output: Extract<CoordinateOutput, { kind: K }> };
}
function meetingCorners(output: Extract<CoordinateOutput, { kind: 'edge' }>) {
  const m = output.meeting;
  return m.kind === 'none' ? [] : m.kind === 'contained' ? m.corners : [m.corner];
}

/** Enumerate fields by output kind; a selector can never traverse an arbitrary property path. */
function slotsOf(app: CoordinateApplication, proof: CheckedCoordinateProof): CoordinateScalarSlot[] {
  const owner = app.id,
    output = app.output;
  const vector = (kind: 'frame.position' | 'position.value' | 'vector.value' | 'normal.cross' | 'plane.normal') =>
    axes.map((axis): CoordinateScalarSlot => ({ owner, kind, axis }));
  switch (output.kind) {
    case 'dimension':
      return [{ owner, kind: 'dimension.value' }];
    case 'regular-base':
      return [];
    case 'division':
      return [{ owner, kind: 'division.share' }];
    case 'parallelogram':
      return ([0, 1, 2, 3] as const).flatMap((side) =>
        axes.map((axis): CoordinateScalarSlot => ({ owner, kind: 'parallelogram.side', side, axis })),
      );
    case 'length':
      return [{ owner, kind: 'length.value' }];
    case 'frame':
      return [
        ...vector('frame.position'),
        ...indices.flatMap((index) => axes.map((axis): CoordinateScalarSlot => ({ owner, kind: 'frame.axis', index, axis }))),
        ...indices.map((index): CoordinateScalarSlot => ({ owner, kind: 'frame.length', index })),
      ];
    case 'position':
      return vector('position.value');
    case 'vector':
      return [...(output.cross ? vector('normal.cross') : []), ...vector('vector.value')];
    case 'plane':
      return [...vector('plane.normal'), { owner, kind: 'plane.offset' }];
    case 'evaluation':
      return [{ owner, kind: 'evaluation.value' }];
    case 'edge':
      return [
        ...(output.meeting.kind === 'crossing' ? [{ owner, kind: 'edge.share' } as const] : []),
        ...meetingCorners(output).flatMap((_, index) =>
          axes.map((axis): CoordinateScalarSlot => ({ owner, kind: 'edge.corner', index, axis })),
        ),
      ];
    case 'boundary':
      return output.cycle.flatMap((_, index) =>
        axes.map((axis): CoordinateScalarSlot => ({ owner, kind: 'boundary.corner', index, axis })),
      );
    case 'area':
      return [
        { owner, kind: 'area.squared' },
        ...(proof.candidate.root.app === owner && proof.value.exact !== null ? [{ owner, kind: 'root.exact' } as const] : []),
      ];
  }
}
function fanSlots(app: CoordinateApplication): CoordinateScalarSlot[] {
  if (app.binding.kind === 'point.affine') return axes.map((axis) => ({ owner: app.id, kind: 'affine.delta', axis }));
  return app.binding.kind === 'area.fan-cross'
    ? ([1, 2] as const).flatMap((side) =>
        axes.map((axis): CoordinateScalarSlot => ({ owner: app.id, kind: 'fan-side-component', side, axis })),
      )
    : [];
}
export function coordinateScalarSlots(
  proof: CheckedCoordinateProof,
  owner: string,
  options: CoordinatePresentationOptions = { layout: 'c1' },
): readonly CoordinateScalarSlot[] {
  const app = archive(proof, options).get(owner);
  requireThat(app, 'unknown scalar owner');
  return [...slotsOf(app, proof), ...fanSlots(app)];
}

function readSlot(proof: CheckedCoordinateProof, apps: ReadonlyMap<string, CoordinateApplication>, slot: CoordinateScalarSlot): Rad {
  const app = apps.get(slot.owner);
  requireThat(app, 'unknown scalar owner');
  // Exact key equality also rejects extra fields, nonintegral indices and illegal axes.
  requireThat(
    [...slotsOf(app, proof), ...fanSlots(app)].some((legal) => sameClosed(legal, slot)),
    'illegal scalar slot',
  );
  const o = app.output;
  switch (slot.kind) {
    case 'division.share':
      if (o.kind === 'division') return o.share;
      break;
    case 'parallelogram.side':
      if (o.kind === 'parallelogram') return o.sides[slot.side][slot.axis];
      break;
    case 'affine.delta': {
      requireThat(app.binding.kind === 'point.affine', 'affine selector on another operation');
      const a = operand(apps, app, 1, 'position').output,
        b = operand(apps, app, 2, 'position').output;
      return radSub(b.value[slot.axis], a.value[slot.axis]);
    }
    case 'dimension.value':
      if (o.kind === 'dimension') return o.value;
      break;
    case 'length.value':
      if (o.kind === 'length') return o.value;
      break;
    case 'evaluation.value':
      if (o.kind === 'evaluation') return o.value;
      break;
    case 'frame.position':
      if (o.kind === 'frame') return o.position[slot.axis];
      break;
    case 'frame.axis':
      if (o.kind === 'frame') return o.axes[slot.index][slot.axis];
      break;
    case 'frame.length':
      if (o.kind === 'frame') return o.lengths[slot.index];
      break;
    case 'position.value':
      if (o.kind === 'position') return o.value[slot.axis];
      break;
    case 'vector.value':
      if (o.kind === 'vector') return o.value[slot.axis];
      break;
    case 'normal.cross':
      if (o.kind === 'vector' && o.cross) return o.cross[slot.axis];
      break;
    case 'plane.normal':
      if (o.kind === 'plane') return o.normal[slot.axis];
      break;
    case 'plane.offset':
      if (o.kind === 'plane') return o.offset;
      break;
    case 'edge.share':
      if (o.kind === 'edge' && o.meeting.kind === 'crossing') return o.meeting.share;
      break;
    case 'edge.corner':
      if (o.kind === 'edge') return meetingCorners(o)[slot.index].position[slot.axis];
      break;
    case 'boundary.corner':
      if (o.kind === 'boundary') return o.cycle[slot.index].position[slot.axis];
      break;
    case 'area.squared':
      if (o.kind === 'area') return o.squared;
      break;
    case 'root.exact':
      if (proof.value.exact !== null) return proof.value.exact;
      break;
    case 'fan-side-component': {
      requireThat(app.binding.kind === 'area.fan-cross', 'fan selector on another operation');
      const boundary = operand(apps, app, 0, 'boundary').output;
      const indices = coordinateFanIndices(app.binding, boundary.cycle.length);
      return radSub(boundary.cycle[indices[slot.side]].position[slot.axis], boundary.cycle[indices[0]].position[slot.axis]);
    }
  }
  return fail('scalar output mismatch');
}
export function coordinateScalarValue(
  proof: CheckedCoordinateProof,
  slot: CoordinateScalarSlot,
  options: CoordinatePresentationOptions = { layout: 'c1' },
): Rad {
  return readSlot(proof, archive(proof, options), slot);
}
export function coordinateScalarReference(
  presentation: CheckedCoordinatePresentation,
  slot: CoordinateScalarSlot,
): CoordinateScalarReference {
  const key = coordinateScalarKey(slot);
  requireThat(presentation.scalars.has(key), 'unknown scalar reference');
  return presentation.aliases.get(key) ?? { kind: 'literal', slot };
}

/** The point set is cue geometry, not the application's algebraic symbol uses. */
function ownerPoints(
  proof: CheckedCoordinateProof,
  apps: ReadonlyMap<string, CoordinateApplication>,
  app: CoordinateApplication,
): string[] {
  const roles =
    proof.source.target.kind === 'section'
      ? proof.source.target.displayOrder
      : coordinatePlaneRoles(coordinateDefinition(proof.source.target));
  const o = app.output;
  const boundary = () => {
    const found = proof.applications.find((a) => a.output.kind === 'boundary')?.output;
    requireThat(found?.kind === 'boundary', 'missing section geometry');
    return found.cycle.map((c) => c.point);
  };
  let result: readonly string[];
  switch (o.kind) {
    case 'dimension':
      result = proof.source.vertices.slice(0, 2);
      break;
    case 'regular-base':
      result = proof.source.vertices;
      break;
    case 'length':
      result = [...o.edge, ...o.givenEdge];
      break;
    case 'frame':
      result = o.ends && o.origin ? [o.origin, ...o.ends] : proof.source.vertices;
      break;
    case 'division':
      result = [o.point, o.from, o.to];
      break;
    case 'parallelogram':
      result = o.cycle;
      break;
    case 'position':
      result =
        app.binding.kind === 'point.affine'
          ? [o.point, operand(apps, app, 1, 'position').output.point, operand(apps, app, 2, 'position').output.point]
          : [o.point];
      break;
    case 'plane':
      result = roles;
      break;
    case 'evaluation':
      result = [o.point];
      break;
    case 'edge':
      result = [...o.edge, ...meetingCorners(o).map((c) => c.point)];
      break;
    case 'boundary':
      result = o.cycle.map((c) => c.point);
      break;
    case 'area':
      result = boundary();
      break;
    case 'vector':
      if (app.binding.kind === 'vector.difference') result = [app.binding.from, app.binding.to];
      else if (app.binding.kind === 'area.fan-cross') {
        const b = operand(apps, app, 0, 'boundary').output;
        result = coordinateFanIndices(app.binding, b.cycle.length).map((i) => b.cycle[i].point);
      } else result = o.role === 'normal' ? roles : boundary();
      break;
  }
  return [...new Set(result)];
}

type Row = { base: number; slots: CoordinateScalarSlot[]; groups?: CoordinateScalarSlot[][] };
const row = (base = 1, slots: CoordinateScalarSlot[] = []): Row => ({ base, slots });
const vectorSlots = (owner: string, kind: 'position.value' | 'vector.value' | 'plane.normal') =>
  axes.map((axis): CoordinateScalarSlot => ({ owner, kind, axis }));
function fanOperands(
  apps: ReadonlyMap<string, CoordinateApplication>,
  app: CoordinateApplication,
  side: 1 | 2,
  axis: CoordinateAxis,
): CoordinateScalarSlot[] {
  requireThat(app.binding.kind === 'area.fan-cross', 'not a fan operation');
  const boundary = operand(apps, app, 0, 'boundary');
  const owner = boundary.id,
    indices = coordinateFanIndices(app.binding, boundary.output.cycle.length);
  return [indices[side], indices[0]].map((index) => ({ owner, kind: 'boundary.corner', index, axis }));
}

/** Structural sketches mirror the fixed operation phases, never inspect generated TeX. */
function wholeRows(
  proof: CheckedCoordinateProof,
  apps: ReadonlyMap<string, CoordinateApplication>,
  app: CoordinateApplication,
  c2 = false,
): Row[] {
  const own = slotsOf(app, proof),
    o = app.output;
  const vector = (at: number) => vectorSlots(operand(apps, app, at, 'vector').id, 'vector.value');
  switch (app.binding.kind) {
    case 'source.regular-dimension':
    case 'regular.vertex':
      return [row(1, own)];
    case 'regular.frame':
      return [row(), row()];
    case 'regular.base':
      return [row(), row(), row()];
    case 'source.division':
      return [row(2, own)];
    case 'point.affine':
      return [
        row(2, [
          { owner: operand(apps, app, 0, 'division').id, kind: 'division.share' },
          ...vectorSlots(operand(apps, app, 1, 'position').id, 'position.value'),
          ...vectorSlots(operand(apps, app, 2, 'position').id, 'position.value'),
        ]),
        row(1, own),
      ];
    case 'section.parallelogram':
      return [
        ...([0, 1, 2, 3] as const).map((side) =>
          row(
            2,
            axes
              .flatMap((axis): CoordinateScalarSlot[] =>
                [side, (side + 1) % 4].map((index) => ({
                  owner: operand(apps, app, 0, 'boundary').id,
                  kind: 'boundary.corner',
                  index,
                  axis,
                })),
              )
              .concat(own.filter((slot) => slot.kind === 'parallelogram.side' && slot.side === side)),
          ),
        ),
        row(1, own.slice(0, 3).concat(own.slice(6, 9))),
        row(1, own.slice(3, 6).concat(own.slice(9))),
      ];
    case 'area.parallelogram-cross':
      return [
        row(),
        row(
          1,
          slotsOf(operand(apps, app, 1, 'parallelogram'), proof)
            .slice(0, 6)
            .concat(own),
        ),
      ];
    case 'source.length':
    case 'length.from-source':
    case 'template.vertex':
      return [row(1, own)];
    case 'frame':
      return [row(), row()];
    case 'vector.difference':
      return [
        row(
          2,
          [0, 1].flatMap((at) => vectorSlots(operand(apps, app, at, 'position').id, 'position.value')),
        ),
        row(1, own),
      ];
    case 'plane.normal':
      return [row(), row(), row(1, vector(0)), row(1, vector(1)), row(1, own)];
    case 'area.edge-cross': {
      const b = operand(apps, app, 0, 'boundary');
      const endpoints = [app.binding.index, (app.binding.index + 1) % b.output.cycle.length];
      return [
        row(),
        row(1, [
          ...endpoints.flatMap((index) =>
            axes.map((axis): CoordinateScalarSlot => ({ owner: b.id, kind: 'boundary.corner', index, axis })),
          ),
          ...own,
        ]),
      ];
    }
    case 'area.fan-cross':
      if (c2)
        return [
          ...([1, 2] as const).map((side) =>
            row(
              2,
              axes.flatMap((axis) => fanOperands(apps, app, side, axis)),
            ),
          ),
          row(1, [...fanSlots(app), ...own]),
        ];
      return [
        row(),
        row(),
        ...([1, 2] as const).map((side): Row => {
          const groups = axes.map((axis) => fanOperands(apps, app, side, axis));
          return { base: 1, slots: groups.flat(), groups };
        }),
        row(1, own),
      ];
    case 'plane.equation-defined':
    case 'plane.equation': {
      requireThat(o.kind === 'plane', 'plane output mismatch');
      const normal = vectorSlots(app.id, 'plane.normal'),
        offset: CoordinateScalarSlot = { owner: app.id, kind: 'plane.offset' };
      const present = normal.filter((s) => readSlot(proof, apps, s).terms.length);
      return [
        ...(app.binding.kind === 'plane.equation-defined' ? [row()] : []),
        row(1, [...vectorSlots(operand(apps, app, 1, 'position').id, 'position.value'), offset]),
        row(Math.min(2, present.length), present.slice(0, 2)),
        ...(present.length > 2 ? [row(2, present.slice(2))] : []),
        row(present.length > 2 ? 1 : present.length, [...(present.length > 2 ? [] : normal), offset]),
      ];
    }
    case 'plane.value':
      return [row(1, own)];
    case 'edge.meet-authored':
    case 'edge.meet':
      if (c2 && app.binding.kind === 'edge.meet-authored') return [row(1, own)];
      return o.kind === 'edge' && o.meeting.kind === 'crossing' ? [row(2), row(1, own.slice(0, 1)), row(1, own.slice(1))] : [row()];
    case 'section.boundary':
      return [row()];
    case 'vector.sum':
      if (c2) return [row(2, [...vector(0), ...vector(1)]), row(1, own)];
      return [row(2), row(2, [...vector(0), ...vector(1)]), row(1, own)];
    case 'area.from-axis-trapezoid':
      return [row(), row(2), row(2), row(2, own.slice(1))];
    case 'area.from-parallelogram':
    case 'area.from-cross': {
      const v = vector(1);
      return [row(), row(2, v.slice(0, 2)), row(1, v.slice(2)), row(1, own.slice(0, 1)), row(1, own.slice(1))];
    }
  }
}
function substitutionRows(apps: ReadonlyMap<string, CoordinateApplication>, app: CoordinateApplication): Row[] {
  const component = (at: number, kind: 'position' | 'vector', axis: CoordinateAxis): CoordinateScalarSlot => ({
    owner: operand(apps, app, at, kind).id,
    kind: kind === 'position' ? 'position.value' : 'vector.value',
    axis,
  });
  switch (app.binding.kind) {
    case 'point.affine':
      return axes.map((axis) =>
        row(2, [
          component(1, 'position', axis),
          { owner: operand(apps, app, 0, 'division').id, kind: 'division.share' },
          { owner: app.id, kind: 'affine.delta', axis },
        ]),
      );
    case 'area.parallelogram-cross':
      return [
        row(
          1,
          axes.flatMap((axis): CoordinateScalarSlot[] =>
            ([0, 1] as const).map((side) => ({ owner: operand(apps, app, 1, 'parallelogram').id, kind: 'parallelogram.side', side, axis })),
          ),
        ),
      ];
    case 'vector.difference':
    case 'vector.sum': {
      const kind = app.binding.kind === 'vector.sum' ? 'vector' : 'position';
      return axes.map((axis) => row(2, [component(0, kind, axis), component(1, kind, axis)]));
    }
    case 'plane.normal':
      return [
        row(),
        row(
          1,
          axes.map((axis) => component(0, 'vector', axis)),
        ),
        row(
          1,
          axes.map((axis) => component(1, 'vector', axis)),
        ),
      ];
    case 'area.edge-cross': {
      const b = operand(apps, app, 0, 'boundary');
      return [
        row(),
        ...[app.binding.index, (app.binding.index + 1) % b.output.cycle.length].map((index) =>
          row(
            1,
            axes.map((axis): CoordinateScalarSlot => ({ owner: b.id, kind: 'boundary.corner', index, axis })),
          ),
        ),
      ];
    }
    case 'area.fan-cross':
      return [
        row(),
        ...([1, 2] as const).map((side) =>
          row(
            1,
            axes.map((axis) => ({ owner: app.id, kind: 'fan-side-component', side, axis })),
          ),
        ),
      ];
    case 'plane.equation-defined':
    case 'plane.equation': {
      const terms = axes.map((axis) => [component(0, 'vector', axis), component(1, 'position', axis)]);
      return [row(2, terms.slice(0, 2).flat()), row(1, terms[2])];
    }
    case 'plane.value': {
      const plane = operand(apps, app, 0, 'plane').id;
      const terms = axes.map((axis) => [
        { owner: plane, kind: 'plane.normal', axis } as CoordinateScalarSlot,
        component(1, 'position', axis),
      ]);
      return [row(2, terms.slice(0, 2).flat()), row(2, [...terms[2], { owner: plane, kind: 'plane.offset' }])];
    }
    case 'area.from-parallelogram':
    case 'area.from-cross':
      return [
        row(
          2,
          axes.slice(0, 2).map((axis) => component(1, 'vector', axis)),
        ),
        row(1, [component(1, 'vector', 'z')]),
      ];
    case 'edge.meet-authored':
    case 'edge.meet':
      return [
        row(
          2,
          [1, 2].map((at) => ({ owner: operand(apps, app, at, 'evaluation').id, kind: 'evaluation.value' })),
        ),
      ];
    default:
      return [row()];
  }
}

function compile(proof: CheckedCoordinateProof, options: CoordinatePresentationOptions): CheckedCoordinatePresentation {
  const apps = archive(proof, options);
  const c2 = options.layout === 'c2a';
  const scalars = new Map<string, CoordinateScalarRecord>();
  for (const app of apps.values())
    for (const slot of [...slotsOf(app, proof), ...fanSlots(app)]) {
      const value = readSlot(proof, apps, slot);
      const record = { slot, value, valueKey: stableKey(value), termCount: value.terms.length };
      // Retained root identity also survives the authorized binary cache boundary.
      scalars.set(
        coordinateScalarKey(slot),
        c2 && (slot.kind === 'area.squared' || slot.kind === 'root.exact')
          ? Object.freeze({ ...record, slot: immutable(slot) })
          : immutable(record),
      );
    }
  const nodes: CoordinatePresentationNode[] = [],
    metadata = new Map<string, CoordinateNodeMetadata>();
  const symbols = new Map<string, CoordinateScalarDefinition>();
  const aliases = new Map<string, CoordinateScalarReference & { kind: 'symbol' }>();
  const completion = new Map<string, string>(),
    introductions = new Map<string, string>();
  const nativeSymbols = new Map<string, { owner: string; node: string }>();
  const pointIds = new Set([...Object.keys(proof.source.points), ...proof.applications.flatMap((a) => a.introduces)]);
  const reservedSymbols = new Set(proof.applications.flatMap((a) => a.defines));
  let symbolSequence = 0,
    scalarNodes = 0,
    operationNodes = 0;
  const reference = (slot: CoordinateScalarSlot): CoordinateScalarReference =>
    aliases.get(coordinateScalarKey(slot)) ?? { kind: 'literal', slot };
  function profile(rows: Row[]): CoordinateFragmentProfile {
    const result: CoordinateRowProfile[] = rows.map((r) => {
      const refs = r.slots.map(reference);
      const terms = (s: CoordinateScalarSlot) => (aliases.has(coordinateScalarKey(s)) ? 1 : scalars.get(coordinateScalarKey(s))!.termCount);
      const nested = r.groups
        ? r.groups
            .map((g) => g.reduce((n, s) => n + terms(s), 0))
            .filter((n) => n > 1)
            .reduce((a, b) => a + b, 0)
        : r.slots
            .map(terms)
            .filter((n) => n > 1)
            .reduce((a, b) => a + b, 0);
      return { summands: Math.max(r.base, nested), scalars: refs };
    });
    return { rows: result, physicalRows: result.length, maxSummands: Math.max(0, ...result.map((r) => r.summands)) };
  }
  for (const app of apps.values()) {
    const own = slotsOf(app, proof),
      fan = fanSlots(app),
      geometry = ownerPoints(proof, apps, app);
    const originals = wholeRows(proof, apps, app, c2),
      compact = profile(originals);
    // Prefixes are also needed for two-term cells: several additions cannot hide in a single matrix row.
    const expanded = own.some((s) => scalars.get(coordinateScalarKey(s))!.termCount > 1);
    const split =
      expanded ||
      (c2 && fan.some((s) => scalars.get(coordinateScalarKey(s))!.termCount > 1)) ||
      compact.maxSummands > 2 ||
      compact.physicalRows > 9;
    let previous: string | undefined,
      part = 0;
    function emit(payload: CoordinatePresentationPayload, rows: Row[], complete = false): CoordinatePresentationNode {
      const id = !split ? app.id : `${app.id}:presentation:${part++}`;
      const introduces = previous ? [] : [...app.introduces];
      const dependencies = new Set(
        previous
          ? [previous]
          : app.premises.map((p) => {
              const id = completion.get(p.app);
              requireThat(id, 'consumer precedes producer completion');
              return id;
            }),
      );
      const definitions: string[] = [],
        uses = new Set<string>();
      if (c2 && payload.kind === 'operation') {
        const bases = coordinateC2PhaseRowBases(app.binding.kind, payload, {
          planeTerms:
            app.output.kind === 'plane'
              ? axes.filter((axis) => app.output.kind === 'plane' && app.output.normal[axis].terms.length > 0).length
              : undefined,
          crossing: app.output.kind === 'edge' && app.output.meeting.kind === 'crossing',
          reduced: app.output.kind === 'vector' && app.output.cross !== undefined,
        });
        requireThat(bases.length === rows.length && bases.every((base, at) => base === rows[at].base), 'phase row structure mismatch');
      }
      let shape = profile(rows);
      if (payload.kind === 'scalar-prefix' || payload.kind === 'scalar-alias') {
        const prior = payload.kind === 'scalar-prefix' ? payload.previous : payload.prefix;
        const refs: CoordinateScalarReference[] = [];
        if (prior) {
          const symbol = metadata.get(prior)?.symbolDefinitions[0];
          requireThat(symbol && symbols.has(symbol), 'missing prefix definition');
          refs.push({ kind: 'symbol', slot: payload.slot, symbol, node: prior });
        }
        if (payload.kind === 'scalar-prefix') {
          if (!prior) refs.push({ kind: 'term', slot: payload.slot, index: 0 });
          refs.push({ kind: 'term', slot: payload.slot, index: payload.prefixEnd - 1 });
        }
        shape = { rows: [{ summands: refs.length, scalars: refs }], physicalRows: 1, maxSummands: refs.length };
      }
      for (const r of shape.rows)
        for (const ref of r.scalars)
          if (ref.kind === 'symbol') {
            uses.add(ref.symbol);
            dependencies.add(ref.node);
          }
      if (payload.kind === 'scalar-prefix' || payload.kind === 'scalar-alias') {
        const prior = payload.kind === 'scalar-prefix' ? payload.previous : payload.prefix;
        if (prior) {
          const earlier = metadata.get(prior)?.symbolDefinitions[0];
          requireThat(earlier && symbols.has(earlier), 'missing prefix definition');
          uses.add(earlier);
          dependencies.add(prior);
        }
        let symbol: string;
        do {
          symbol = `coordinate-scalar:${++symbolSequence}`;
        } while (pointIds.has(symbol) || reservedSymbols.has(symbol));
        const end = payload.kind === 'scalar-prefix' ? payload.prefixEnd : scalars.get(coordinateScalarKey(payload.slot))!.termCount;
        symbols.set(
          symbol,
          immutable({
            id: symbol,
            node: id,
            owner: app.id,
            slot: payload.slot,
            kind: payload.kind === 'scalar-prefix' ? 'prefix' : 'alias',
            prefixEnd: end,
          }),
        );
        definitions.push(symbol);
        if (payload.kind === 'scalar-alias')
          aliases.set(coordinateScalarKey(payload.slot), { kind: 'symbol', slot: payload.slot, symbol, node: id });
        scalarNodes++;
      } else {
        operationNodes++;
        for (const symbol of app.uses) {
          const definition = nativeSymbols.get(symbol);
          requireThat(definition, 'missing algebraic producer');
          dependencies.add(definition.node);
          uses.add(symbol);
        }
      }
      for (const point of introduces) {
        requireThat(!introductions.has(point) && !proof.source.points[point], 'duplicate geometric introduction');
        introductions.set(point, id);
      }
      for (const point of geometry)
        if (!proof.source.points[point] && !introduces.includes(point)) {
          const defining = introductions.get(point);
          requireThat(defining, 'forward geometric use');
          dependencies.add(defining);
        }
      if (complete) {
        requireThat(!completion.has(app.id), 'duplicate owner completion');
        completion.set(app.id, id);
        for (const symbol of app.defines) {
          requireThat(!nativeSymbols.has(symbol), 'duplicate algebraic definition');
          nativeSymbols.set(symbol, { owner: app.id, node: id });
          definitions.push(symbol);
        }
      }
      requireThat(shape.physicalRows <= 9 && shape.maxSummands <= 2, 'unbounded operation phase');
      const node = immutable({ id, owner: app.id, introduces, payload });
      nodes.push(node);
      metadata.set(
        id,
        immutable({
          dependencies: [...dependencies],
          symbolDefinitions: definitions,
          symbolUses: [...uses],
          pointUses: geometry,
          cueOwner: app.id,
          profile: shape,
        }),
      );
      previous = id;
      return node;
    }
    function expand(slot: CoordinateScalarSlot) {
      const count = scalars.get(coordinateScalarKey(slot))!.termCount;
      if (count < 2) return;
      let prior: string | null = null;
      for (let prefixEnd = 2; prefixEnd <= count; prefixEnd++) {
        prior = emit({ kind: 'scalar-prefix', slot, prefixEnd, previous: prior }, [row(2)]).id;
      }
      emit({ kind: 'scalar-alias', slot, prefix: prior! }, [row()]);
    }
    if (!split) {
      emit({ kind: 'operation', phase: 'whole' }, originals, true);
      continue;
    }
    emit({ kind: 'operation', phase: 'formula' }, app.output.kind === 'frame' ? [row(), row()] : [row()]);
    for (const slot of fan) {
      const operands =
        slot.kind === 'fan-side-component'
          ? fanOperands(apps, app, slot.side, slot.axis)
          : slot.kind === 'affine.delta'
            ? [1, 2].map((at): CoordinateScalarSlot => ({
                owner: operand(apps, app, at, 'position').id,
                kind: 'position.value',
                axis: slot.axis,
              }))
            : [];
      requireThat(operands.length === 2, 'invalid operation intermediate');
      emit({ kind: 'operation', phase: 'component', slot }, [row(2, operands)]);
      expand(slot);
    }
    if (c2 && app.binding.kind === 'area.fan-cross') {
      for (const side of [1, 2] as const)
        emit({ kind: 'operation', phase: 'fan-side', side }, [
          row(
            2,
            axes
              .flatMap((axis) => fanOperands(apps, app, side, axis))
              .concat(fan.filter((s) => s.kind === 'fan-side-component' && s.side === side)),
          ),
        ]);
    } else if (app.binding.kind !== 'section.parallelogram')
      emit({ kind: 'operation', phase: 'substitution' }, substitutionRows(apps, app));
    for (const slot of own) {
      expand(slot);
      const componentOperands: CoordinateScalarSlot[] =
        slot.kind === 'parallelogram.side'
          ? axes
              .filter((axis) => axis === slot.axis)
              .flatMap((axis) =>
                [slot.side, (slot.side + 1) % 4].map((index): CoordinateScalarSlot => ({
                  owner: operand(apps, app, 0, 'boundary').id,
                  kind: 'boundary.corner',
                  index,
                  axis,
                })),
              )
          : slot.kind === 'vector.value' && app.output.kind === 'vector' && app.output.cross
            ? [{ owner: app.id, kind: 'normal.cross', axis: slot.axis }]
            : [];
      emit({ kind: 'operation', phase: 'component', slot }, [
        row(slot.kind === 'parallelogram.side' ? 2 : 1, [...componentOperands, slot]),
      ]);
    }
    if (app.binding.kind === 'section.parallelogram')
      for (const pair of [0, 1] as const)
        emit({ kind: 'operation', phase: 'equality', pair }, [
          row(
            1,
            own.filter((s) => s.kind === 'parallelogram.side' && (s.side === pair || s.side === pair + 2)),
          ),
        ]);
    const finishRows =
      app.output.kind === 'plane'
        ? [row(2), row(2), row()]
        : app.output.kind === 'vector' && app.output.cross
          ? [
              row(
                1,
                own.filter((slot) => slot.kind === 'normal.cross'),
              ),
              row(
                1,
                own.filter((slot) => slot.kind !== 'normal.cross'),
              ),
            ]
          : [row(1, own)];
    emit({ kind: 'operation', phase: 'completion' }, finishRows, true);
  }
  const scalarTerms = [...scalars.values()].filter((s) => aliases.has(coordinateScalarKey(s.slot))).reduce((n, s) => n + s.termCount, 0);
  requireThat(scalarNodes <= scalarTerms, 'scalar allocation exceeds canonical terms');
  return {
    kind: 'checked-coordinate-presentation',
    ...(c2 ? { layout: 'c2a' as const } : {}),
    nodes: Object.freeze(nodes),
    metadata,
    scalars,
    symbols,
    aliases,
    completion,
    introductions,
    nativeSymbols,
    counts: Object.freeze({ scalarTerms, scalarNodes, operationNodes, nodes: nodes.length }),
  };
}

/** The checked proof supplies all mathematical authority; this layer only expands its presentation. */
export function prepareCoordinatePresentation(
  proof: CheckedCoordinateProof,
  options: CoordinatePresentationOptions = { layout: 'c1' },
): CheckedCoordinatePresentation {
  return compile(proof, options);
}

/** Reconstruct the fixed phases and exact term coverage; caller metadata is never trusted. */
export function checkCoordinatePresentation(
  proof: CheckedCoordinateProof,
  presentation: CoordinatePresentation,
  options: CoordinatePresentationOptions = { layout: 'c1' },
): CheckedCoordinatePresentation {
  const checked = compile(proof, options);
  requireThat(Array.isArray(presentation.nodes) && presentation.nodes.length === checked.nodes.length, 'missing or repeated fragment');
  for (let i = 0; i < checked.nodes.length; i++) {
    requireThat(sameClosed(checked.nodes[i], presentation.nodes[i]), 'invalid owner, phase, prefix coverage or introduction');
  }
  return checked;
}
