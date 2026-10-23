/** Closed data-only codec. This module deliberately has no runtime solver/model imports. */
import { ARGUMENT_LIMITS, ARGUMENT_PROFILE, type ArgumentParseResult, type StoredArgumentIntent } from './types';

type Schema = 'id' | 'index' | 'origin' | 'integer' | 'positive' | string[] | { readonly [key: string]: Schema } | [Schema, number, number];
const id: Schema = 'id',
  line: Schema = [id, 2, 2],
  triple: Schema = [id, 3, 3],
  cycle: Schema = [id, 3, 40];
const literal: Schema = { terms: [{ r: 'positive', n: 'integer', d: 'positive' }, 0, 16] };
const carrier = (v: unknown): boolean =>
  record(v) && (v.kind === 'line' ? shape(v, { kind: ['line'], line }) : shape(v, { kind: ['plane'], plane: id }));
const bindings: Readonly<Record<string, Readonly<Record<string, Schema>>>> = {
  'source.admit': { source: id },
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
  'regular.side-altitude': { cycle, vertex: id, side: line, foot: id },
  'area.right-triangle': { triangle: triple, rightVertex: id },
  'area.heron': { triangle: triple },
  'regular.centre': { cycle, centre: id, 'medianMidpoint?': id },
  'pyramid.height-direction': { apex: id, centre: id, base: id },
  'pyramid.stated-height': { apex: id, centre: id, base: id },
  'solid.pyramid-volume': { vertices: [id, 4, 40], base: cycle, basePlane: id, apex: id, foot: id },
};
const roles: Readonly<Record<string, Readonly<Record<string, Schema>>>> = {
  'length-sq': { segment: line },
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
export const validOutputRole = (v: unknown): boolean => tagged(v, roles);
export const validStoredDefinition = (v: unknown): boolean => tagged(v, definitions);
const port: Schema = { producer: 'index', output: 'index' };
const chapters = ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra', 'volumes'];
function exactKeys(v: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(v).sort().join() === [...keys].sort().join();
}
function context(v: unknown): boolean {
  return (
    record(v) &&
    v.allowBeyondSyllabus === false &&
    shape(
      { ...v, allowBeyondSyllabus: 'false' },
      {
        chapter: chapters,
        method: ['synthetic', 'volume'],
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
class Capacity extends Error {}
function preflight(v: unknown): void {
  let entries = 0,
    bytes = 0;
  const seen = new Set<object>();
  function visit(x: unknown, depth: number): void {
    if (++entries > ARGUMENT_LIMITS.entries || depth > ARGUMENT_LIMITS.depth) throw new Capacity('structure-limit');
    if (typeof x === 'string') {
      if (x.length > ARGUMENT_LIMITS.string) throw new Capacity('string-limit');
      bytes += new TextEncoder().encode(x).length + 2;
    } else if (typeof x === 'number') {
      if (!Number.isSafeInteger(x)) throw Error('number');
      bytes += 16;
    } else if (x === null || typeof x === 'boolean') bytes += 5;
    else if (typeof x === 'object') {
      if (seen.has(x)) throw Error('cycle');
      seen.add(x);
      const array = Array.isArray(x);
      if (Object.getPrototypeOf(x) !== (array ? Array.prototype : Object.prototype)) throw Error('plain-data');
      if (array && x.length > ARGUMENT_LIMITS.ports) throw new Capacity('array-limit');
      if (Object.getOwnPropertySymbols(x).length) throw Error('plain-data');
      const names = Object.getOwnPropertyNames(x);
      if (names.length > ARGUMENT_LIMITS.ports + (array ? 1 : 0)) throw new Capacity('field-limit');
      if (array && names.length !== x.length + 1) throw Error('sparse-array');
      for (const k of names) {
        if (array && k === 'length') continue;
        if (array && (!/^(0|[1-9][0-9]*)$/.test(k) || Number(k) >= x.length)) throw Error('array-property');
        const descriptor = Object.getOwnPropertyDescriptor(x, k)!;
        if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) throw Error('plain-data');
        if (k.length > ARGUMENT_LIMITS.string) throw new Capacity('string-limit');
        bytes += new TextEncoder().encode(JSON.stringify(k)).length + 2;
        visit(descriptor.value, depth + 1);
      }
      seen.delete(x);
    } else throw Error('plain-data');
    if (bytes > ARGUMENT_LIMITS.bytes) throw new Capacity('byte-limit');
  }
  visit(v, 0);
}
/** Validation copies and freezes bounded plain JSON; unknown theorem revisions remain recoverable data. */
export function parseArgumentIntent(value: unknown): ArgumentParseResult {
  try {
    preflight(value);
    if (!record(value) || value.profile !== ARGUMENT_PROFILE) return { status: 'unsupported', reason: 'profile' };
    if (!exactKeys(value, ['profile', 'kind', 'context', 'route', 'sourceFingerprint', 'owner', 'nodes', 'root', 'goal']))
      throw Error('envelope');
    if (
      !['distance-point-plane', 'solid-volume'].includes(value.kind as string) ||
      value.route !== null ||
      !context(value.context) ||
      !match(value.sourceFingerprint, id) ||
      !match(value.root, port) ||
      !validOutputRole(value.goal)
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
      ])
    )
      throw Error('owner');
    if (
      !record(owner) ||
      !match(owner.family, ['point-plane', 'solid']) ||
      !match(owner.plan, id) ||
      !match(owner.argument, id) ||
      !match(owner.requiredChapters, [['volumes'], 0, 1]) ||
      !match(owner.points, [id, 1, 40]) ||
      !match(owner.planes, [{ id, triple }, 0, 64]) ||
      !Array.isArray(owner.givenDefinitions) ||
      owner.givenDefinitions.length > 40 ||
      !owner.givenDefinitions.every(
        (a) => record(a) && exactKeys(a, ['id', 'definition']) && match(a.id, id) && validStoredDefinition(a.definition),
      ) ||
      !Array.isArray(owner.auxiliaries) ||
      owner.auxiliaries.length > 4 ||
      !owner.auxiliaries.every(
        (a) => record(a) && Object.keys(a).sort().join() === 'definition,id' && match(a.id, id) && validStoredDefinition(a.definition),
      ) ||
      !Array.isArray(owner.sources) ||
      owner.sources.length > 256 ||
      !owner.sources.every(
        (s) =>
          record(s) &&
          Object.keys(s).sort().join() === 'id,origin,role' &&
          match(s.id, id) &&
          match(s.origin, 'origin') &&
          validOutputRole(s.role),
      )
    )
      throw Error('owner');
    for (const rows of [owner.givenDefinitions, owner.auxiliaries, owner.planes, owner.sources]) {
      const ids = (rows as { id: string }[]).map((row) => row.id);
      if (new Set(ids).size !== ids.length) throw Error('duplicate-owner-member');
    }
    if (new Set(owner.points as string[]).size !== (owner.points as string[]).length) throw Error('duplicate-owner-member');
    if ((value.kind === 'distance-point-plane') !== (owner.family === 'point-plane')) throw Error('family');
    if (!Array.isArray(value.nodes) || !value.nodes.length || value.nodes.length > ARGUMENT_LIMITS.nodes) throw new Capacity('node-limit');
    let ports = 0;
    for (let i = 0; i < value.nodes.length; i++) {
      const n = value.nodes[i];
      if (
        !record(n) ||
        Object.keys(n).sort().join() !== 'binding,introduces,outputs,premises,revision,rule' ||
        !validStoredBinding(n.binding) ||
        !record(n.binding) ||
        n.rule !== n.binding.kind ||
        !Number.isSafeInteger(n.revision) ||
        (n.revision as number) < 1 ||
        (n.revision as number) > 65535 ||
        !match(n.introduces, [id, 0, 4]) ||
        !Array.isArray(n.outputs) ||
        !n.outputs.length ||
        !n.outputs.every(validOutputRole) ||
        !Array.isArray(n.premises) ||
        !n.premises.every((p: unknown) => match(p, port))
      )
        throw Error('node');
      ports += n.outputs.length + n.premises.length;
      if (ports > ARGUMENT_LIMITS.ports) throw new Capacity('port-limit');
      for (const p of n.premises as { producer: number; output: number }[]) {
        if (p.producer >= i || p.output >= (value.nodes[p.producer] as { outputs: unknown[] }).outputs.length) throw Error('producer-port');
      }
    }
    const root = value.root as { producer: number; output: number };
    if (root.producer >= value.nodes.length || root.output >= (value.nodes[root.producer] as { outputs: unknown[] }).outputs.length)
      throw Error('root-port');
    const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
    if (bytes > ARGUMENT_LIMITS.bytes) throw new Capacity('byte-limit');
    return { status: 'ready', intent: own(value) as unknown as StoredArgumentIntent, bytes };
  } catch (error) {
    return { status: error instanceof Capacity ? 'capacity' : 'invalid', reason: error instanceof Error ? error.message : 'data' };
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
