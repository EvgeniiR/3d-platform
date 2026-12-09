import { validRuleRevision } from '../claim/ruleRevision';
import { expandTraceSectionIntent, TRACE_SECTION_SELECTOR_NODES, traceSectionIdentifiers } from './traceSectionEncoding';
/** Closed data-only codec. This module deliberately has no runtime solver/model imports. */
import {
  ARGUMENT_KINDS,
  ARGUMENT_LIMITS,
  ARGUMENT_PROFILE,
  LEGACY_ARGUMENT_PROFILE,
  TRACE_SECTION_ARGUMENT_PROFILE,
  type ArgumentParseResult,
  type StoredArgumentIntent,
} from './types';

type Schema =
  'id' | 'index' | 'origin' | 'integer' | 'positive' | 'axis' | string[] | { readonly [key: string]: Schema } | [Schema, number, number];
const id: Schema = 'id',
  line: Schema = [id, 2, 2],
  triple: Schema = [id, 3, 3],
  cycle: Schema = [id, 3, 40];
const literal: Schema = { terms: [{ r: 'positive', n: 'integer', d: 'positive' }, 0, 16] };
const division: Schema = { point: id, a: id, b: id };
const trihedralCut = { apex: id, reference: triple, opposite: triple, cycle: [id, 6, 6] as Schema };
const carrier = (v: unknown): boolean =>
  record(v) && (v.kind === 'line' ? shape(v, { kind: ['line'], line }) : shape(v, { kind: ['plane'], plane: id }));
