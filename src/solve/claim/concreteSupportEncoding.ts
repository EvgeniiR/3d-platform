/** Bounded structural CNF for normalized concrete supports; no solver, geometry admission or production selection. */
import type { InferenceEdge, InferenceSupport, InferenceSupportRef } from './inferenceExtraction';

export interface ConcreteSupportTemplate {
  /** The original immutable graph object, never a copy with the same local number. */
  readonly edge: InferenceEdge;
  readonly requires: readonly string[];
  readonly introduces: readonly string[];
}
/** One graph's unique checked template records; metadata is captured, original immutable edge identities are borrowed. */
export interface ConcreteSupportManifest {
  readonly namespace: object;
  readonly templates: readonly ConcreteSupportTemplate[];
  readonly givenPoints: readonly string[];
}
export type ConcreteSupportVariable =
  | { readonly kind: 'constant' }
  | { readonly kind: 'template'; readonly slot: number; readonly template: number }
  | { readonly kind: 'premise'; readonly slot: number; readonly premise: number; readonly producer: number; readonly output: number }
  | { readonly kind: 'root'; readonly output: number }
  | {
      readonly kind: 'gate';
      readonly operation: 'and' | 'or';
      readonly purpose: 'direct' | 'path' | 'ancestor' | 'available' | 'same-reference' | 'same-premise';
      readonly coordinates: readonly number[];
      readonly point?: string;
    };
export interface ConcreteSupportEncodingLimits {
  readonly templates: number;
  readonly occurrences: number;
  readonly arity: number;
  /** Maximum given-point list and each required-point list; not the distinct union of all template points. */
  readonly points: number;
  readonly variables: number;
  readonly clauses: number;
  readonly literals: number;
  readonly work: number;
  /** Cumulative structural content charges, including temporary vectors; not JavaScript VM heap bytes. */
  readonly bytes: number;
}
export type ConcreteSupportEncodingLimit = keyof ConcreteSupportEncodingLimits;
export interface ConcreteSupportEncodingStats {
  readonly variables: number;
  readonly clauses: number;
  readonly literals: number;
  readonly work: number;
  readonly bytes: number;
}
export interface ConcreteSupportEncoding {
  readonly version: 'concrete-support-cnf-v1';
  readonly admission: 'structural-only';
  readonly manifest: ConcreteSupportManifest;
  readonly fact: number;
  /** Exactly this many active normalized applications, with the root last. Union counts 1..B for an at-most-B domain. */
  readonly occurrences: number;
  /** DIMACS variable ID is array index plus one. */
  readonly variables: readonly ConcreteSupportVariable[];
  readonly primary: readonly number[];
  readonly clauses: readonly (readonly number[])[];
  readonly stats: ConcreteSupportEncodingStats;
  readonly limits: ConcreteSupportEncodingLimits;
}
export type ConcreteSupportEncodingResult =
  | { readonly status: 'encoded'; readonly encoding: ConcreteSupportEncoding }
  | { readonly status: 'invalid-input'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly limit: ConcreteSupportEncodingLimit; readonly stats: ConcreteSupportEncodingStats };

const MAXIMUM: ConcreteSupportEncodingLimits = Object.freeze({
  templates: 24,
  occurrences: 12,
  arity: 64,
  points: 80,
  variables: 20_000,
  clauses: 100_000,
  literals: 500_000,
  work: 2_000_000,
  bytes: 32 * 1024 * 1024,
});
const EMPTY: readonly number[] = Object.freeze([]);
const ARRAY = 24,
  SLOT = 8,
  RECORD = 64,
  MAP = 48,
  ENTRY = 32;
class EncodingLimit {
  constructor(readonly limit: ConcreteSupportEncodingLimit) {}
}
class InvalidManifest {
  constructor(readonly reason: string) {}
}
const integer = (value: number) => Number.isSafeInteger(value) && value >= 0;

