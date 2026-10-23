import {
  RESOURCE_CLOSURE_LIMITS,
  RESOURCE_CLOSURE_SHARED_PROFILE,
  RESOURCE_CLOSURE_SHARED_METRIC,
  type ResourceClosureSharedInput,
} from './resourceClosure';

/** Finite consumed-port language. These handles carry no source or native proof authority. */
export const QUALIFIED_DEMAND_METRIC = 'shared-unit-work-v1' as const;
export const QUALIFIED_DEMAND_LIMITS = Object.freeze({
  rawRules: 4096,
  rawFacts: 8192,
  resources: 4096,
  demands: 128,
  prefix: 4096,
  roles: 16384,
  alternatives: 32768,
  atoms: 16384,
  transitions: 65536,
  variants: 262144,
  depth: 32,
  work: 8_000_000,
  bytes: 16 * 1024 * 1024,
});
export type QualifiedDemandLimits = {
  readonly [K in keyof typeof QUALIFIED_DEMAND_LIMITS]: number;
};
export interface QualifiedDemandContext {
  readonly source: string;
  readonly world: string;
  readonly proof: string;
  readonly declarations: string;
}
export interface QualifiedRawPort {
  readonly instance: string;
  readonly output: number;
}
export interface QualifiedPrefixPort {
  readonly occurrence: string;
  readonly output: number;
}
export type QualifiedDependencyRole =
  | { readonly kind: 'math'; readonly role: number }
  | { readonly kind: 'explanation'; readonly role: string }
  | { readonly kind: 'definition'; readonly object: string };
export type QualifiedDependencyChannel = QualifiedDependencyRole['kind'];
export interface QualifiedRawRule {
  readonly id: string;
  readonly rule: string;
  readonly revision: number;
  readonly binding: string;
  readonly metadata: string;
  readonly hypotheses: readonly string[];
  readonly outputs: readonly {
    readonly fact: string;
    readonly resources: readonly string[];
  }[];
  readonly introduces: readonly string[];
}
export type QualifiedDemand = { readonly id: string } & (
  | { readonly kind: 'producer'; readonly ports: readonly QualifiedRawPort[] }
  | {
      readonly kind: 'path';
      readonly alternatives: readonly {
        readonly port: QualifiedRawPort;
        readonly roles: readonly {
          readonly role: number;
          readonly demands: readonly string[];
        }[];
      }[];
    }
  | {
      readonly kind: 'contains';
      readonly ports: readonly QualifiedRawPort[];
      readonly channels: readonly QualifiedDependencyChannel[];
    }
  | {
      readonly kind: 'avoid';
      readonly facts: readonly string[];
      readonly channels: readonly QualifiedDependencyChannel[];
    }
  | { readonly kind: 'pin'; readonly port: QualifiedPrefixPort }
);
export interface QualifiedExplanationTemplate {
  readonly id: string;
  readonly port: QualifiedRawPort;
  readonly dependencies: readonly {
    readonly kind: 'explanation';
    readonly role: string;
    readonly fact: string;
    readonly demands: readonly string[];
  }[];
}
export interface QualifiedPrefixOccurrence {
  readonly id: string;
  readonly instance: string;
  readonly fullOutputs: readonly string[];
  readonly dependencies: readonly (QualifiedDependencyRole & {
    readonly port: QualifiedPrefixPort;
  })[];
}
export interface QualifiedMandatoryPin {
  readonly instance: string;
  readonly occurrence: string;
}
export interface QualifiedDefinitionDependency {
  readonly kind: 'definition';
  readonly object: string;
  readonly fact: string;
  readonly pin: QualifiedPrefixPort;
  readonly demands: readonly string[];
}
export interface QualifiedDefinitionTemplate {
  readonly instance: string;
  readonly dependencies: readonly QualifiedDefinitionDependency[];
}
export interface QualifiedDemandInput {
  readonly label: string;
  readonly profile: 'math-only-v1' | 'explicit-explanation-v1' | 'pinned-definition-v1';
  readonly metric: typeof QUALIFIED_DEMAND_METRIC;
  readonly context: QualifiedDemandContext;
  readonly facts: readonly string[];
  readonly rules: readonly QualifiedRawRule[];
  readonly resources: readonly {
    readonly id: string;
    readonly weight: number;
  }[];
  readonly demands: readonly QualifiedDemand[];
  /** A port listed here has these alternatives; an absent port has the empty explanation template. */
  readonly explanations: readonly {
    readonly port: QualifiedRawPort;
    readonly alternatives: readonly QualifiedExplanationTemplate[];
  }[];
  readonly mandatoryPins?: readonly QualifiedMandatoryPin[];
  readonly definitions?: readonly QualifiedDefinitionTemplate[];
  readonly prefix: {
    readonly context: QualifiedDemandContext;
    readonly occurrences: readonly QualifiedPrefixOccurrence[];
    readonly performed: readonly QualifiedPrefixPort[];
  };
  readonly goal: {
    readonly fact: string;
    readonly demands: readonly string[];
    readonly pin?: QualifiedPrefixPort;
  };
  readonly depth: number;
}
export interface QualifiedDemandAtom {
  readonly id: string;
  readonly raw: string;
  readonly demands: readonly string[];
  readonly pin?: QualifiedPrefixPort;
}
export interface QualifiedDemandTransition {
  readonly id: string;
  readonly raw: QualifiedRawPort;
  readonly template: string;
  readonly dependencies: readonly (QualifiedDependencyRole & {
    readonly atom: string;
  })[];
  readonly output: string;
  readonly resources: readonly string[];
  readonly pin?: QualifiedPrefixPort;
}
export interface QualifiedDemandGrammar {
  readonly identity: string;
  readonly profile: 'qualified-prefix-forest-v1';
  readonly objectiveScope: 'performed-prefix-union-completion';
  readonly metric: typeof QUALIFIED_DEMAND_METRIC;
  readonly context: QualifiedDemandContext;
  readonly depth: number;
  readonly atoms: readonly QualifiedDemandAtom[];
  readonly transitions: readonly QualifiedDemandTransition[];
  /** Conjunctive roots: final goal first, then every performed active prefix port. */
  readonly roots: readonly string[];
  readonly resources: readonly {
    readonly id: string;
    readonly weight: number;
  }[];
}
export interface QualifiedDemandStatistics {
  readonly work: number;
  /** Structural allocation estimate, not observed heap usage. */
  readonly bytes: number;
  readonly rawRules: number;
  readonly demands: number;
  readonly prefix: number;
  readonly atoms: number;
  readonly transitions: number;
  readonly variants: number;
}
declare const tableBrand: unique symbol;
export interface QualifiedDemandTable {
  readonly [tableBrand]: true;
  readonly identity: string;
}
declare const compilationBrand: unique symbol;
export interface QualifiedDemandCompilation {
  readonly [compilationBrand]: true;
  readonly table: QualifiedDemandTable;
  readonly grammar: QualifiedDemandGrammar;
}
export type QualifiedDemandCompilationResult =
  | {
      readonly status: 'complete';
      readonly compilation: QualifiedDemandCompilation;
      readonly statistics: QualifiedDemandStatistics;
    }
  | {
      readonly status: 'unsupported' | 'incomplete';
      readonly reason: string;
      readonly statistics: QualifiedDemandStatistics;
    };