const bindings: Readonly<Record<string, Readonly<Record<string, Schema>>>> = {
  'source.admit': { source: id },
  'construction.foot-line': { point: id, line, foot: id },
  'construction.foot-plane': { point: id, plane: id, foot: id },
  'projection.foot-line': { point: id, line, foot: id },
  'projection.foot-plane': { point: id, plane: id, foot: id },
  'metric.pythagoras-leg': { at: id, a: id, b: id },
  'metric.pythagoras-converse': { at: id, a: id, b: id },
  'metric.division-length': { point: id, a: id, b: id },
  'metric.division-pair': { first: id, second: id, a: id, b: id },
  'metric.parallel-heights': { first: id, second: id, firstFoot: id, secondFoot: id, firstTop: id, secondTop: id, helper: id, plane: id },
  'metric.affine-length': { point: id, a: id, b: id, vertex: id },
  'metric.equal-segment': { first: line, second: line },
  'metric.foot-line-lengths': { point: id, a: id, b: id, foot: id },
  'metric.right-triangle-altitude': { at: id, a: id, b: id, foot: id },
  'metric.altitude-area': { at: id, a: id, b: id, foot: id },
  'metric.isosceles-altitude': { vertex: id, a: id, b: id, midpoint: id },
  'square.centre': { square: [id, 4, 4], centre: id },
  'square.diagonals': { square: [id, 4, 4], centre: id },
  'square.diagonal-directions': { square: [id, 4, 4] },
  'square.midpoint-radius': { square: [id, 4, 4], centre: id, midpoint: id },
  'perpendicular.bisector-plane': { ends: line, midpoint: id, plane: id, witnesses: triple },
  'perpendicular.two-directions': { line, first: line, second: line, plane: id, intersection: id },
  'perpendicular.three': { point: id, projection: id, foot: id, plane: id, line },
  'parallel.on-line': { first: line, second: line },
  'parallel.perpendicular-transfer': { first: line, second: line, normal: line },
  'section.homothetic-lateral-edges': { centre: id, image: triple, reference: triple },
  'section.diagonal-midpoints': { cycle: [id, 4, 4], point: id },
  'section.direction-contained': { line, plane: id },
  'section.parallel-membership': { point: id, through: id, direction: line, plane: id },
  'section.collinear-directions': { first: line, second: line, carrier: line },
  'regular.diameter-incidence': { cycle, centre: id, diameter: line },
  'regular.hexagon-diameter': { cycle: [id, 6, 6], diameter: line, side: line },
  'regular.radius': { cycle, centre: id, vertex: id, 'sideMidpoint?': id },
  'regular.chord': { cycle, centre: id, first: id, second: id },
  'regular.central-angle': { cycle, centre: id, first: id, second: id },
  'regular.inscribed-right-angle': { cycle, vertex: id, diameter: line },
  'pyramid.apothem-height': { apex: id, centre: id, base: id },
  'pyramid.face-apothem': { apex: id, midpoint: id, side: line, 'centre?': id },
  'pyramid.stated-apothem': { apex: id, midpoint: id, side: line },
  'angle.cosine': { at: id, a: id, b: id },
  'angle.equilateral-median': { at: id, side: id, other: id, midpoint: id },
  'angle.equilateral': { at: id, a: id, b: id },
  'angle.right-ratio': { at: id, a: id, b: id, right: id },
  'angle.right-tangent': { at: id, a: id, b: id, right: id },
  'angle.dihedral-half-plane': { edge: line, first: id, second: id, firstSame: id, secondSame: id },
  'angle.linear-dihedral': { edge: line, first: id, second: id, firstFoot: id, secondFoot: id, translated: id },
  'angle.planes': { first: id, second: id, edge: line, firstSide: id, secondSide: id },

  'definition.octahedron': { source: ['figure'] },
  'definition.general-base': { source: ['figure'] },
  'definition.general-extrusion': { source: ['figure'] },
  'definition.general-height': { apex: id, foot: id, base: id },
  'recognition.regular-tetrahedron': { vertices: [id, 4, 4] },
  'inverse.box-edge': { axis: 'axis' },
  'length.cosine': { at: id, first: id, second: id },
  'angle.parallelogram-supplement': { cycle: [id, 4, 4] },
  'section.division-scale': { division },
  'section.division-solve': { equations: [division, 1, 2], target: division },
  'section.scale-length': { first: line, second: line },
  'parallel.midpoint-transfer': { a: id, b: id, p: id, q: id, h: id, m: id },
  'section.parallel-division-transfer': { a: id, b: id, p: id, q: id, h: id, m: id },
  'parallel.transitive': { first: line, via: line, second: line },
  'perpendicular.parallel-normal': { line, normal: line, plane: id },
  'incidence.normal-projection': { point: id, foot: id, line, plane: id },
  'definition.box': { source: ['figure'] },
  'definition.prism': { source: ['figure'] },
  'definition.regular-base': { source: ['figure'], cycle },
  'incidence.definition': { point: id },
  'incidence.affine': { point: id },
  'construction.midpoint': { point: id, a: id, b: id },
  'construction.division': { point: id, a: id, b: id, t: literal },
  'metric.pythagoras': { at: id, a: id, b: id },
  'area.base-altitude': { triangle: triple, vertex: id, foot: id },
  'area.equilateral': { triangle: triple },
  'volume.base-height': { tetra: [id, 4, 4], apex: id, base: triple, basePlane: id, foot: id },
  'distance.from-volume': { point: id, plane: id, base: triple },
  'section.area-rectangle': { cycle: [id, 4, 4] },
  'incidence.line-in-plane': { line, plane: id },
  'incidence.point-on-contained-line': { point: id, line, plane: id },
  'perpendicular.plane-direction': { normal: line, line, plane: id },
  'regular.hexagon-short-chords': { cycle, start: id },
  'regular.side-altitude': { cycle, vertex: id, side: line, foot: id },
  'area.right-triangle': { triangle: triple, rightVertex: id },
  'area.heron': { triangle: triple },
  'area.common-angle': { at: id, a: id, b: id, first: id, second: id },
  'section.area-triangle-cuts': { triangle: triple, outline: cycle, cuts: [{ corner: 'axis', incoming: id, outgoing: id }, 1, 3] },
  'section.parallel-edge-cuts': { ...trihedralCut, plane: id },
  'section.area-three-similar-cuts': trihedralCut,
  'area.square-face-diagonals': { apex: id, reference: triple, opposite: triple },
  'regular.centre': { cycle, centre: id, 'medianMidpoint?': id },
  'pyramid.height-direction': { apex: id, centre: id, base: id },
  'pyramid.stated-height': { apex: id, centre: id, base: id },
  'solid.pyramid-volume': { vertices: [id, 4, 40], base: cycle, basePlane: id, apex: id, foot: id },
  'solid.pyramid-stated-height-volume': { base: cycle, apex: id },
};
const roles: Readonly<Record<string, Readonly<Record<string, Schema>>>> = {
  'length-sq': { segment: line },
  'directed-scale': { first: line, second: line },
  'equal-length': { first: line, second: line },
  'regular-tetrahedron': { vertices: [id, 4, 4] },
  shape: {
    cycle,
    property: [
      'parallelogram',
      'rectangle',
      'rhombus',
      'equilateral-triangle',
      'isosceles-triangle',
      'trapezoid',
      'right-trapezoid',
      'isosceles-trapezoid',
    ],
  },
  centre: { point: id, square: [id, 4, 4] },
  'foot-line': { point: id, line, foot: id },
  'foot-plane': { point: id, plane: id, foot: id },
  'direction-in-plane': { line, plane: id },
  'triangle-area-sq': { triangle: triple },
  'tetra-volume-sq': { tetra: [id, 4, 4] },
  'solid-volume-sq': { vertices: [id, 4, 40] },
  'distance-sq': { point: id, plane: id },
  'polygon-area-sq': { cycle },
  'regular-polygon': { cycle },
  'polygon-centre': { point: id, cycle },
  square: { cycle: [id, 4, 4] },
  division: { point: id, a: id, b: id },
  'in-plane': { point: id, plane: id },
  'on-line': { point: id, line },
  'line-in-plane': { line, plane: id },
  'orthogonal-directions': { first: line, second: line },
  'parallel-directions': { first: line, second: line },
  'equal-directed-segments': { first: line, second: line },
  'line-perp-plane': { line, plane: id },
};
const definitions: Readonly<Record<string, Readonly<Record<string, Schema>>>> = {
  midpoint: { a: id, b: id },
  division: { a: id, b: id, t: literal },
  'foot-line': { point: id, line },
  'foot-plane': { point: id, plane: triple },
};
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function shape(v: unknown, s: Readonly<Record<string, Schema>>): boolean {
  if (!record(v)) return false;
  const keys = Object.keys(s).map((k) => k.replace(/\?$/, ''));
  return (
    Object.keys(v).every((k) => keys.includes(k)) &&
    Object.entries(s).every(([k, f]) => (k.endsWith('?') && v[k.slice(0, -1)] === undefined) || match(v[k.replace(/\?$/, '')], f))
  );
}
function match(v: unknown, s: Schema): boolean {
  if (typeof s === 'string') {
    if (s === 'axis') return Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 2;
    if (s === 'index') return Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) < ARGUMENT_LIMITS.ports;
    if (s === 'id') return typeof v === 'string' && v.length > 0 && v.length <= ARGUMENT_LIMITS.string;
    if (s === 'origin') return typeof v === 'string' && /^(template|point-definition|carrier):/.test(v);
    return typeof v === 'string' && (s === 'positive' ? /^[1-9][0-9]{0,63}$/ : /^(0|-?[1-9][0-9]{0,63})$/).test(v);
  }
  if (!Array.isArray(s)) {
    if (s === literal) return shape(v, s as Readonly<Record<string, Schema>>) && canonicalLiteral(v);
    return shape(v, s as Readonly<Record<string, Schema>>);
  }
  if (typeof s[1] !== 'number') return (s as string[]).includes(v as string);
  const [item, minimum, maximum] = s as [Schema, number, number];
  return Array.isArray(v) && v.length >= minimum && v.length <= maximum && v.every((x) => match(x, item));
}
function canonicalLiteral(v: unknown): boolean {
  if (!record(v) || !Array.isArray(v.terms)) return false;
  const gcd = (a: bigint, b: bigint): bigint => {
    while (b) {
      const n = a % b;
      a = b;
      b = n;
    }
    return a < 0n ? -a : a;
  };
  let previous = 0n;
  for (const term of v.terms as { r: string; n: string; d: string }[]) {
    const r = BigInt(term.r),
      n = BigInt(term.n),
      d = BigInt(term.d);
    if (r <= previous || r > 1_000_000n || n === 0n || gcd(n, d) !== 1n) return false;
    for (let p = 2n; p * p <= r; p++) if (r % (p * p) === 0n) return false;
    previous = r;
  }
  return true;
}
function tagged(v: unknown, table: Readonly<Record<string, Readonly<Record<string, Schema>>>>): boolean {
  return record(v) && typeof v.kind === 'string' && Object.hasOwn(table, v.kind) && shape(v, { kind: [v.kind], ...table[v.kind] });
}
export function validStoredBinding(v: unknown): boolean {
  if (record(v) && (v.kind === 'incidence.definition' || v.kind === 'incidence.affine')) {
    const { carrier: c, ...rest } = v;
    return carrier(c) && tagged(rest, bindings);
  }
  return tagged(v, bindings);
}
function validOutputRole(v: unknown): boolean {
  if (record(v) && v.kind === 'angle') {
    if (!exactKeys(v, ['kind', 'target']) || !record(v.target)) return false;
    const fields: Readonly<Record<string, Readonly<Record<string, Schema>>>> = {
      rays: { at: id, first: id, second: id },
      lines: { first: line, second: line },
      planes: { first: id, second: id },
      dihedral: { edge: line, first: id, second: id },
      'line-plane': { line, plane: id },
    };
    return tagged(v.target, fields);
  }
  return tagged(v, roles);
}
export const validStoredDefinition = (v: unknown): boolean => tagged(v, definitions);
/** Version two owns a bounded structural wire grammar; fresh registered rule checks own mathematical bindings. */
function wire(value: unknown): boolean {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return true;
  if (typeof value === 'number') return Number.isSafeInteger(value);
  if (Array.isArray(value)) return value.every(wire);
  if (!record(value)) return false;
  if (exactKeys(value, ['terms'])) return match(value, literal);
  return Object.entries(value).every(([key, item]) => !['__proto__', 'prototype', 'constructor'].includes(key) && wire(item));
}
function wireTagged(value: unknown): boolean {
  try {
    assertArgumentPlainData(value);
    return record(value) && match(value.kind, id) && wire(value);
  } catch {
    return false;
  }
}
export const validStoredBindingV2 = (value: unknown): boolean => wireTagged(value);
export const validOutputRoleV2 = (value: unknown): boolean =>
  wireTagged(value) && record(value) && !['value', 't', 'scale', 'terms'].some((key) => Object.hasOwn(value, key));