class Compiler {
  readonly stats = { variables: 0, clauses: 0, literals: 0, work: 0, bytes: 0 };
  readonly variables: ConcreteSupportVariable[] = [];
  readonly primary: number[] = [];
  readonly clauses: (readonly number[])[] = [];
  truth = 0;
  constructor(readonly limits: ConcreteSupportEncodingLimits) {}
  initialize(): void {
    this.truth = this.variable(() => ({ kind: 'constant' }));
    this.add([this.truth]);
  }
  check(key: keyof ConcreteSupportEncodingStats, amount = 1): void {
    if (!integer(amount) || amount > this.limits[key] - this.stats[key]) throw new EncodingLimit(key);
  }
  reserve(key: keyof ConcreteSupportEncodingStats, amount = 1): void {
    this.check(key, amount);
    this.stats[key] += amount;
  }
  tick(): void {
    this.reserve('work');
  }
  vector<T>(length = 0): T[] {
    const bytes = ARRAY + SLOT * length;
    this.reserve('bytes', bytes);
    return new Array<T>(length);
  }
  push<T>(array: T[], value: T): void {
    this.reserve('bytes', SLOT);
    array.push(value);
  }
  map(): Map<number, number> {
    this.reserve('bytes', MAP);
    return new Map();
  }
  put(map: Map<number, number>, key: number, value: number): void {
    this.reserve('bytes', ENTRY);
    map.set(key, value);
  }
  variable(make: () => ConcreteSupportVariable, primary = false): number {
    this.tick();
    this.check('variables');
    this.check('bytes', RECORD + SLOT + (primary ? SLOT : 0));
    this.stats.variables++;
    this.stats.bytes += RECORD + SLOT + (primary ? SLOT : 0);
    this.variables.push(Object.freeze(make()));
    const id = this.variables.length;
    if (primary) this.primary.push(id);
    return id;
  }
  /** Prefixes have constant size. Borrowed tails are copied only after the complete clause is reserved. */
  add(prefix: readonly number[], tail: readonly number[] = EMPTY, sign: 1 | -1 = 1): void {
    this.tick();
    const length = prefix.length + tail.length;
    const bytes = ARRAY + SLOT * length + SLOT;
    this.check('clauses');
    this.check('literals', length);
    this.check('bytes', bytes);
    this.stats.clauses++;
    this.stats.literals += length;
    this.stats.bytes += bytes;
    const clause = new Array<number>(length);
    for (let i = 0; i < prefix.length; i++) clause[i] = prefix[i];
    for (let i = 0; i < tail.length; i++) clause[prefix.length + i] = sign * tail[i];
    this.clauses.push(Object.freeze(clause));
  }
  exactlyOne(values: readonly number[]): void {
    this.add(EMPTY, values);
    for (let i = 0; i < values.length; i++) for (let j = 0; j < i; j++) this.add([-values[i], -values[j]]);
  }
  gate(
    operation: 'and' | 'or',
    values: readonly number[],
    purpose: Extract<ConcreteSupportVariable, { kind: 'gate' }>['purpose'],
    coordinates: readonly number[] = EMPTY,
    point?: string,
  ): number {
    if (!values.length) return operation === 'and' ? this.truth : -this.truth;
    if (values.length === 1) return values[0];
    const owned = this.vector<number>(coordinates.length);
    for (let i = 0; i < coordinates.length; i++) owned[i] = coordinates[i];
    Object.freeze(owned);
    const result = this.variable(() => ({
      kind: 'gate',
      operation,
      purpose,
      coordinates: owned,
      ...(point === undefined ? {} : { point }),
    }));
    for (const value of values) this.add(operation === 'and' ? [-result, value] : [-value, result]);
    if (operation === 'and') this.add([result], values, -1);
    else this.add([-result], values);
    return result;
  }
}