export interface QualifiedDemandOptions {
  readonly limits?: Partial<QualifiedDemandLimits>;
  readonly checkpoint?: () => boolean | void;
}
type MutableStats = {
  -readonly [K in keyof QualifiedDemandStatistics]: QualifiedDemandStatistics[K];
};
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const natural = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const portKey = (port: QualifiedRawPort) => JSON.stringify([port.instance, port.output]);
const prefixKey = (port: QualifiedPrefixPort) => JSON.stringify([port.occurrence, port.output]);
const roleKey = (role: QualifiedDependencyRole) => JSON.stringify([role.kind, role.kind === 'definition' ? role.object : role.role]);
const roleDescriptor = (role: QualifiedDependencyRole): QualifiedDependencyRole => {
  if (role.kind === 'definition') return { kind: role.kind, object: role.object };
  if (role.kind === 'math') return { kind: role.kind, role: role.role };
  return { kind: role.kind, role: role.role };
};
const compareRoles = (a: QualifiedDependencyRole, b: QualifiedDependencyRole) => {
  const order = { math: 0, explanation: 1, definition: 2 };
  if (a.kind !== b.kind) return order[a.kind] - order[b.kind];
  if (a.kind === 'math' && b.kind === 'math') return a.role - b.role;
  return compare(a.kind === 'definition' ? a.object : String(a.role), b.kind === 'definition' ? b.object : String(b.role));
};
const tables = new WeakMap<QualifiedDemandTable, QualifiedDemandInput>();
const compilations = new WeakSet<QualifiedDemandCompilation>();
class Stop extends Error {
  constructor(
    readonly status: 'unsupported' | 'incomplete',
    message: string,
  ) {
    super(message);
  }
}
function required(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Stop('unsupported', reason);
}
class Meter {
  readonly limits: QualifiedDemandLimits;
  readonly stats: MutableStats = {
    work: 0,
    bytes: 0,
    rawRules: 0,
    demands: 0,
    prefix: 0,
    atoms: 0,
    transitions: 0,
    variants: 0,
  };
  constructor(options: QualifiedDemandOptions) {
    const limits = { ...QUALIFIED_DEMAND_LIMITS, ...options.limits };
    for (const key of Object.keys(limits) as (keyof QualifiedDemandLimits)[])
      required(
        Object.hasOwn(QUALIFIED_DEMAND_LIMITS, key) && natural(limits[key]) && limits[key] <= QUALIFIED_DEMAND_LIMITS[key],
        'Invalid demand compiler limit',
      );
    this.limits = Object.freeze(limits);
    this.checkpoint = options.checkpoint;
  }
  private readonly checkpoint?: () => boolean | void;
  tick(n = 1): void {
    if (!natural(n) || n > this.limits.work - this.stats.work) throw new Stop('incomplete', 'demand:work');
    this.stats.work += n;
    try {
      if (this.checkpoint?.() === false) throw new Stop('incomplete', 'demand:interrupted');
    } catch (error) {
      if (error instanceof Stop) throw error;
      throw new Stop('incomplete', 'demand:checkpoint');
    }
  }
  reserve(n: number): void {
    if (!natural(n) || n > this.limits.bytes - this.stats.bytes) throw new Stop('incomplete', 'demand:bytes');
    this.stats.bytes += n;
  }
  count(key: 'atoms' | 'transitions' | 'variants'): void {
    if (this.stats[key] >= this.limits[key]) throw new Stop('incomplete', `demand:${key}`);
    this.stats[key]++;
    this.tick();
  }
  snapshot(): QualifiedDemandStatistics {
    return Object.freeze({ ...this.stats });
  }
}
function record(value: unknown, fields: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  required(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected a plain demand record');
  required(Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null, 'Foreign demand record prototype');
  const keys = Reflect.ownKeys(value);
  required(
    keys.every((key) => typeof key === 'string' && (fields.includes(key) || optional.includes(key))) &&
      fields.every((field) => keys.includes(field)),
    'Unknown or missing demand field',
  );
  const copy: Record<string, unknown> = {};
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(value, key)!;
    required(typeof key === 'string' && 'value' in field, 'Demand accessors are unsupported');
    copy[key] = field.value;
  }
  return copy;
}
function sequence(value: unknown, maximum: number, meter: Meter, reason: string): readonly unknown[] {
  required(Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype, 'Expected a plain demand array');
  if (value.length > maximum) throw new Stop('incomplete', reason);
  required(Reflect.ownKeys(value).length === value.length + 1, 'Sparse or extended demand array');
  meter.reserve(24 + 8 * value.length);
  const result: unknown[] = [];
  for (let index = 0; index < value.length; index++) {
    meter.tick();
    const item = Object.getOwnPropertyDescriptor(value, String(index));
    required(item && 'value' in item, 'Sparse demand array or accessor');
    result.push(item.value);
  }
  return result;
}
function string(value: unknown, meter: Meter): string {
  required(typeof value === 'string' && value.length > 0, 'Expected a nonempty exact demand string');
  meter.reserve(16 + value.length * 2);
  meter.tick();
  return value;
}
function strings(value: unknown, maximum: number, meter: Meter): readonly string[] {
  return Object.freeze(sequence(value, maximum, meter, 'demand:sequence').map((item) => string(item, meter)));
}
function unique(values: readonly string[], reason: string): void {
  required(new Set(values).size === values.length, reason);
}
function canonical(values: readonly string[]): readonly string[] {
  return Object.freeze([...new Set(values)].sort(compare));
}
function rawPort(value: unknown, meter: Meter): QualifiedRawPort {
  const data = record(value, ['instance', 'output']);
  required(natural(data.output), 'Invalid raw output index');
  return Object.freeze({
    instance: string(data.instance, meter),
    output: data.output,
  });
}
function pinPort(value: unknown, meter: Meter): QualifiedPrefixPort {
  const data = record(value, ['occurrence', 'output']);
  required(natural(data.output), 'Invalid prefix output index');
  return Object.freeze({
    occurrence: string(data.occurrence, meter),
    output: data.output,
  });
}
function context(value: unknown, meter: Meter): QualifiedDemandContext {
  const data = record(value, ['source', 'world', 'proof', 'declarations']);
  return Object.freeze({
    source: string(data.source, meter),
    world: string(data.world, meter),
    proof: string(data.proof, meter),
    declarations: string(data.declarations, meter),
  });
}
function channels(value: unknown, meter: Meter, definitions: boolean): readonly QualifiedDependencyChannel[] {
  const result = strings(value, 3, meter);
  required(
    result.every((item) => item === 'math' || item === 'explanation' || (definitions && item === 'definition')),
    'Unsupported dependency channel',
  );
  unique(result, 'Duplicate dependency channel');
  return Object.freeze([...result].sort(compare)) as readonly QualifiedDependencyChannel[];
}
function json(value: unknown, meter: Meter): string {
  // The copied input has bounded nesting; preflight escaping before allocating an identity.
  function size(item: unknown): number {
    meter.tick();
    if (typeof item === 'string') {
      let length = 2;
      for (let index = 0; index < item.length; index++) {
        if (index % 1024 === 0) meter.tick();
        const code = item.charCodeAt(index);
        length += code === 34 || code === 92 ? 2 : code < 32 || (code >= 0xd800 && code <= 0xdfff) ? 6 : 1;
      }
      return length;
    }
    if (typeof item === 'number' || typeof item === 'boolean') return String(item).length;
    if (item === undefined || item === null) return 4;
    if (Array.isArray(item)) return 2 + Math.max(0, item.length - 1) + item.reduce((total, child) => total + size(child), 0);
    const entries = Object.entries(item as Record<string, unknown>).filter(([, child]) => child !== undefined);
    return 2 + Math.max(0, entries.length - 1) + entries.reduce((total, [key, child]) => total + size(key) + 1 + size(child), 0);
  }
  meter.reserve(16 + 2 * size(value));
  return JSON.stringify(value);
}
function readInput(input: QualifiedDemandInput, meter: Meter): QualifiedDemandInput {
  const data = record(
    input,
    ['label', 'profile', 'metric', 'context', 'facts', 'rules', 'resources', 'demands', 'explanations', 'prefix', 'goal', 'depth'],
    ['mandatoryPins', 'definitions'],
  );
  required(
    data.profile === 'math-only-v1' || data.profile === 'explicit-explanation-v1' || data.profile === 'pinned-definition-v1',
    'Unsupported definition or introduction profile',
  );
  const definitionProfile = data.profile === 'pinned-definition-v1';
  required(data.metric === QUALIFIED_DEMAND_METRIC, 'Unsupported demand resource metric');
  required(natural(data.depth), 'Invalid demand depth');
  if (data.depth > meter.limits.depth) throw new Stop('incomplete', 'demand:depth');
  const frame = context(data.context, meter);
  const facts = [...strings(data.facts, meter.limits.rawFacts, meter)].sort(compare);
  unique(facts, 'Duplicate exact raw fact');
  const resources = sequence(data.resources, meter.limits.resources, meter, 'demand:resources')
    .map((item) => {
      const entry = record(item, ['id', 'weight']);
      required(entry.weight === 1, 'Only shared unit resource prices are supported');
      return Object.freeze({ id: string(entry.id, meter), weight: 1 });
    })
    .sort((a, b) => compare(a.id, b.id));
  unique(
    resources.map((item) => item.id),
    'Duplicate exact resource',
  );
  const rules = sequence(data.rules, meter.limits.rawRules, meter, 'demand:rawRules')
    .map((item) => {
      const entry = record(item, ['id', 'rule', 'revision', 'binding', 'metadata', 'hypotheses', 'outputs', 'introduces']);
      required(natural(entry.revision) && entry.revision > 0, 'Invalid raw rule revision');
      const introduces = strings(entry.introduces, meter.limits.roles, meter);
      required(
        definitionProfile ? introduces.length <= 1 : introduces.length === 0,
        'Introductions require one fixed owner in the definition profile',
      );
      const outputs = sequence(entry.outputs, meter.limits.roles, meter, 'demand:outputs').map((output) => {
        const port = record(output, ['fact', 'resources']);
        const footprint = [...strings(port.resources, meter.limits.resources, meter)].sort(compare);
        unique(footprint, 'Duplicate selected-port resource');
        return Object.freeze({
          fact: string(port.fact, meter),
          resources: Object.freeze(footprint),
        });
      });
      required(outputs.length > 0, 'A raw rule must retain its full nonempty output bundle');
      return Object.freeze({
        id: string(entry.id, meter),
        rule: string(entry.rule, meter),
        revision: entry.revision,
        binding: string(entry.binding, meter),
        metadata: string(entry.metadata, meter),
        hypotheses: strings(entry.hypotheses, meter.limits.roles, meter),
        outputs: Object.freeze(outputs),
        introduces,
      });
    })
    .sort((a, b) => compare(a.id, b.id));
  unique(
    rules.map((item) => item.id),
    'Duplicate exact raw rule',
  );
  meter.stats.rawRules = rules.length;
  const demands = sequence(data.demands, meter.limits.demands, meter, 'demand:demands')
    .map((item): QualifiedDemand => {
      const tag = record(item, ['id', 'kind'], ['ports', 'alternatives', 'channels', 'facts', 'port']);
      const id = string(tag.id, meter);
      switch (tag.kind) {
        case 'producer': {
          const entry = record(item, ['id', 'kind', 'ports']);
          const ports = sequence(entry.ports, meter.limits.alternatives, meter, 'demand:ports')
            .map((port) => rawPort(port, meter))
            .sort((a, b) => compare(portKey(a), portKey(b)));
          unique(ports.map(portKey), 'Duplicate producer port');
          return Object.freeze({
            id,
            kind: 'producer',
            ports: Object.freeze(ports),
          });
        }
        case 'contains': {
          const entry = record(item, ['id', 'kind', 'ports', 'channels']);
          const ports = sequence(entry.ports, meter.limits.alternatives, meter, 'demand:ports')
            .map((port) => rawPort(port, meter))
            .sort((a, b) => compare(portKey(a), portKey(b)));
          unique(ports.map(portKey), 'Duplicate anchor port');
          return Object.freeze({
            id,
            kind: 'contains',
            ports: Object.freeze(ports),
            channels: channels(entry.channels, meter, definitionProfile),
          });
        }
        case 'avoid': {
          const entry = record(item, ['id', 'kind', 'facts', 'channels']);
          const avoided = [...strings(entry.facts, meter.limits.rawFacts, meter)].sort(compare);
          unique(avoided, 'Duplicate avoided fact');
          return Object.freeze({
            id,
            kind: 'avoid',
            facts: Object.freeze(avoided),
            channels: channels(entry.channels, meter, definitionProfile),
          });
        }
        case 'path': {
          const entry = record(item, ['id', 'kind', 'alternatives']);
          const alternatives = sequence(entry.alternatives, meter.limits.alternatives, meter, 'demand:alternatives').map((alternative) => {
            const alt = record(alternative, ['port', 'roles']);
            const parsedRoles = sequence(alt.roles, meter.limits.roles, meter, 'demand:roles').map((role) => {
              const child = record(role, ['role', 'demands']);
              required(natural(child.role), 'Invalid path mathematical role');
              return Object.freeze({
                role: child.role,
                demands: canonical(strings(child.demands, meter.limits.demands, meter)),
              });
            });
            const perRole = new Map<number, Set<string>>();
            for (const role of parsedRoles) {
              const ids = perRole.get(role.role) ?? new Set<string>();
              for (const id of role.demands) {
                meter.tick();
                ids.add(id);
              }
              perRole.set(role.role, ids);
            }
            const roles = [...perRole]
              .map(([role, ids]) => Object.freeze({ role, demands: canonical([...ids]) }))
              .sort((a, b) => a.role - b.role);
            return Object.freeze({
              port: rawPort(alt.port, meter),
              roles: Object.freeze(roles),
            });
          });
          const keyed = alternatives.map((alternative) => ({ alternative, key: json(alternative, meter) }));
          keyed.sort((a, b) => {
            meter.tick(1 + Math.ceil(Math.min(a.key.length, b.key.length) / 1024));
            return compare(a.key, b.key);
          });
          return Object.freeze({
            id,
            kind: 'path',
            alternatives: Object.freeze(keyed.map((item) => item.alternative)),
          });
        }
        case 'pin': {
          const entry = record(item, ['id', 'kind', 'port']);
          return Object.freeze({
            id,
            kind: 'pin',
            port: pinPort(entry.port, meter),
          });
        }
        default:
          throw new Stop('unsupported', 'Unknown finite demand kind');
      }
    })
    .sort((a, b) => compare(a.id, b.id));
  unique(
    demands.map((item) => item.id),
    'Duplicate finite demand',
  );
  meter.stats.demands = demands.length;
  const explanations = sequence(data.explanations, meter.limits.alternatives, meter, 'demand:explanations')
    .map((item) => {
      const entry = record(item, ['port', 'alternatives']);
      const port = rawPort(entry.port, meter);
      const alternatives = sequence(entry.alternatives, meter.limits.alternatives, meter, 'demand:alternatives')
        .map((alternative): QualifiedExplanationTemplate => {
          const alt = record(alternative, ['id', 'port', 'dependencies']);
          const ownPort = rawPort(alt.port, meter);
          required(portKey(ownPort) === portKey(port), 'Explanation template belongs to a different raw port');
          const dependencies = sequence(alt.dependencies, meter.limits.roles, meter, 'demand:roles')
            .map((dependency) => {
              const child = record(dependency, ['kind', 'role', 'fact', 'demands']);
              required(child.kind === 'explanation', 'Definition dependencies require a separately admitted owner profile');
              return Object.freeze({
                kind: 'explanation' as const,
                role: string(child.role, meter),
                fact: string(child.fact, meter),
                demands: canonical(strings(child.demands, meter.limits.demands, meter)),
              });
            })
            .sort(compareRoles);
          unique(dependencies.map(roleKey), 'Duplicate explanation role');
          return Object.freeze({
            id: string(alt.id, meter),
            port: ownPort,
            dependencies: Object.freeze(dependencies),
          });
        })
        .sort((a, b) => compare(a.id, b.id));
      unique(
        alternatives.map((alt) => alt.id),
        'Duplicate explanation template identity',
      );
      return Object.freeze({ port, alternatives: Object.freeze(alternatives) });
    })
    .sort((a, b) => compare(portKey(a.port), portKey(b.port)));
  unique(
    explanations.map((entry) => portKey(entry.port)),
    'Duplicate explanation port table',
  );
  required(data.profile !== 'math-only-v1' || explanations.length === 0, 'Math-only profile cannot contain explanation templates');
  const mandatoryPins = sequence(data.mandatoryPins ?? [], meter.limits.prefix, meter, 'demand:mandatory-pins')
    .map((item) => {
      const entry = record(item, ['instance', 'occurrence']);
      return Object.freeze({ instance: string(entry.instance, meter), occurrence: string(entry.occurrence, meter) });
    })
    .sort((a, b) => compare(a.instance, b.instance));
  unique(
    mandatoryPins.map((entry) => entry.instance),
    'Duplicate mandatory owner instance',
  );
  unique(
    mandatoryPins.map((entry) => entry.occurrence),
    'Duplicate mandatory owner occurrence',
  );
  const definitions = sequence(data.definitions ?? [], meter.limits.rawRules, meter, 'demand:definitions')
    .map((item): QualifiedDefinitionTemplate => {
      const entry = record(item, ['instance', 'dependencies']);
      const dependencies = sequence(entry.dependencies, meter.limits.roles, meter, 'demand:definition-roles')
        .map((dependency): QualifiedDefinitionDependency => {
          const child = record(dependency, ['kind', 'object', 'fact', 'pin', 'demands']);
          required(child.kind === 'definition', 'Invalid definition dependency kind');
          return Object.freeze({
            kind: 'definition',
            object: string(child.object, meter),
            fact: string(child.fact, meter),
            pin: pinPort(child.pin, meter),
            demands: canonical(strings(child.demands, meter.limits.demands, meter)),
          });
        })
        .sort(compareRoles);
      unique(
        dependencies.map((child) => child.object),
        'Duplicate definition object at an instance',
      );
      return Object.freeze({ instance: string(entry.instance, meter), dependencies: Object.freeze(dependencies) });
    })
    .sort((a, b) => compare(a.instance, b.instance));
  unique(
    definitions.map((entry) => entry.instance),
    'Duplicate definition inventory instance',
  );
  required(definitionProfile || (mandatoryPins.length === 0 && definitions.length === 0), 'Fixed owners require the definition profile');
  const prefixData = record(data.prefix, ['context', 'occurrences', 'performed']);
  const prefixContext = context(prefixData.context, meter);
  required(JSON.stringify(frame) === JSON.stringify(prefixContext), 'Prefix source/world/profile context mismatch');
  const occurrences = sequence(prefixData.occurrences, meter.limits.prefix, meter, 'demand:prefix')
    .map((item): QualifiedPrefixOccurrence => {
      const entry = record(item, ['id', 'instance', 'fullOutputs', 'dependencies']);
      const dependencies = sequence(entry.dependencies, meter.limits.roles, meter, 'demand:roles')
        .map((dependency) => {
          const child = record(dependency, ['kind', 'port'], ['role', 'object']);
          const port = pinPort(child.port, meter);
          if (child.kind === 'math') {
            record(dependency, ['kind', 'role', 'port']);
            required(natural(child.role), 'Invalid prefix mathematical role');
            return Object.freeze({
              kind: 'math' as const,
              role: child.role,
              port,
            });
          }
          if (child.kind === 'definition') {
            record(dependency, ['kind', 'object', 'port']);
            required(definitionProfile, 'Definition prefix roles require the definition profile');
            return Object.freeze({ kind: 'definition' as const, object: string(child.object, meter), port });
          }
          record(dependency, ['kind', 'role', 'port']);
          required(child.kind === 'explanation' && data.profile !== 'math-only-v1', 'Unsupported prefix dependency class');
          return Object.freeze({
            kind: 'explanation' as const,
            role: string(child.role, meter),
            port,
          });
        })
        .sort(compareRoles);
      unique(dependencies.map(roleKey), 'Duplicate prefix dependency role');
      return Object.freeze({
        id: string(entry.id, meter),
        instance: string(entry.instance, meter),
        fullOutputs: strings(entry.fullOutputs, meter.limits.roles, meter),
        dependencies: Object.freeze(dependencies),
      });
    })
    .sort((a, b) => compare(a.id, b.id));
  unique(
    occurrences.map((node) => node.id),
    'Duplicate prefix occurrence',
  );
  meter.stats.prefix = occurrences.length;
  const performed = sequence(prefixData.performed, meter.limits.alternatives, meter, 'demand:performed')
    .map((item) => pinPort(item, meter))
    .sort((a, b) => compare(prefixKey(a), prefixKey(b)));
  unique(performed.map(prefixKey), 'Duplicate performed prefix port');
  const goalData = record(data.goal, ['fact', 'demands'], ['pin']);
  const goal = Object.freeze({
    fact: string(goalData.fact, meter),
    demands: canonical(strings(goalData.demands, meter.limits.demands, meter)),
    ...(goalData.pin === undefined ? {} : { pin: pinPort(goalData.pin, meter) }),
  });
  const view: QualifiedDemandInput = Object.freeze({
    label: string(data.label, meter),
    profile: data.profile,
    metric: QUALIFIED_DEMAND_METRIC,
    context: frame,
    facts: Object.freeze(facts),
    rules: Object.freeze(rules),
    resources: Object.freeze(resources),
    demands: Object.freeze(demands),
    explanations: Object.freeze(explanations),
    ...(definitionProfile ? { mandatoryPins: Object.freeze(mandatoryPins), definitions: Object.freeze(definitions) } : {}),
    prefix: Object.freeze({
      context: prefixContext,
      occurrences: Object.freeze(occurrences),
      performed: Object.freeze(performed),
    }),
    goal,
    depth: data.depth,
  });
  validateReferences(view, meter);
  return view;
}
function validateReferences(view: QualifiedDemandInput, meter: Meter): void {
  const facts = new Set(view.facts),
    resources = new Set(view.resources.map((item) => item.id));
  const rules = new Map(view.rules.map((rule) => [rule.id, rule])),
    demands = new Map(view.demands.map((demand) => [demand.id, demand]));
  const prefixes = new Map(view.prefix.occurrences.map((node) => [node.id, node]));
  const definitionProfile = view.profile === 'pinned-definition-v1',
    mandatoryPins = new Map((view.mandatoryPins ?? []).map((entry) => [entry.instance, entry.occurrence])),
    definitions = new Map((view.definitions ?? []).map((entry) => [entry.instance, entry.dependencies])),
    objectOwners = new Map<string, string>();
  const checkDemands = (ids: readonly string[]) =>
    ids.forEach((id) => {
      meter.tick();
      required(demands.has(id), 'Unknown finite demand reference');
    });
  const checkPort = (port: QualifiedRawPort) => {
    meter.tick();
    const rule = rules.get(port.instance);
    required(rule && port.output < rule.outputs.length, 'Unknown raw instance or output');
    return rule;
  };
  const checkPin = (port: QualifiedPrefixPort) => {
    meter.tick();
    const node = prefixes.get(port.occurrence);
    required(node && port.output < rules.get(node.instance)!.outputs.length, 'Unknown prefix occurrence or output');
    return node;
  };
  for (const rule of view.rules) {
    for (const fact of [...rule.hypotheses, ...rule.outputs.map((output) => output.fact)]) {
      meter.tick();
      required(facts.has(fact), 'Raw descriptor refers to an unknown exact fact');
    }
    for (const output of rule.outputs)
      for (const id of output.resources) {
        meter.tick();
        required(resources.has(id), 'Unknown selected-port resource');
      }
    required(
      rule.rule !== 'source.admit' || rule.outputs.every((output) => output.resources.length === 0),
      'Authenticated source admission must remain free',
    );
    if (rule.introduces.length) {
      required(
        definitionProfile && rule.introduces.length === 1 && mandatoryPins.has(rule.id),
        'Introducing instance lacks its fixed owner',
      );
      required(!objectOwners.has(rule.introduces[0]), 'Several raw instances introduce one object');
      objectOwners.set(rule.introduces[0], mandatoryPins.get(rule.id)!);
    } else required(!mandatoryPins.has(rule.id), 'A nonintroducing instance cannot have a mandatory owner');
  }
  for (const [instance, occurrence] of mandatoryPins) {
    meter.tick();
    required(
      rules.has(instance) && prefixes.get(occurrence)?.instance === instance,
      'Mandatory owner has a foreign instance or occurrence',
    );
  }
  for (const node of view.prefix.occurrences) {
    const rule = rules.get(node.instance);
    required(rule, 'Unknown prefix raw instance');
    required(
      !rule.introduces.length || mandatoryPins.get(rule.id) === node.id,
      'A constructor pool occurrence is not its unique fixed owner',
    );
    required(
      node.fullOutputs.length === rule.outputs.length && node.fullOutputs.every((fact, index) => fact === rule.outputs[index].fact),
      'Prefix full output bundle mismatch',
    );
    const math = node.dependencies.filter((child) => child.kind === 'math');
    required(
      math.length === rule.hypotheses.length && math.every((child, index) => child.role === index),
      'Prefix mathematical role list mismatch',
    );
  }
  for (const [instance, dependencies] of definitions) {
    const rule = rules.get(instance);
    required(rule, 'Definition inventory names an unknown instance');
    for (const child of dependencies) {
      meter.tick();
      const owner = checkPin(child.pin),
        ownerRule = rules.get(owner.instance)!;
      required(
        objectOwners.get(child.object) === owner.id && ownerRule.introduces.length === 1 && ownerRule.introduces[0] === child.object,
        'Definition token does not target its exact registered owner',
      );
      required(
        ownerRule.outputs[child.pin.output].fact === child.fact && facts.has(child.fact),
        'Definition token has the wrong exact output',
      );
      required(!rule.introduces.includes(child.object), 'An introduction cannot depend on its own definition');
      checkDemands(child.demands);
    }
  }
  for (const node of view.prefix.occurrences)
    for (const child of node.dependencies) {
      const target = checkPin(child.port);
      if (child.kind === 'math')
        required(
          rules.get(target.instance)!.outputs[child.port.output].fact === rules.get(node.instance)!.hypotheses[child.role],
          'Prefix mathematical premise mismatch',
        );
    }
  for (const node of view.prefix.occurrences) {
    const actual = node.dependencies.filter((child) => child.kind === 'definition'),
      expected = definitions.get(node.instance) ?? [];
    required(
      actual.length === expected.length &&
        expected.every((child, index) => {
          meter.tick();
          const found = actual[index];
          return found.kind === 'definition' && found.object === child.object && prefixKey(found.port) === prefixKey(child.pin);
        }),
      'Sealed pool has a changed or missing mandatory definition dependency',
    );
  }
  const active = new Set<string>(),
    visited = new Set<string>(),
    visiting = new Set<string>();
  function visitNode(id: string, height: number): void {
    meter.tick();
    if (height > meter.limits.depth) throw new Stop('incomplete', 'demand:prefix-depth');
    const node = prefixes.get(id)!;
    required(!visiting.has(node.id), 'Cyclic sealed prefix');
    if (visited.has(node.id)) return;
    visiting.add(node.id);
    for (const child of node.dependencies) visit(child.port, height + 1);
    visiting.delete(node.id);
    visited.add(node.id);
  }
  function visit(port: QualifiedPrefixPort, height: number): void {
    const node = checkPin(port);
    active.add(prefixKey(port));
    visitNode(node.id, height);
  }
  for (const port of view.prefix.performed) visit(port, 1);
  if (definitionProfile) for (const occurrence of mandatoryPins.values()) visitNode(occurrence, 1);
  required(visited.size === prefixes.size, 'Sealed pool contains an occurrence outside performed and fixed-owner closures');
  for (const demand of view.demands) {
    if (demand.kind === 'producer' || demand.kind === 'contains') demand.ports.forEach(checkPort);
    if (demand.kind === 'avoid')
      demand.facts.forEach((fact) => {
        meter.tick();
        required(facts.has(fact), 'Avoid refers to an unknown exact fact');
      });
    if (demand.kind === 'path')
      for (const alternative of demand.alternatives) {
        const rule = checkPort(alternative.port);
        for (const role of alternative.roles) {
          meter.tick();
          required(role.role < rule.hypotheses.length, 'Path names an absent mathematical role');
          checkDemands(role.demands);
        }
      }
    if (demand.kind === 'pin') {
      checkPin(demand.port);
      required(definitionProfile || active.has(prefixKey(demand.port)), 'Pin refers to an inactive raw cooutput');
    }
  }
  for (const entry of view.explanations) {
    checkPort(entry.port);
    for (const alternative of entry.alternatives)
      for (const child of alternative.dependencies) {
        meter.tick();
        required(facts.has(child.fact), 'Unknown explanation support fact');
        checkDemands(child.demands);
      }
  }
  required(facts.has(view.goal.fact), 'Unknown final goal fact');
  checkDemands(view.goal.demands);
  if (view.goal.pin) {
    const node = checkPin(view.goal.pin);
    required(
      (definitionProfile || active.has(prefixKey(view.goal.pin))) &&
        rules.get(node.instance)!.outputs[view.goal.pin.output].fact === view.goal.fact,
      'Goal pin has the wrong active raw fact',
    );
  }
  // Each active prefix port retains one registered complete dependency schema.
  const explanationMap = new Map(view.explanations.map((entry) => [portKey(entry.port), entry.alternatives]));
  for (const key of active) {
    const [id, output] = JSON.parse(key) as [string, number],
      node = prefixes.get(id)!;
    const alternatives = explanationMap.get(portKey({ instance: node.instance, output }));
    const actual = node.dependencies.filter((child) => child.kind === 'explanation');
    required(
      (alternatives ?? [{ dependencies: [] }]).some((alternative) => {
        meter.tick();
        return (
          alternative.dependencies.length === actual.length &&
          alternative.dependencies.every((child, index) => {
            meter.tick();
            return (
              child.role === actual[index].role &&
              child.fact === rules.get(prefixes.get(actual[index].port.occurrence)!.instance)!.outputs[actual[index].port.output].fact
            );
          })
        );
      }),
      'Prefix explanation wiring has no registered complete template',
    );
  }
}
type DraftChild = QualifiedDependencyRole & {
  readonly raw: string;
  readonly demands: readonly string[];
  readonly pin?: QualifiedPrefixPort;
};
function addDemands(children: readonly DraftChild[], index: number, demands: readonly string[]): readonly DraftChild[] {
  return children.map((child, own) => (own === index ? { ...child, demands: canonical([...child.demands, ...demands]) } : child));
}
/** The view is immutable and owned; copied handles are rejected. It confers no source authority. */
export function inspectQualifiedDemandTable(table: QualifiedDemandTable): QualifiedDemandInput | undefined {
  return tables.get(table);
}
export function inspectQualifiedDemandCompilation(compilation: QualifiedDemandCompilation): QualifiedDemandGrammar | undefined {
  return compilations.has(compilation) ? compilation.grammar : undefined;
}
/** Compile every reachable finite variant, or return an explicit operational cutoff without a partial grammar. */
export function compileQualifiedDemand(
  input: QualifiedDemandInput,
  options: QualifiedDemandOptions = {},
): QualifiedDemandCompilationResult {
  let meter: Meter | undefined;
  try {
    meter = new Meter(options);
    const view = readInput(input, meter),
      identity = json(view, meter);
    const table = Object.freeze({ identity }) as QualifiedDemandTable;
    tables.set(table, view);
    const rules = new Map(view.rules.map((rule) => [rule.id, rule])),
      demands = new Map(view.demands.map((demand) => [demand.id, demand]));
    const prefixes = new Map(view.prefix.occurrences.map((node) => [node.id, node]));
    const explanations = new Map(view.explanations.map((entry) => [portKey(entry.port), entry.alternatives]));
    const mandatoryPins = new Map((view.mandatoryPins ?? []).map((entry) => [entry.instance, entry.occurrence])),
      definitions = new Map((view.definitions ?? []).map((entry) => [entry.instance, entry.dependencies]));
    const producerSets = new Map<string, ReadonlySet<string>>(),
      avoidedSets = new Map<string, ReadonlySet<string>>();
    const paths = new Map<string, ReadonlyMap<string, readonly Extract<QualifiedDemand, { kind: 'path' }>['alternatives'][number][]>>();
    for (const demand of view.demands) {
      meter.tick();
      if (demand.kind === 'producer' || demand.kind === 'contains') {
        producerSets.set(
          demand.id,
          new Set(
            demand.ports.map((port) => {
              meter!.tick();
              return portKey(port);
            }),
          ),
        );
        meter.reserve(64 * demand.ports.length);
      } else if (demand.kind === 'avoid') avoidedSets.set(demand.id, new Set(demand.facts));
      else if (demand.kind === 'path') {
        const index = new Map<string, Extract<QualifiedDemand, { kind: 'path' }>['alternatives'][number][]>();
        for (const alternative of demand.alternatives) {
          meter.tick();
          const key = portKey(alternative.port),
            entries = index.get(key) ?? [];
          entries.push(alternative);
          index.set(key, entries);
        }
        paths.set(demand.id, index);
        meter.reserve(64 * demand.alternatives.length);
      }
    }
    const byFact = new Map<string, QualifiedRawPort[]>();
    for (const rule of view.rules)
      for (let output = 0; output < rule.outputs.length; output++) {
        meter.tick();
        const fact = rule.outputs[output].fact,
          ports = byFact.get(fact) ?? [];
        ports.push(Object.freeze({ instance: rule.id, output }));
        byFact.set(fact, ports);
      }
    const atoms = new Map<string, QualifiedDemandAtom>(),
      queue: QualifiedDemandAtom[] = [],
      transitions = new Map<string, QualifiedDemandTransition>();
    const intern = (raw: string, ids: readonly string[], pin?: QualifiedPrefixPort): string => {
      const conjuncts = canonical(ids),
        id = json([raw, conjuncts, pin ?? null], meter!);
      if (!atoms.has(id)) {
        meter!.count('atoms');
        meter!.reserve(96 + 8 * conjuncts.length);
        const atom: QualifiedDemandAtom = Object.freeze({
          id,
          raw,
          demands: conjuncts,
          ...(pin ? { pin } : {}),
        });
        atoms.set(id, atom);
        queue.push(atom);
      }
      return id;
    };
    const roots = [intern(view.goal.fact, view.goal.demands, view.goal.pin)];
    for (const pin of view.prefix.performed)
      roots.push(intern(rules.get(prefixes.get(pin.occurrence)!.instance)!.outputs[pin.output].fact, [], pin));
    for (let next = 0; next < queue.length; next++) {
      meter.tick();
      const atom = queue[next];
      let selectedPin = atom.pin,
        conflict = false;
      for (const id of atom.demands) {
        const demand = demands.get(id)!;
        if (demand.kind === 'pin') {
          if (selectedPin && prefixKey(selectedPin) !== prefixKey(demand.port)) conflict = true;
          else selectedPin = demand.port;
        }
      }
      if (conflict) continue;
      const explicitPrefix = selectedPin ? prefixes.get(selectedPin.occurrence)! : undefined;
      const candidates = selectedPin ? [{ instance: explicitPrefix!.instance, output: selectedPin.output }] : (byFact.get(atom.raw) ?? []);
      for (const port of candidates) {
        meter.tick();
        const rule = rules.get(port.instance)!;
        if (rule.outputs[port.output].fact !== atom.raw) continue;
        const owner = mandatoryPins.get(port.instance),
          forcedPin = owner ? Object.freeze({ occurrence: owner, output: port.output }) : undefined;
        if (forcedPin && selectedPin && prefixKey(forcedPin) !== prefixKey(selectedPin)) continue;
        const effectivePin = forcedPin ?? selectedPin,
          pinned = effectivePin ? prefixes.get(effectivePin.occurrence)! : undefined;
        const defaultTemplate: QualifiedExplanationTemplate = {
          id: '[]',
          port,
          dependencies: [],
        };
        const alternatives = explanations.get(portKey(port)) ?? [defaultTemplate];
        for (const template of alternatives) {
          meter.tick();
          let children: readonly DraftChild[] = [
            ...rule.hypotheses.map((raw, role): DraftChild => ({
              kind: 'math',
              role,
              raw,
              demands: [],
            })),
            ...template.dependencies.map((child): DraftChild => ({
              kind: 'explanation',
              role: child.role,
              raw: child.fact,
              demands: child.demands,
            })),
            ...(definitions.get(port.instance) ?? []).map((child): DraftChild => ({
              kind: 'definition',
              object: child.object,
              raw: child.fact,
              demands: child.demands,
              pin: child.pin,
            })),
          ];
          if (pinned) {
            if (
              pinned.dependencies.length !== children.length ||
              pinned.dependencies.some(
                (child, index) =>
                  roleKey(child) !== roleKey(children[index]) ||
                  rules.get(prefixes.get(child.port.occurrence)!.instance)!.outputs[child.port.output].fact !== children[index].raw ||
                  (children[index].pin !== undefined && prefixKey(children[index].pin!) !== prefixKey(child.port)),
              )
            )
              continue;
            children = children.map((child, index) => ({
              ...child,
              pin: pinned.dependencies[index].port,
            }));
          }
          let variants: readonly (readonly DraftChild[])[] = [children];
          for (const id of atom.demands) {
            meter.tick();
            const demand = demands.get(id)!;
            const expanded: (readonly DraftChild[])[] = [];
            const add = (variant: readonly DraftChild[]) => {
              meter!.count('variants');
              meter!.reserve(24 + 32 * variant.length);
              expanded.push(variant);
            };
            if (demand.kind === 'pin') {
              if (effectivePin && prefixKey(effectivePin) === prefixKey(demand.port)) for (const variant of variants) add(variant);
            } else if (demand.kind === 'producer') {
              if (producerSets.get(id)!.has(portKey(port))) for (const variant of variants) add(variant);
            } else if (demand.kind === 'path') {
              for (const alternative of paths.get(id)!.get(portKey(port)) ?? [])
                for (const variant of variants) {
                  meter.tick();
                  let updated = variant;
                  for (const obligation of alternative.roles) updated = addDemands(updated, obligation.role, obligation.demands);
                  add(updated);
                }
            } else if (demand.kind === 'avoid') {
              if (!avoidedSets.get(id)!.has(atom.raw))
                for (const variant of variants)
                  add(
                    variant.map((child) => {
                      meter!.tick();
                      return demand.channels.includes(child.kind)
                        ? {
                            ...child,
                            demands: canonical([...child.demands, id]),
                          }
                        : child;
                    }),
                  );
            } else if (producerSets.get(id)!.has(portKey(port))) {
              for (const variant of variants) add(variant);
            } else {
              for (const variant of variants)
                for (let index = 0; index < variant.length; index++) {
                  meter.tick();
                  if (demand.channels.includes(variant[index].kind)) add(addDemands(variant, index, [id]));
                }
            }
            variants = expanded;
            if (!variants.length) break;
          }
          for (const variant of variants) {
            meter.tick();
            const dependencies = Object.freeze(
              variant.map(
                (child) =>
                  Object.freeze({
                    ...roleDescriptor(child),
                    atom: intern(child.raw, child.demands, child.pin),
                  }) as QualifiedDependencyRole & { readonly atom: string },
              ),
            );
            const transitionId = json([port, template.id, dependencies, atom.id, effectivePin ?? null], meter);
            if (transitions.has(transitionId)) continue;
            meter.count('transitions');
            meter.reserve(128 + 40 * dependencies.length);
            transitions.set(
              transitionId,
              Object.freeze({
                id: transitionId,
                raw: Object.freeze({ ...port }),
                template: template.id,
                dependencies,
                output: atom.id,
                resources: rule.outputs[port.output].resources,
                ...(effectivePin ? { pin: effectivePin } : {}),
              }),
            );
          }
        }
      }
    }
    const grammar: QualifiedDemandGrammar = Object.freeze({
      identity,
      profile: 'qualified-prefix-forest-v1',
      objectiveScope: 'performed-prefix-union-completion',
      metric: QUALIFIED_DEMAND_METRIC,
      context: view.context,
      depth: view.depth,
      atoms: Object.freeze([...atoms.values()].sort((a, b) => compare(a.id, b.id))),
      transitions: Object.freeze([...transitions.values()].sort((a, b) => compare(a.id, b.id))),
      roots: Object.freeze(roots),
      resources: view.resources,
    });
    const compilation = Object.freeze({
      table,
      grammar,
    }) as QualifiedDemandCompilation;
    compilations.add(compilation);
    return Object.freeze({
      status: 'complete',
      compilation,
      statistics: meter.snapshot(),
    });
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return Object.freeze({
      status: error.status,
      reason: error.message,
      statistics:
        meter?.snapshot() ??
        Object.freeze({
          work: 0,
          bytes: 0,
          rawRules: 0,
          demands: 0,
          prefix: 0,
          atoms: 0,
          transitions: 0,
          variants: 0,
        }),
    });
  }
}