export const validStoredDefinitionV2 = (value: unknown): boolean =>
  wireTagged(value) &&
  record(value) &&
  [
    'authored-intersection',
    'parallel-plane-intersection',
    'face-center',
    'line-intersection',
    'parallel-intersection',
    'translation',
    'division',
    'midpoint',
    'foot-line',
    'foot-plane',
  ].includes(value.kind as string);
const port: Schema = { producer: 'index', output: 'index' };
const chapters = ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra', 'volumes'];
function exactKeys(v: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(v).sort().join() === [...keys].sort().join();
}
function familyForKind(kind: string): readonly string[] {
  if (kind.startsWith('angle-') || kind === 'dihedral-edge') return ['angle'];
  if (kind === 'distance-point-plane') return ['point-plane'];
  if (kind === 'distance-point-line') return ['point-line'];
  if (kind === 'distance-skew-lines') return ['skew'];
  if (['segment-length', 'segment-ratio', 'triangle-area', 'tetrahedron-volume'].includes(kind)) return ['measure'];
  if (['solid-volume', 'solid-surface-area'].includes(kind)) return ['solid', 'part'];
  if (kind === 'volume-ratio') return ['part'];
  if (kind === 'polyhedron-kind') return ['part', 'classification'];
  if (kind === 'segment-plane-ratio' || kind === 'segment-plane-length') return ['trace-measure'];
  if (kind.startsWith('section')) return ['section'];
  if (kind.includes('perpendicular')) return ['perpendicular'];
  return ['position'];
}
function context(v: unknown, legacy: boolean): boolean {
  return (
    record(v) &&
    v.allowBeyondSyllabus === false &&
    shape(
      { ...v, allowBeyondSyllabus: 'false' },
      {
        chapter: chapters,
        method: legacy ? ['synthetic', 'volume'] : ['synthetic', 'volume', 'traces'],
        allowBeyondSyllabus: ['false'],
        'curriculum?': { provenance: ['explicit'], chapters: [chapters, 0, 6] },
      },
    ) &&
    (!record(v.curriculum) ||
      (Array.isArray(v.curriculum.chapters) && new Set(v.curriculum.chapters).size === v.curriculum.chapters.length))
  );
}
function own<T>(v: T): T {
  if (!v || typeof v !== 'object') return v;
  const result = Array.isArray(v) ? v.map(own) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, own(x)]));
  return Object.freeze(result) as T;
}
export class ArgumentDataCapacity extends Error {}
export function assertArgumentPlainData(v: unknown, exactJsonBytes = false): void {
  let entries = 0,
    bytes = 0;
  const seen = new Set<object>();
  function visit(x: unknown, depth: number): void {
    if (++entries > ARGUMENT_LIMITS.entries || depth > ARGUMENT_LIMITS.depth) throw new ArgumentDataCapacity('structure-limit');
    if (typeof x === 'string') {
      if (x.length > ARGUMENT_LIMITS.string) throw new ArgumentDataCapacity('string-limit');
      bytes += exactJsonBytes ? new TextEncoder().encode(JSON.stringify(x)).length : new TextEncoder().encode(x).length + 2;
    } else if (typeof x === 'number') {
      if (!Number.isSafeInteger(x)) throw Error('number');
      bytes += exactJsonBytes ? String(x).length : 16;
    } else if (x === null || typeof x === 'boolean') bytes += exactJsonBytes ? String(x).length : 5;
    else if (typeof x === 'object') {
      if (seen.has(x)) throw Error('cycle');
      seen.add(x);
      const array = Array.isArray(x);
      if (Object.getPrototypeOf(x) !== (array ? Array.prototype : Object.prototype)) throw Error('plain-data');
      if (array && x.length > ARGUMENT_LIMITS.ports) throw new ArgumentDataCapacity('array-limit');
      if (Object.getOwnPropertySymbols(x).length) throw Error('plain-data');
      const names = Object.getOwnPropertyNames(x);
      if (names.length > ARGUMENT_LIMITS.ports + (array ? 1 : 0)) throw new ArgumentDataCapacity('field-limit');
      if (array && names.length !== x.length + 1) throw Error('sparse-array');
      if (exactJsonBytes) bytes += 2 + Math.max(0, names.length - (array ? 2 : 1));
      for (const k of names) {
        if (array && k === 'length') continue;
        if (array && (!/^(0|[1-9][0-9]*)$/.test(k) || Number(k) >= x.length)) throw Error('array-property');
        const descriptor = Object.getOwnPropertyDescriptor(x, k)!;
        if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) throw Error('plain-data');
        if (k.length > ARGUMENT_LIMITS.string) throw new ArgumentDataCapacity('string-limit');
        if (!array || !exactJsonBytes) bytes += new TextEncoder().encode(JSON.stringify(k)).length + (exactJsonBytes ? 1 : 2);
        visit(descriptor.value, depth + 1);
      }
      seen.delete(x);
    } else throw Error('plain-data');
    if (bytes > ARGUMENT_LIMITS.bytes) throw new ArgumentDataCapacity('byte-limit');
  }
  visit(v, 0);
}
/** Validation copies and freezes bounded plain JSON; unknown theorem revisions remain recoverable data. */
export function parseArgumentIntent(raw: unknown): ArgumentParseResult {
  try {
    const compact = record(raw) && Object.getOwnPropertyDescriptor(raw, 'profile')?.value === TRACE_SECTION_ARGUMENT_PROFILE;
    // Compact selectors keep the identical serialized byte limit before any aliases or ports are expanded.
    assertArgumentPlainData(raw, compact);
    if (
      compact &&
      (!(raw.kind === 'section' || raw.kind === 'section-kind') ||
        !record(raw.owner) ||
        raw.owner.family !== 'section' ||
        !record(raw.context) ||
        raw.context.method !== 'traces')
    )
      throw Error('trace-section-scope');
    const value = compact ? expandTraceSectionIntent(raw as unknown as StoredArgumentIntent) : raw;
    if (!record(value) || ![ARGUMENT_PROFILE, LEGACY_ARGUMENT_PROFILE].includes(value.profile as typeof ARGUMENT_PROFILE))
      return { status: 'unsupported', reason: 'profile' };
    const legacy = value.profile === LEGACY_ARGUMENT_PROFILE;
    const traceMeasure = value.kind === 'segment-plane-ratio' || value.kind === 'segment-plane-length';
    const traceContext = record(value.context) && value.context.method === 'traces';
    const traceSection = traceContext && (value.kind === 'section' || value.kind === 'section-kind');
    const canStoreRoute = !legacy && (traceMeasure || traceSection);
    const validBinding = legacy ? validStoredBinding : validStoredBindingV2;
    const validRole = legacy ? validOutputRole : validOutputRoleV2;
    const validDefinition = legacy ? validStoredDefinition : validStoredDefinitionV2;
    if (
      !exactKeys(value, [
        'profile',
        'kind',
        'context',
        'route',
        'sourceFingerprint',
        'owner',
        'nodes',
        'root',
        'goal',
        ...(!legacy && value.selectedRoute !== undefined ? ['selectedRoute'] : []),
      ])
    )
      throw Error('envelope');
    if (
      !(legacy ? ['distance-point-plane', 'solid-volume', 'angle-planes'] : ARGUMENT_KINDS).includes(value.kind as never) ||
      !(value.route === null || (canStoreRoute && shape(value.route, { kind: ['traces'], sections: [cycle, 0, 40] }))) ||
      (value.selectedRoute !== undefined &&
        (!canStoreRoute || !shape(value.selectedRoute, { kind: ['traces'], sections: [cycle, 0, 40] }))) ||
      !context(value.context, legacy) ||
      (traceContext && !traceMeasure && !traceSection) ||
      (traceSection && value.selectedRoute === undefined) ||
      !match(value.sourceFingerprint, id) ||
      !match(value.root, port) ||
      !validRole(value.goal)
    )
      throw Error('envelope');
    const owner = value.owner;
    if (
      !record(owner) ||
      !exactKeys(owner, [
        'family',
        'plan',
        'argument',
        'requiredChapters',
        'points',
        'givenDefinitions',
        'auxiliaries',
        'planes',
        'sources',
        ...(record(owner) && owner.names !== undefined ? ['names'] : []),
        ...(!legacy && record(owner) && owner.section !== undefined ? ['section'] : []),
      ])
    )
      throw Error('owner');
    if (
      !record(owner) ||
      !match(
        owner.family,
        legacy
          ? ['point-plane', 'solid', 'angle']
          : [
              'point-line',
              'point-plane',
              'skew',
              'solid',
              'angle',
              'measure',
              'position',
              'perpendicular',
              'section',
              'part',
              'classification',
              'trace-measure',
            ],
      ) ||
      !match(owner.plan, id) ||
      !match(owner.argument, id) ||
      !match(owner.requiredChapters, [['volumes'], 0, 1]) ||
      !match(owner.points, [id, 1, legacy ? 40 : 256]) ||
      !(
        Array.isArray(owner.planes) &&
        owner.planes.length <= 64 &&
        owner.planes.every(
          (entry) =>
            match(entry, { id, triple }) ||
            (!legacy && record(entry) && exactKeys(entry, ['id', 'definition']) && match(entry.id, id) && wire(entry.definition)),
        )
      ) ||
      !Array.isArray(owner.givenDefinitions) ||
      owner.givenDefinitions.length > (legacy ? 40 : 256) ||
      !owner.givenDefinitions.every(
        (a) => record(a) && exactKeys(a, ['id', 'definition']) && match(a.id, id) && validDefinition(a.definition),
      ) ||
      !Array.isArray(owner.auxiliaries) ||
      owner.auxiliaries.length > (!legacy && ['section', 'trace-measure'].includes(owner.family as string) ? 48 : 4) ||
      !owner.auxiliaries.every(
        (a) => record(a) && Object.keys(a).sort().join() === 'definition,id' && match(a.id, id) && validDefinition(a.definition),
      ) ||
      !Array.isArray(owner.sources) ||
      owner.sources.length > 256 ||
      !owner.sources.every(
        (s) =>
          record(s) &&
          Object.keys(s).sort().join() === 'id,origin,role' &&
          match(s.id, id) &&
          match(s.origin, 'origin') &&
          validRole(s.role),
      )
    )
      throw Error('owner');
    for (const rows of [owner.givenDefinitions, owner.auxiliaries, owner.planes, owner.sources]) {
      const ids = (rows as { id: string }[]).map((row) => row.id);
      if (new Set(ids).size !== ids.length) throw Error('duplicate-owner-member');
    }
    if (new Set(owner.points as string[]).size !== (owner.points as string[]).length) throw Error('duplicate-owner-member');
    const family = familyForKind(value.kind as string);
    if (!family.includes(owner.family as string)) throw Error('family');
    if (
      owner.section !== undefined &&
      (legacy ||
        !['section', 'trace-measure'].includes(owner.family as string) ||
        !match(owner.section, { goalCorners: [{ point: id, edge: line }, 0, 40] }))
    )
      throw Error('section');
    if (owner.names !== undefined) {
      if (
        (legacy && owner.family !== 'angle') ||
        !match(owner.names, [{ point: id, name: id }, 0, !legacy && ['section', 'trace-measure'].includes(owner.family as string) ? 48 : 4])
      )
        throw Error('names');
      const names = owner.names as { point: string; name: string }[];
      if (
        new Set(names.map((entry) => entry.point)).size !== names.length ||
        new Set(names.map((entry) => entry.name)).size !== names.length ||
        names.some((entry) => !(owner.auxiliaries as { id: string }[]).some((auxiliary) => auxiliary.id === entry.point))
      )
        throw Error('names');
    }
    if (
      !Array.isArray(value.nodes) ||
      !value.nodes.length ||
      value.nodes.length > (compact ? TRACE_SECTION_SELECTOR_NODES : ARGUMENT_LIMITS.nodes)
    )
      throw new ArgumentDataCapacity('node-limit');
    let ports = 0;
    for (let i = 0; i < value.nodes.length; i++) {
      const n = value.nodes[i];
      if (
        !record(n) ||
        Object.keys(n).sort().join() !== 'binding,introduces,outputs,premises,revision,rule' ||
        !validBinding(n.binding) ||
        !record(n.binding) ||
        n.rule !== n.binding.kind ||
        !validRuleRevision(n.revision) ||
        !match(n.introduces, [id, 0, 4]) ||
        !Array.isArray(n.outputs) ||
        !n.outputs.length ||
        !n.outputs.every(validRole) ||
        !Array.isArray(n.premises) ||
        !n.premises.every((p: unknown) => match(p, port))
      )
        throw Error('node');
      ports += n.outputs.length + n.premises.length;
      if (ports > ARGUMENT_LIMITS.ports) throw new ArgumentDataCapacity('port-limit');
      for (const p of n.premises as { producer: number; output: number }[]) {
        if (p.producer >= i || p.output >= (value.nodes[p.producer] as { outputs: unknown[] }).outputs.length) throw Error('producer-port');
      }
    }
    const root = value.root as { producer: number; output: number };
    if (root.producer >= value.nodes.length || root.output >= (value.nodes[root.producer] as { outputs: unknown[] }).outputs.length)
      throw Error('root-port');
    if (compact) {
      const available = traceSectionIdentifiers(owner as unknown as StoredArgumentIntent['owner']);
      if ((raw.identifiers as string[]).some((id) => !available.has(id))) throw Error('trace-section-identifier-owner');
    }
    const bytes = new TextEncoder().encode(JSON.stringify(raw)).length;
    if (bytes > ARGUMENT_LIMITS.bytes) throw new ArgumentDataCapacity('byte-limit');
    return { status: 'ready', intent: own(raw) as unknown as StoredArgumentIntent, bytes };
  } catch (error) {
    return {
      status: error instanceof ArgumentDataCapacity ? 'capacity' : 'invalid',
      reason: error instanceof Error ? error.message : 'data',
    };
  }
}
export function argumentIntentIdentity(intent: StoredArgumentIntent): string {
  const { sourceFingerprint: _source, ...semantic } = intent;
  return canonical(semantic);
}
/** Canonical bounded selector key; source binding is deliberately separate from argument identity. */
export function argumentSelectionKey(intent: StoredArgumentIntent): string {
  return canonical(intent);
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