function limitsFor(overrides: Partial<ConcreteSupportEncodingLimits>): ConcreteSupportEncodingLimits {
  const result = { ...MAXIMUM, ...overrides };
  for (const key of Object.keys(MAXIMUM) as ConcreteSupportEncodingLimit[])
    if (!integer(result[key]) || result[key] > MAXIMUM[key]) throw Error('Invalid concrete encoding limit');
  return Object.freeze(result);
}
function freezeManifest(input: ConcreteSupportManifest, c: Compiler): ConcreteSupportManifest {
  if (!input.namespace || typeof input.namespace !== 'object') throw new InvalidManifest('Invalid namespace');
  if (input.templates.length > c.limits.templates) throw new EncodingLimit('templates');
  if (input.givenPoints.length > c.limits.points) throw new EncodingLimit('points');
  const templates = c.vector<ConcreteSupportTemplate>();
  const givenPoints = c.vector<string>();
  c.reserve('bytes', 2 * MAP);
  const identities = new Set<InferenceEdge>(),
    ids = new Set<number>();
  for (const point of input.givenPoints) {
    c.tick();
    if (typeof point !== 'string' || !point) throw new InvalidManifest('Invalid given point');
    if (givenPoints.includes(point)) throw new InvalidManifest('Duplicate given point');
    c.push(givenPoints, point);
  }
  for (const template of input.templates) {
    c.tick();
    const edge = template.edge;
    if (!edge || typeof edge !== 'object') throw new InvalidManifest('Invalid inference edge');
    if (!Object.isFrozen(edge) || !Object.isFrozen(edge.premises) || !Object.isFrozen(edge.outputs))
      throw new InvalidManifest('Inference edges must be immutable');
    if (!integer(edge.id) || identities.has(edge) || ids.has(edge.id)) throw new InvalidManifest('Duplicate or invalid template identity');
    c.reserve('bytes', 2 * ENTRY);
    identities.add(edge);
    ids.add(edge.id);
    if (edge.premises.length > c.limits.arity || edge.outputs.length > c.limits.arity) throw new EncodingLimit('arity');
    if (!edge.outputs.length || template.introduces.length > 1) throw new InvalidManifest('Invalid inference output or introduction arity');
    if (template.requires.length > c.limits.points) throw new EncodingLimit('points');
    for (const fact of edge.premises) {
      c.tick();
      if (!integer(fact)) throw new InvalidManifest('Invalid premise fact');
    }
    for (let i = 0; i < edge.outputs.length; i++) {
      c.tick();
      if (!integer(edge.outputs[i]) || edge.outputs.indexOf(edge.outputs[i]) !== i)
        throw new InvalidManifest('Invalid or repeated output fact');
    }
    const requires = c.vector<string>(),
      introduces = c.vector<string>();
    for (const [inputPoints, points] of [
      [template.requires, requires],
      [template.introduces, introduces],
    ] as const)
      for (const point of inputPoints) {
        c.tick();
        if (typeof point !== 'string' || !point || points.includes(point)) throw new InvalidManifest('Invalid ownership point');
        c.push(points, point);
      }
    c.reserve('bytes', RECORD);
    c.push(templates, Object.freeze({ edge, requires: Object.freeze(requires), introduces: Object.freeze(introduces) }));
  }
  return Object.freeze({ namespace: input.namespace, templates: Object.freeze(templates), givenPoints: Object.freeze(givenPoints) });
}

/**
 * Structural equivalence is modulo topological slot numbering. Distinct slots may select one template with different
 * ordered dependencies. Normalization is relative to unique checked template identities, never equal facts or local numbers.
 * Identical template/dependency payloads are forbidden, so one repeated owner is one application.
 * Required-point ancestry and every semantic co-output cycle are exact CNF constraints. Source/checker/curriculum,
 * concrete output representations, replay budgets, goal admission, quality and publication remain external rechecks.
 * An interrupted compilation returns no partial formula. There is no polynomial solving or speed claim.
 */