export interface QualifiedResourceInputOptions extends QualifiedDemandOptions {
  /** Source acquisition coverage is independent of completed finite demand expansion. */
  readonly generationCoverage?: 'complete' | 'prefix' | 'unknown';
}
export type QualifiedResourceInputResult =
  | { readonly status: 'complete'; readonly input: ResourceClosureSharedInput; readonly statistics: QualifiedDemandStatistics }
  | { readonly status: 'unsupported' | 'incomplete'; readonly reason: string; readonly statistics: QualifiedDemandStatistics };

/** Flatten only the logical dependency roles; retain their exact classes and source mapping in metadata. */
export function qualifiedDemandResourceInput(
  compilation: QualifiedDemandCompilation,
  options: QualifiedResourceInputOptions = {},
): QualifiedResourceInputResult {
  let meter: Meter | undefined;
  try {
    meter = new Meter(options);
    const grammar = inspectQualifiedDemandCompilation(compilation);
    required(grammar, 'Foreign qualified compilation handle');
    const view = inspectQualifiedDemandTable(compilation.table)!;
    const generationCoverage = options.generationCoverage ?? 'unknown';
    required(['complete', 'prefix', 'unknown'].includes(generationCoverage), 'Unknown source acquisition coverage');
    const dimensions = {
      instances: grammar.transitions.length,
      atoms: grammar.atoms.length,
      resources: grammar.resources.length,
      outputs: grammar.transitions.length,
      roles: grammar.transitions.reduce((total, transition) => {
        meter!.tick();
        return total + transition.dependencies.length;
      }, 0),
      depth: grammar.depth,
    };
    for (const key of Object.keys(dimensions) as (keyof typeof dimensions)[]) {
      meter.tick();
      if (dimensions[key] > RESOURCE_CLOSURE_LIMITS[key]) throw new Stop('incomplete', `demand:backend-${key}`);
    }
    const localCaps = [
      [dimensions.instances, meter.limits.transitions, 'transitions'],
      [dimensions.atoms, meter.limits.atoms, 'atoms'],
      [dimensions.resources, meter.limits.resources, 'resources'],
      [dimensions.roles, meter.limits.roles, 'roles'],
      [dimensions.depth, meter.limits.depth, 'depth'],
      [view.rules.length, meter.limits.rawRules, 'rawRules'],
    ] as const;
    for (const [count, cap, name] of localCaps) if (count > cap) throw new Stop('incomplete', `demand:adapter-${name}`);
    if (grammar.roots.length > Math.min(RESOURCE_CLOSURE_LIMITS.atoms, meter.limits.atoms))
      throw new Stop('incomplete', 'demand:backend-roots');
    meter.stats.atoms = grammar.atoms.length;
    meter.stats.transitions = grammar.transitions.length;
    meter.stats.rawRules = view.rules.length;
    meter.stats.demands = view.demands.length;
    meter.stats.prefix = view.prefix.occurrences.length;
    const raw = new Map(view.rules.map((rule) => [rule.id, rule]));
    const instances = grammar.transitions.map((transition) => {
      meter!.tick();
      meter!.reserve(160 + 16 * transition.dependencies.length);
      const original = raw.get(transition.raw.instance)!;
      return Object.freeze({
        id: transition.id,
        rule: original.rule,
        revision: original.revision,
        binding: original.binding,
        metadata: json(
          {
            raw: transition.raw,
            originalMetadata: original.metadata,
            template: transition.template,
            dependencies: transition.dependencies,
            pin: transition.pin ?? null,
          },
          meter!,
        ),
        hypotheses: Object.freeze(transition.dependencies.map((dependency) => dependency.atom)),
        outputs: Object.freeze([transition.output]),
        core: transition.resources,
        ports: Object.freeze([Object.freeze([] as string[])]),
        introduces: Object.freeze([] as string[]),
      });
    });
    const weights: Record<string, number> = Object.create(null);
    for (const resource of grammar.resources) {
      meter.tick();
      weights[resource.id] = resource.weight;
    }
    const input: ResourceClosureSharedInput = Object.freeze({
      label: view.label,
      profile: RESOURCE_CLOSURE_SHARED_PROFILE,
      metric: RESOURCE_CLOSURE_SHARED_METRIC,
      goalContract: 'finite-typed-roots',
      context: Object.freeze({
        source: json({ source: view.context.source, world: view.context.world }, meter),
        proof: json({ proof: view.context.proof, qualifiedGrammar: grammar.identity, objectiveScope: grammar.objectiveScope }, meter),
        declarations: view.context.declarations,
        generationCoverage,
      }),
      atoms: Object.freeze(grammar.atoms.map((atom) => atom.id)),
      instances: Object.freeze(instances),
      roots: grammar.roots,
      weights: Object.freeze(weights),
      depth: grammar.depth,
      occurrenceLimit: grammar.transitions.length,
    });
    return Object.freeze({ status: 'complete', input, statistics: meter.snapshot() });
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    return Object.freeze({
      status: error.status,
      reason: error.message,
      statistics:
        meter?.snapshot() ??
        Object.freeze({ work: 0, bytes: 0, rawRules: 0, demands: 0, prefix: 0, atoms: 0, transitions: 0, variants: 0 }),
    });
  }
}
