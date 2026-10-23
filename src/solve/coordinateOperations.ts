/** Per-solution exact arithmetic provenance; equal coordinates never identify different source objects. */
import { type Rad, radDiv, radEq, radFromInt, radIsZero, radMulRat, radNeg } from '../math/rad';
import { type V3, vCross, vEq, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import { polygonAreaVector } from '../geometry/section';
import { rat } from '../math/rational';
import { displayName, escapeName } from '../math/format';
import type { Pt, SolveInput } from './types';
import { immutable, stableKey } from './claim/identity';
import { polygonStructure, type PolygonStructure } from './polygonStructure';
import { coordinateVolumePartition, type CoordinateVolumePartition } from './coordinateVolumePartition';

type Direction = readonly [Pt, Pt];
type CoordinateSource = Pick<SolveInput, 'allPoints'> & Partial<Pick<SolveInput, 'scene' | 'slots' | 'planes' | 'scale'>>;
export interface CoordinateCrossOperation {
  readonly id: string;
  readonly operands: readonly [Direction, Direction];
  readonly raw: V3;
  readonly symbol: string;
  readonly establishedAt: string;
  readonly canonicalOrientation: 1 | -1;
}
export interface CoordinateCrossUse {
  readonly operation: string;
  readonly step: string;
  readonly orientation: 1 | -1;
  readonly establishes: boolean;
  readonly operands: readonly [readonly [string, string], readonly [string, string]];
  readonly normal?: { readonly factor: Rad; readonly value: V3 };
}
export interface CoordinateAreaStructure {
  readonly step: string;
  readonly contour: readonly string[];
  readonly kind: PolygonStructure['kind'];
  readonly cross: string;
  readonly orientation: 1 | -1;
  readonly sum: V3;
}
interface CoordinateAreaMeasure {
  readonly id: string;
  readonly contour: readonly string[];
  readonly raw: V3;
  readonly squared: Rad;
  readonly symbol: string;
  readonly establishedAt: string;
}
interface CoordinateAreaUse {
  readonly area: string;
  readonly contour: readonly string[];
  readonly raw: V3;
  readonly step: string;
  readonly establishes: boolean;
}
/** Cyclic and reversed outlines name one polygon; unordered point sets do not. */
function areaKey(ids: readonly string[]): string {
  return [ids, [...ids].reverse()]
    .flatMap((cycle) => cycle.map((_, at) => stableKey([...cycle.slice(at), ...cycle.slice(0, at)])))
    .sort()[0];
}
/**
 * The part of a scale that decides what the coordinate method writes: whether the lengths are symbolic.
 * It is what `solveMemo.ts` keys on, so a solution shared between scales binds to no more than this.
 */
function frameScale(scale: SolveInput['scale']): SolveInput['scale'] {
  return scale?.kind === 'symbol' ? scale : null;
}
export interface CoordinateOperationEvidence {
  readonly frame: { readonly kind: 'legacy-scene-coordinates'; readonly scale: SolveInput['scale'] };
  readonly points: readonly Pt[];
  readonly operations: readonly CoordinateCrossOperation[];
  readonly uses: readonly CoordinateCrossUse[];
  readonly areaStructures?: readonly CoordinateAreaStructure[];
  readonly areaMeasures?: readonly CoordinateAreaMeasure[];
  readonly areaUses?: readonly CoordinateAreaUse[];
  readonly volumePartitions?: readonly { readonly step: string; readonly partition: CoordinateVolumePartition }[];
}
export interface CoordinateCrossResult {
  readonly operation: CoordinateCrossOperation;
  readonly use: CoordinateCrossUse;
  readonly raw: V3;
  normal(value: V3): void;
}

/** Endpoint identity and direction determine an operation, never its coincidental numeric result. */
function directedKey(operands: readonly [Direction, Direction]): { key: string; orientation: 1 | -1 } {
  const direction = (pair: Direction): [string, 1 | -1] =>
    pair[0].id <= pair[1].id
      ? [JSON.stringify(pair.map((point) => point.id)), 1]
      : [JSON.stringify([...pair].reverse().map((point) => point.id)), -1];
  const [a, sa] = direction(operands[0]),
    [b, sb] = direction(operands[1]);
  return { key: JSON.stringify(a <= b ? [a, b] : [b, a]), orientation: (sa * sb * (a <= b ? 1 : -1)) as 1 | -1 };
}

/** One context belongs to one admitted source and coordinate frame, including its normalized scale. */
export class CoordinateOperations {
  private readonly points = new Map<string, Pt>();
  private readonly operations = new Map<string, CoordinateCrossOperation>();
  private readonly uses: CoordinateCrossUse[] = [];
  private readonly areaMeasures = new Map<string, CoordinateAreaMeasure>();
  private readonly areaUses: CoordinateAreaUse[] = [];
  private readonly areaStructures: CoordinateAreaStructure[] = [];
  private readonly volumePartitions: { step: string; partition: CoordinateVolumePartition }[] = [];
  private readonly source: unknown;
  private readonly frame: CoordinateOperationEvidence['frame'];
  constructor(input: CoordinateSource) {
    this.source = input.scene ?? input.allPoints ?? input.slots;
    this.frame = structuredClone({ kind: 'legacy-scene-coordinates', scale: frameScale(input.scale) });
    for (const point of [...(input.allPoints ?? []), ...Object.values(input.slots ?? {}).flat()]) this.admit(point);
    for (const plane of Object.values(input.planes ?? {}))
      if (typeof plane !== 'string')
        for (const point of [...plane.through, ...plane.lines.flat(), ...(plane.parallelTo ?? [])]) this.admit(point);
  }
  assertSource(input: CoordinateSource): void {
    if (
      (input.scene ?? input.allPoints ?? input.slots) !== this.source ||
      JSON.stringify(frameScale(input.scale)) !== JSON.stringify(this.frame.scale)
    )
      throw new Error('Coordinate source or frame does not match this solution');
    for (const point of input.allPoints ?? []) {
      const admitted = this.points.get(point.id);
      if (!admitted || !vEq(admitted.position, point.position)) throw new Error('Coordinate operation source changed');
    }
  }
  /** Derived corners are admitted by the caller only after its exact section/construction check. */
  admit(point: Pt): Pt {
    const seen = this.points.get(point.id);
    if (seen && !vEq(seen.position, point.position)) throw new Error('Coordinate operation source changed');
    if (seen) return structuredClone(seen);
    const copy = structuredClone(point);
    this.points.set(copy.id, copy);
    return structuredClone(copy);
  }
  point(position: V3, name: string): Pt {
    const known =
      [...this.points.values()].find(
        (point) =>
          vEq(point.position, position) && (point.name === name || displayName(point.name) === name || escapeName(point.name) === name),
      ) ?? this.admit({ id: `coordinate-corner:${name}`, name, position });
    return structuredClone(known);
  }
  cross(first: Direction, second: Direction, step: string): CoordinateCrossResult {
    const operands = [first, second].map(
      (pair) =>
        pair.map((point) => {
          const admitted = this.points.get(point.id);
          if (!admitted || !vEq(admitted.position, point.position)) throw new Error('Unadmitted coordinate operand');
          return admitted;
        }) as unknown as Direction,
    ) as [Direction, Direction];
    const { key, orientation: canonicalOrientation } = directedKey(operands);
    const found = this.operations.get(key);
    const orientation = (found ? canonicalOrientation * found.canonicalOrientation : 1) as 1 | -1;
    const operation = found ?? {
      id: key,
      canonicalOrientation,
      operands,
      raw: vCross(vSub(operands[0][1].position, operands[0][0].position), vSub(operands[1][1].position, operands[1][0].position)),
      symbol: `\\vec{w}_{${
        operands[0][0].id === operands[1][0].id
          ? [operands[0][0], operands[0][1], operands[1][1]].map((p) => escapeName(p.name)).join('')
          : operands.map((pair) => pair.map((p) => escapeName(p.name)).join('')).join(',')
      }}`,
      establishedAt: step,
    };
    if (!found) this.operations.set(key, operation);
    const use: CoordinateCrossUse = {
      operation: operation.id,
      step,
      orientation,
      establishes: !found,
      operands: operands.map((pair) => pair.map((point) => point.id)) as [[string, string], [string, string]],
    };
    this.uses.push(use);
    const raw = orientation === 1 ? operation.raw : vScale(operation.raw, radFromInt(-1));
    return {
      operation: structuredClone(operation),
      use: structuredClone(use),
      raw: structuredClone(raw),
      normal: (value) => {
        const axis = (['x', 'y', 'z'] as const).find((axis) => !radIsZero(raw[axis]));
        if (!axis) throw new Error('A zero cross product has no normal');
        const factor = radDiv(value[axis], raw[axis]);
        if (!factor || radIsZero(factor) || !vEq(value, vScale(raw, factor))) throw new Error('Invalid proportional normal');
        Object.assign(use, { normal: structuredClone({ factor, value }) });
      },
    };
  }
  private areaContour(corners: readonly Pt[]): string[] {
    if (corners.length < 3 || new Set(corners.map((p) => p.id)).size !== corners.length) throw Error('Invalid area contour');
    for (const point of corners) {
      const admitted = this.points.get(point.id);
      if (!admitted || !vEq(admitted.position, point.position)) throw Error('Unadmitted area operand');
    }
    return corners.map((point) => point.id);
  }
  knownArea(corners: readonly Pt[]): CoordinateAreaMeasure | undefined {
    const found = this.areaMeasures.get(areaKey(this.areaContour(corners)));
    return found ? structuredClone(found) : undefined;
  }
  /** A raw doubled area vector establishes the scalar once, including its factor 1/2. */
  measureArea(corners: readonly Pt[], raw: V3, step: string, symbol: string): CoordinateAreaMeasure {
    const contour = this.areaContour(corners),
      key = areaKey(contour);
    const expected = polygonAreaVector(corners.map((point) => point.position));
    if (vIsZero(expected) || !(vEq(raw, expected) || vEq(raw, vScale(expected, radFromInt(-1))))) throw Error('Invalid raw area vector');
    const found = this.areaMeasures.get(key);
    const measured = found ?? { id: key, contour, raw, squared: radMulRat(vLenSq(raw), rat(1n, 4n)), symbol, establishedAt: step };
    if (!found) this.areaMeasures.set(key, structuredClone(measured));
    this.areaUses.push(structuredClone({ area: key, contour, raw, step, establishes: !found }));
    return structuredClone(measured);
  }
  /** A structural shortcut retains every contour point and its independently checked vector identity. */
  areaStructure(
    corners: readonly Pt[],
    step: string,
  ): { structure: PolygonStructure; product: CoordinateCrossResult; introducesCenter: boolean } | null {
    const structure = polygonStructure(corners.map((point) => point.position));
    if (!structure) return null;
    for (const point of corners) this.admit(point);
    let centerIndex = 1;
    while ([...this.points.values()].some((point) => displayName(point.name) === displayName(`O_${centerIndex}`))) centerIndex++;
    const centerId = `coordinate-area-center:${JSON.stringify(corners.map((p) => p.id).sort())}`;
    const introducesCenter = structure.kind === 'equal-central-triangles' && !this.points.has(centerId);
    const center =
      structure.kind === 'parallelogram'
        ? corners[0]
        : this.admit({
            id: centerId,
            name: `O_${centerIndex}`,
            position: structure.center,
          });
    const first = structure.kind === 'parallelogram' ? corners[1] : corners[0];
    const second = structure.kind === 'parallelogram' ? corners[3] : corners[1];
    const previous =
      structure.kind === 'parallelogram' &&
      [...this.operations.values()].find(
        (op) =>
          op.operands[0][0].id === op.operands[1][0].id &&
          new Set(op.operands.flat().map((p) => p.id)).size === 3 &&
          op.operands.flat().every((p) => corners.some((corner) => corner.id === p.id)) &&
          (vEq(op.raw, structure.cross) || vEq(vScale(op.raw, radFromInt(-1)), structure.cross)),
      );
    const product = previous
      ? this.cross(
          previous.operands[vEq(previous.raw, structure.cross) ? 0 : 1],
          previous.operands[vEq(previous.raw, structure.cross) ? 1 : 0],
          step,
        )
      : this.cross([center, first], [center, second], step);
    if (!vEq(product.raw, structure.cross)) throw new Error('Structural area cross mismatch');
    this.areaStructures.push({
      step,
      contour: corners.map((p) => p.id),
      kind: structure.kind,
      cross: product.operation.id,
      orientation: product.use.orientation,
      sum: structure.sum,
    });
    return { structure, product, introducesCenter };
  }
  volumePartition(partition: CoordinateVolumePartition, step: string): CoordinateVolumePartition {
    for (const p of [...partition.whole, ...partition.cut]) this.admit(p);
    const checked = coordinateVolumePartition(partition.small, partition.remainder);
    if (!checked) throw new Error('Invalid coordinate volume partition');
    this.volumePartitions.push({ step, partition: checked });
    return checked;
  }
  reusesAt(step: string): boolean {
    return this.uses.some((use) => use.step === step && !use.establishes);
  }
  evidence(): CoordinateOperationEvidence {
    return immutable({
      frame: this.frame,
      points: [...this.points.values()],
      operations: [...this.operations.values()],
      uses: this.uses,
      ...(this.areaStructures.length ? { areaStructures: this.areaStructures } : {}),
      ...(this.areaMeasures.size ? { areaMeasures: [...this.areaMeasures.values()], areaUses: this.areaUses } : {}),
      ...(this.volumePartitions.length ? { volumePartitions: this.volumePartitions } : {}),
    });
  }
}

/** Recompute every raw operation independently and require its publication before each reference. */
export function replayCoordinateOperations(
  evidence: CoordinateOperationEvidence,
  stepIds: readonly string[],
  source?: CoordinateSource,
): boolean {
  if (
    evidence.frame.kind !== 'legacy-scene-coordinates' ||
    (source && JSON.stringify(frameScale(source.scale)) !== JSON.stringify(evidence.frame.scale))
  )
    return false;
  const points = new Map(evidence.points.map((point) => [point.id, point]));
  const operations = new Map(evidence.operations.map((operation) => [operation.id, operation]));
  if (points.size !== evidence.points.length || operations.size !== evidence.operations.length) return false;
  if (source?.allPoints?.some((point) => !points.has(point.id) || !vEq(points.get(point.id)!.position, point.position))) return false;
  for (const operation of evidence.operations) {
    const canonical = directedKey(operation.operands);
    if (canonical.key !== operation.id || canonical.orientation !== operation.canonicalOrientation) return false;
    if (!operation.operands.flat().every((point) => points.has(point.id) && vEq(points.get(point.id)!.position, point.position)))
      return false;
    const [a, b] = operation.operands;
    if (!vEq(operation.raw, vCross(vSub(a[1].position, a[0].position), vSub(b[1].position, b[0].position)))) return false;
    const uses = evidence.uses.filter((use) => use.operation === operation.id);
    if (uses.filter((use) => use.establishes).length !== 1 || uses[0]?.step !== operation.establishedAt || !uses[0].establishes)
      return false;
    for (const use of uses) {
      const directed = use.operands.map((pair) => pair.map((id) => points.get(id)));
      if (directed.flat().some((point) => !point)) return false;
      const [a, b] = directed as [[Pt, Pt], [Pt, Pt]];
      const requested = directedKey([a, b]);
      if (requested.key !== operation.id || requested.orientation * operation.canonicalOrientation !== use.orientation) return false;
      const raw = vCross(vSub(a[1].position, a[0].position), vSub(b[1].position, b[0].position));
      if (!vEq(raw, use.orientation === 1 ? operation.raw : vScale(operation.raw, radFromInt(-1)))) return false;
    }
    for (const use of uses)
      if (
        use.normal &&
        (radIsZero(use.normal.factor) ||
          vIsZero(use.normal.value) ||
          !vEq(use.normal.value, vScale(operation.raw, use.orientation === 1 ? use.normal.factor : radNeg(use.normal.factor))))
      )
        return false;
    const established = stepIds.indexOf(operation.establishedAt);
    if (established < 0 || uses.some((use) => stepIds.indexOf(use.step) < established || ![1, -1].includes(use.orientation))) return false;
  }
  for (const witness of evidence.areaStructures ?? []) {
    if (!stepIds.includes(witness.step) || new Set(witness.contour).size !== witness.contour.length) return false;
    const contour = witness.contour.map((id) => points.get(id));
    if (contour.some((point) => !point)) return false;
    const structure = polygonStructure(contour.map((point) => point!.position));
    if (!structure || structure.kind !== witness.kind || !vEq(structure.sum, witness.sum)) return false;
    const operation = operations.get(witness.cross);
    const use = evidence.uses.find(
      (use) => use.operation === witness.cross && use.step === witness.step && use.orientation === witness.orientation,
    );
    if (!operation || !use || !vEq(structure.cross, vScale(operation.raw, radFromInt(witness.orientation)))) return false;
    const [first, second] = use.operands.map((pair) => pair.map((id) => points.get(id)!.position));
    if (structure.kind === 'parallelogram') {
      if (
        use.operands[0][0] !== use.operands[1][0] ||
        new Set(use.operands.flat()).size !== 3 ||
        !use.operands.flat().every((id) => witness.contour.includes(id))
      )
        return false;
      continue;
    }
    const center = structure.center;
    if (!vEq(first[0], center) || !vEq(second[0], center) || !vEq(first[1], contour[0]!.position) || !vEq(second[1], contour[1]!.position))
      return false;
  }
  const areas = new Map((evidence.areaMeasures ?? []).map((area) => [area.id, area]));
  if (areas.size !== (evidence.areaMeasures?.length ?? 0)) return false;
  for (const area of areas.values()) {
    const contour = area.contour.map((id) => points.get(id));
    if (
      contour.length < 3 ||
      contour.some((point) => !point) ||
      new Set(area.contour).size !== contour.length ||
      areaKey(area.contour) !== area.id
    )
      return false;
    const expected = polygonAreaVector(contour.map((point) => point!.position));
    if (
      vIsZero(expected) ||
      !(vEq(area.raw, expected) || vEq(area.raw, vScale(expected, radFromInt(-1)))) ||
      !radEq(area.squared, radMulRat(vLenSq(expected), rat(1n, 4n)))
    )
      return false;
    const uses = (evidence.areaUses ?? []).filter((use) => use.area === area.id);
    if (
      uses.filter((use) => use.establishes).length !== 1 ||
      !uses[0]?.establishes ||
      uses[0].step !== area.establishedAt ||
      !uses[0].contour.every((id, at) => id === area.contour[at]) ||
      !vEq(uses[0].raw, area.raw)
    )
      return false;
    const established = stepIds.indexOf(area.establishedAt);
    if (established < 0) return false;
    for (const use of uses) {
      const contour = use.contour.map((id) => points.get(id));
      if (
        contour.length < 3 ||
        contour.some((point) => !point) ||
        areaKey(use.contour) !== area.id ||
        stepIds.indexOf(use.step) < established
      )
        return false;
      const expected = polygonAreaVector(contour.map((point) => point!.position));
      if (!(vEq(use.raw, expected) || vEq(use.raw, vScale(expected, radFromInt(-1))))) return false;
    }
  }
  if ((evidence.areaUses ?? []).some((use) => !areas.has(use.area))) return false;
  for (const witness of evidence.volumePartitions ?? []) {
    if (!stepIds.includes(witness.step)) return false;
    if (
      ![...witness.partition.whole, ...witness.partition.cut].every((p) => points.has(p.id) && vEq(points.get(p.id)!.position, p.position))
    )
      return false;
    const checked = coordinateVolumePartition(witness.partition.small, witness.partition.remainder);
    if (!checked || stableKey(checked) !== stableKey(witness.partition)) return false;
  }
  return evidence.uses.every((use) => operations.has(use.operation));
}