export function encodeConcreteSupport(
  input: ConcreteSupportManifest,
  fact: number,
  occurrences: number,
  overrides: Partial<ConcreteSupportEncodingLimits> = {},
): ConcreteSupportEncodingResult {
  const limits = limitsFor(overrides);
  if (!integer(fact) || !integer(occurrences) || occurrences === 0)
    return { status: 'invalid-input', reason: 'Invalid goal or occurrence count' };
  // Preflight all multiplicative dimensions before any combinatorial allocation.
  if (occurrences > limits.occurrences)
    return { status: 'inconclusive', limit: 'occurrences', stats: { variables: 0, clauses: 0, literals: 0, work: 0, bytes: 0 } };
  let c: Compiler | undefined;
  try {
    c = new Compiler(limits);
    c.initialize();
    const manifest = freezeManifest(input, c);
    const templates = manifest.templates,
      n = occurrences;
    const types = c.vector<number[]>(n);
    const refs = c.vector<Map<number, number>[]>(n);
    const incoming = c.vector<number[][]>(n);
    const direct = c.vector<number[]>(n),
      ancestor = c.vector<number[]>(n);
    let maxArity = 0,
      maxOutputs = 0;
    for (const { edge } of templates) {
      maxArity = Math.max(maxArity, edge.premises.length);
      maxOutputs = Math.max(maxOutputs, edge.outputs.length);
    }
    const referenceKeys = n * maxOutputs;
    if (!integer(referenceKeys)) throw new EncodingLimit('work');
    for (let i = 0; i < n; i++) {
      types[i] = c.vector<number>(templates.length).fill(0);
      const selected = c.vector<number>();
      for (let t = 0; t < templates.length; t++) {
        c.tick();
        const edge = templates[t].edge;
        if ((i === 0 && edge.premises.length) || (i === n - 1 && !edge.outputs.includes(fact))) continue;
        types[i][t] = c.variable(() => ({ kind: 'template', slot: i, template: t }), true);
        c.push(selected, types[i][t]);
      }
      c.exactlyOne(selected);
      refs[i] = c.vector<Map<number, number>>(maxArity);
      incoming[i] = c.vector<number[]>(i);
      direct[i] = c.vector<number>(i).fill(0);
      ancestor[i] = c.vector<number>(i).fill(0);
      for (let j = 0; j < i; j++) incoming[i][j] = c.vector<number>();
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < maxArity; k++) {
        const choices = c.map();
        refs[i][k] = choices;
        const active = c.vector<number>();
        for (let t = 0; t < templates.length; t++) if (types[i][t] && templates[t].edge.premises.length > k) c.push(active, types[i][t]);
        if (!active.length) continue;
        for (let j = 0; j < i; j++)
          for (let o = 0; o < maxOutputs; o++) {
            let compatible = false;
            for (let t = 0; t < templates.length && !compatible; t++) {
              if (!types[i][t] || templates[t].edge.premises.length <= k) continue;
              for (let u = 0; u < templates.length; u++) {
                c.tick();
                if (types[j][u] && templates[u].edge.outputs[o] === templates[t].edge.premises[k]) {
                  compatible = true;
                  break;
                }
              }
            }
            if (!compatible) continue;
            const r = c.variable(() => ({ kind: 'premise', slot: i, premise: k, producer: j, output: o }), true);
            c.put(choices, j * maxOutputs + o, r);
            c.push(incoming[i][j], r);
            for (let t = 0; t < templates.length; t++) {
              if (!types[i][t]) continue;
              const producers = c.vector<number>();
              if (templates[t].edge.premises.length > k)
                for (let u = 0; u < templates.length; u++) {
                  c.tick();
                  if (types[j][u] && templates[u].edge.outputs[o] === templates[t].edge.premises[k]) c.push(producers, types[j][u]);
                }
              c.add([-r, -types[i][t]], producers);
            }
            c.add([-r], active);
          }
        const values = c.vector<number>();
        for (const r of choices.values()) c.push(values, r);
        for (const selected of active) c.add([-selected], values);
        for (let a = 0; a < values.length; a++) for (let b = 0; b < a; b++) c.add([-values[a], -values[b]]);
      }
    const roots = c.vector<number>();
    for (let o = 0; o < maxOutputs; o++) {
      const producers = c.vector<number>();
      for (let t = 0; t < templates.length; t++)
        if (types[n - 1][t] && templates[t].edge.outputs[o] === fact) c.push(producers, types[n - 1][t]);
      if (!producers.length) continue;
      const r = c.variable(() => ({ kind: 'root', output: o }), true);
      c.push(roots, r);
      c.add([-r], producers);
    }
    c.exactlyOne(roots);
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) direct[i][j] = c.gate('or', incoming[i][j], 'direct', [i, j]);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i; j++) {
        const paths = c.vector<number>();
        c.push(paths, direct[i][j]);
        for (let mid = j + 1; mid < i; mid++) c.push(paths, c.gate('and', [direct[i][mid], ancestor[mid][j]], 'path', [i, mid, j]));
        ancestor[i][j] = c.gate('or', paths, 'ancestor', [i, j]);
      }
    for (let i = 0; i < n - 1; i++) c.add([ancestor[n - 1][i]]);
    c.reserve('bytes', MAP + ENTRY * manifest.givenPoints.length);
    const given = new Set(manifest.givenPoints);
    for (let i = 0; i < n; i++)
      for (let t = 0; t < templates.length; t++) {
        const selected = types[i][t];
        if (!selected) continue;
        const current = templates[t];
        for (const point of current.introduces) if (given.has(point)) c.add([-selected]);
        for (const point of current.requires) {
          if (given.has(point) || current.introduces.includes(point)) continue;
          const owners = c.vector<number>();
          for (let j = 0; j < i; j++)
            for (let u = 0; u < templates.length; u++) {
              c.tick();
              if (types[j][u] && templates[u].introduces.includes(point))
                c.push(owners, c.gate('and', [types[j][u], ancestor[i][j]], 'available', [i, t, j, u], point));
            }
          c.add([-selected], owners);
        }
        for (let j = 0; j < i; j++)
          for (let u = 0; u < templates.length; u++) {
            const earlier = types[j][u];
            if (!earlier) continue;
            if (current.introduces.some((point) => templates[u].introduces.includes(point))) c.add([-selected, -earlier]);
            let overlap = false;
            for (const output of current.edge.outputs)
              for (const previous of templates[u].edge.outputs) {
                c.tick();
                if (output === previous) overlap = true;
              }
            if (overlap) c.add([-selected, -earlier, -ancestor[i][j]]);
          }
      }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i; j++)
        for (let t = 0; t < templates.length; t++) {
          if (!types[i][t] || !types[j][t]) continue;
          const equal = c.vector<number>();
          for (let k = 0; k < templates[t].edge.premises.length; k++) {
            const pairs = c.vector<number>();
            for (const [key, r] of refs[i][k]) {
              c.tick();
              const other = refs[j][k].get(key);
              if (other) c.push(pairs, c.gate('and', [r, other], 'same-reference', [i, j, t, k, key]));
            }
            c.push(equal, c.gate('or', pairs, 'same-premise', [i, j, t, k]));
          }
          c.add([-types[i][t], -types[j][t]], equal, -1);
        }
    return {
      status: 'encoded',
      encoding: Object.freeze({
        version: 'concrete-support-cnf-v1',
        admission: 'structural-only',
        manifest,
        fact,
        occurrences,
        variables: Object.freeze(c.variables),
        primary: Object.freeze(c.primary),
        clauses: Object.freeze(c.clauses),
        stats: Object.freeze({ ...c.stats }),
        limits,
      }),
    };
  } catch (error) {
    if (error instanceof InvalidManifest) return { status: 'invalid-input', reason: error.reason };
    if (error instanceof EncodingLimit)
      return {
        status: 'inconclusive',
        limit: error.limit,
        stats: Object.freeze({ ...(c?.stats ?? { variables: 0, clauses: 0, literals: 0, work: 0, bytes: 0 }) }),
      };
    throw error;
  }
}

export type ConcreteSupportDecodeResult =
  | { readonly status: 'decoded'; readonly support: InferenceSupportRef; readonly occurrences: number }
  | { readonly status: 'invalid-model'; readonly reason: string };

/** Consume only an encoder-produced frozen encoding. A full model is indexed by DIMACS ID; geometry is still unchecked. */
export function decodeConcreteSupport(encoding: ConcreteSupportEncoding, model: readonly boolean[]): ConcreteSupportDecodeResult {
  const invalid = (reason: string): ConcreteSupportDecodeResult => ({ status: 'invalid-model', reason });
  if (model.length !== encoding.variables.length + 1) return invalid('Incomplete assignment');
  for (let id = 1; id < model.length; id++) if (typeof model[id] !== 'boolean') return invalid('Incomplete assignment');
  for (const clause of encoding.clauses)
    if (!clause.some((literal) => model[Math.abs(literal)] === literal > 0)) return invalid('Unsatisfied clause');
  const { manifest, occurrences: n } = encoding;
  const selected = new Array<number>(n).fill(-1);
  const choices: { producer: number; output: number }[][] = Array.from({ length: n }, () => []);
  let rootOutput = -1;
  for (let id = 1; id < model.length; id++) {
    if (!model[id]) continue;
    const variable = encoding.variables[id - 1];
    if (variable.kind === 'template') {
      if (selected[variable.slot] !== -1) return invalid('Repeated template choice');
      selected[variable.slot] = variable.template;
    } else if (variable.kind === 'premise') {
      if (choices[variable.slot][variable.premise]) return invalid('Repeated premise choice');
      choices[variable.slot][variable.premise] = { producer: variable.producer, output: variable.output };
    } else if (variable.kind === 'root') {
      if (rootOutput !== -1) return invalid('Repeated root choice');
      rootOutput = variable.output;
    }
  }
  const built: InferenceSupport[] = [],
    ancestry: Set<number>[] = [];
  const owners = new Map<string, number>(),
    given = new Set(manifest.givenPoints);
  for (let i = 0; i < n; i++) {
    const template = manifest.templates[selected[i]];
    if (!template || choices[i].length !== template.edge.premises.length) return invalid('Missing template or premise choice');
    const refs: InferenceSupportRef[] = [],
      ancestors = new Set<number>();
    for (let k = 0; k < template.edge.premises.length; k++) {
      const ref = choices[i][k];
      if (!ref || ref.producer >= i || !built[ref.producer]) return invalid('Invalid topological reference');
      const producer = manifest.templates[selected[ref.producer]];
      if (producer.edge.outputs[ref.output] !== template.edge.premises[k]) return invalid('Substituted premise output');
      refs.push(Object.freeze({ node: built[ref.producer], output: ref.output }));
      ancestors.add(ref.producer);
      for (const up of ancestry[ref.producer]) ancestors.add(up);
    }
    for (let j = 0; j < i; j++)
      if (
        selected[j] === selected[i] &&
        choices[j].length === choices[i].length &&
        choices[j].every((ref, k) => ref.producer === choices[i][k].producer && ref.output === choices[i][k].output)
      )
        return invalid('Unnormalized duplicate payload');
    for (const j of ancestors)
      if (template.edge.outputs.some((fact) => manifest.templates[selected[j]].edge.outputs.includes(fact)))
        return invalid('Semantic co-output ancestor cycle');
    for (const point of template.introduces) {
      if (given.has(point) || owners.has(point)) return invalid('Conflicting construction owner');
      owners.set(point, i);
    }
    for (const point of template.requires)
      if (!given.has(point) && !template.introduces.includes(point)) {
        const owner = owners.get(point);
        if (owner === undefined || !ancestors.has(owner)) return invalid('Owner absent from exact premise ancestry');
      }
    built.push(
      Object.freeze({ namespace: manifest.namespace, edge: template.edge, inference: template.edge.id, premises: Object.freeze(refs) }),
    );
    ancestry.push(ancestors);
  }
  if (ancestry[n - 1].size !== n - 1) return invalid('Disconnected application');
  if (manifest.templates[selected[n - 1]].edge.outputs[rootOutput] !== encoding.fact) return invalid('Invalid root output');
  return { status: 'decoded', support: Object.freeze({ node: built[n - 1], output: rootOutput }), occurrences: n };
}
