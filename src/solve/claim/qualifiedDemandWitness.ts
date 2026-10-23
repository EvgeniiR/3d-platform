import {
  inspectQualifiedDemandCompilation,
  inspectQualifiedDemandTable,
  type QualifiedDemandCompilation,
  type QualifiedDemandContext,
  type QualifiedDemandTable,
  type QualifiedDependencyRole,
  type QualifiedPrefixPort,
  type QualifiedRawPort,
} from './qualifiedDemand';

export const QUALIFIED_WITNESS_LIMITS = Object.freeze({
  occurrences: 16384,
  roles: 65536,
  checks: 65536,
  work: 4_000_000,
  bytes: 16 * 1024 * 1024,
});
export type QualifiedWitnessLimits = {
  readonly [K in keyof typeof QUALIFIED_WITNESS_LIMITS]: number;
};
export interface QualifiedConcretePort {
  readonly occurrence: string;
  readonly output: number;
}
export interface QualifiedConcreteOccurrence {
  readonly id: string;
  readonly instance: string;
  readonly dependencies: readonly (QualifiedDependencyRole & {
    readonly port: QualifiedConcretePort;
  })[];
  readonly prefix?: string;
}
export interface QualifiedConcreteWitness {
  readonly identity: string;
  readonly root: QualifiedConcretePort;
  readonly occurrences: readonly QualifiedConcreteOccurrence[];
}
type ConcreteDependency = QualifiedConcreteOccurrence['dependencies'][number];
interface QualifiedWitnessCheck {
  readonly port: QualifiedConcretePort;
  readonly demands: readonly string[];
  readonly pin?: QualifiedPrefixPort;
}
export interface QualifiedWitnessOptions {
  readonly limits?: Partial<QualifiedWitnessLimits>;
  readonly checkpoint?: () => boolean | void;
  readonly affordableResources?: readonly string[];
  readonly checks?: readonly QualifiedWitnessCheck[];
}
interface QualifiedWitnessStatistics {
  readonly work: number;
  readonly bytes: number;
  readonly occurrences: number;
  readonly roles: number;
  readonly checks: number;
}
export interface QualifiedWitnessWork {
  readonly resources: readonly string[];
  readonly cost: number;
  readonly depth: number;
}
export interface QualifiedWitnessAnalysis {
  readonly context: QualifiedDemandContext;
  readonly finalProof: QualifiedWitnessWork;
  readonly performedPrefix: QualifiedWitnessWork;
  readonly total: QualifiedWitnessWork;
  readonly additionalCost: number;
}
export type QualifiedWitnessResult =
  | {
      readonly status: 'accepted';
      readonly witness: QualifiedConcreteWitness;
      readonly analysis: QualifiedWitnessAnalysis;
      readonly statistics: QualifiedWitnessStatistics;
    }
  | {
      readonly status: 'rejected' | 'unsupported' | 'incomplete';
      readonly reason: string;
      readonly statistics: QualifiedWitnessStatistics;
    };

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const natural = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const portKey = (port: QualifiedConcretePort | QualifiedPrefixPort) => JSON.stringify([port.occurrence, port.output]);
const rawKey = (port: QualifiedRawPort) => JSON.stringify([port.instance, port.output]);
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
class WitnessStop extends Error {
  constructor(
    readonly status: 'rejected' | 'unsupported' | 'incomplete',
    message: string,
  ) {
    super(message);
  }
}
function requireWitness(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new WitnessStop('rejected', reason);
}
class WitnessMeter {
  readonly limits: QualifiedWitnessLimits;
  readonly stats = { work: 0, bytes: 0, occurrences: 0, roles: 0, checks: 0 };
  constructor(readonly options: QualifiedWitnessOptions) {
    const limits = { ...QUALIFIED_WITNESS_LIMITS, ...options.limits };
    for (const key of Object.keys(limits) as (keyof QualifiedWitnessLimits)[])
      if (!Object.hasOwn(QUALIFIED_WITNESS_LIMITS, key) || !natural(limits[key]) || limits[key] > QUALIFIED_WITNESS_LIMITS[key])
        throw new WitnessStop('unsupported', 'Invalid witness limit');
    this.limits = Object.freeze(limits);
  }
  tick(n = 1): void {
    if (!natural(n) || n > this.limits.work - this.stats.work) throw new WitnessStop('incomplete', 'witness:work');
    this.stats.work += n;
    try {
      if (this.options.checkpoint?.() === false) throw new WitnessStop('incomplete', 'witness:interrupted');
    } catch (error) {
      if (error instanceof WitnessStop) throw error;
      throw new WitnessStop('incomplete', 'witness:checkpoint');
    }
  }
  reserve(n: number): void {
    if (!natural(n) || n > this.limits.bytes - this.stats.bytes) throw new WitnessStop('incomplete', 'witness:bytes');
    this.stats.bytes += n;
  }
  snapshot(): QualifiedWitnessStatistics {
    return Object.freeze({ ...this.stats });
  }
}
function dataRecord(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  requireWitness(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected a plain witness record');
  requireWitness(
    Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null,
    'Foreign witness record prototype',
  );
  const keys = Reflect.ownKeys(value);
  requireWitness(
    keys.every((key) => typeof key === 'string' && (required.includes(key) || optional.includes(key))) &&
      required.every((key) => keys.includes(key)),
    'Unknown or missing witness field',
  );
  const result: Record<string, unknown> = {};
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(value, key)!;
    requireWitness(typeof key === 'string' && 'value' in field, 'Witness accessors are unsupported');
    result[key] = field.value;
  }
  return result;
}
function list(value: unknown, limit: number, meter: WitnessMeter, reason: string): readonly unknown[] {
  requireWitness(Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype, 'Expected a plain witness array');
  if (value.length > limit) throw new WitnessStop('incomplete', reason);
  requireWitness(Reflect.ownKeys(value).length === value.length + 1, 'Sparse or extended witness array');
  meter.reserve(24 + 8 * value.length);
  const result: unknown[] = [];
  for (let index = 0; index < value.length; index++) {
    meter.tick();
    const field = Object.getOwnPropertyDescriptor(value, String(index));
    requireWitness(field && 'value' in field, 'Sparse witness array or accessor');
    result.push(field.value);
  }
  return result;
}
function text(value: unknown, meter: WitnessMeter): string {
  requireWitness(typeof value === 'string' && value.length > 0, 'Expected a nonempty exact witness string');
  meter.reserve(16 + 2 * value.length);
  meter.tick();
  return value;
}
function concretePort(value: unknown, meter: WitnessMeter): QualifiedConcretePort {
  const port = dataRecord(value, ['occurrence', 'output']);
  requireWitness(natural(port.output), 'Invalid concrete output index');
  return Object.freeze({
    occurrence: text(port.occurrence, meter),
    output: port.output,
  });
}
function readWitness(value: QualifiedConcreteWitness, meter: WitnessMeter): QualifiedConcreteWitness {
  const data = dataRecord(value, ['identity', 'root', 'occurrences']);
  const occurrences = list(data.occurrences, meter.limits.occurrences, meter, 'witness:occurrences')
    .map((item): QualifiedConcreteOccurrence => {
      const entry = dataRecord(item, ['id', 'instance', 'dependencies'], ['prefix']);
      const dependencies = list(entry.dependencies, meter.limits.roles, meter, 'witness:roles')
        .map((dependency) => {
          const child = dataRecord(dependency, ['kind', 'port'], ['role', 'object']);
          const port = concretePort(child.port, meter);
          if (child.kind === 'math') {
            dataRecord(dependency, ['kind', 'role', 'port']);
            requireWitness(natural(child.role), 'Invalid mathematical witness role');
            return Object.freeze({
              kind: 'math' as const,
              role: child.role,
              port,
            });
          }
          if (child.kind === 'definition') {
            dataRecord(dependency, ['kind', 'object', 'port']);
            return Object.freeze({ kind: 'definition' as const, object: text(child.object, meter), port });
          }
          dataRecord(dependency, ['kind', 'role', 'port']);
          requireWitness(child.kind === 'explanation', 'Unsupported concrete dependency class');
          return Object.freeze({
            kind: 'explanation' as const,
            role: text(child.role, meter),
            port,
          });
        })
        .sort(compareRoles);
      meter.stats.roles += dependencies.length;
      if (meter.stats.roles > meter.limits.roles) throw new WitnessStop('incomplete', 'witness:roles');
      requireWitness(new Set(dependencies.map(roleKey)).size === dependencies.length, 'Duplicate concrete dependency role');
      return Object.freeze({
        id: text(entry.id, meter),
        instance: text(entry.instance, meter),
        dependencies: Object.freeze(dependencies),
        ...(entry.prefix === undefined ? {} : { prefix: text(entry.prefix, meter) }),
      });
    })
    .sort((a, b) => compare(a.id, b.id));
  meter.stats.occurrences = occurrences.length;
  requireWitness(new Set(occurrences.map((node) => node.id)).size === occurrences.length, 'Duplicate concrete occurrence identity');
  return Object.freeze({
    identity: text(data.identity, meter),
    root: concretePort(data.root, meter),
    occurrences: Object.freeze(occurrences),
  });
}
function readChecks(value: readonly QualifiedWitnessCheck[] | undefined, meter: WitnessMeter): readonly QualifiedWitnessCheck[] {
  return Object.freeze(
    list(value ?? [], meter.limits.checks, meter, 'witness:checks').map((item) => {
      const entry = dataRecord(item, ['port', 'demands'], ['pin']);
      const demands = Object.freeze(
        [...new Set(list(entry.demands, meter.limits.checks, meter, 'witness:checks').map((id) => text(id, meter)))].sort(compare),
      );
      return Object.freeze({
        port: concretePort(entry.port, meter),
        demands,
        ...(entry.pin === undefined ? {} : { pin: concretePort(entry.pin, meter) }),
      });
    }),
  );
}

/** Direct predicates on the concrete DAG, independent of emitted typed transitions or compiler transfer functions. */
export function monitorQualifiedDemandWitness(
  table: QualifiedDemandTable,
  input: QualifiedConcreteWitness,
  options: QualifiedWitnessOptions = {},
): QualifiedWitnessResult {
  let meter: WitnessMeter | undefined;
  try {
    meter = new WitnessMeter(options);
    const view = inspectQualifiedDemandTable(table);
    if (!view) throw new WitnessStop('unsupported', 'Foreign qualified table handle');
    const witness = readWitness(input, meter),
      checks = readChecks(options.checks, meter);
    requireWitness(witness.identity === table.identity, 'Concrete witness source/world/domain mismatch');
    const nodes = new Map(witness.occurrences.map((node) => [node.id, node])),
      raw = new Map(view.rules.map((rule) => [rule.id, rule]));
    const states = new Map(view.demands.map((demand) => [demand.id, demand])),
      templates = new Map(view.explanations.map((entry) => [rawKey(entry.port), entry.alternatives]));
    const prefixNodes = new Map(view.prefix.occurrences.map((node) => [node.id, node])),
      pinned = new Map<string, string>();
    const definitionProfile = view.profile === 'pinned-definition-v1',
      mandatoryPins = new Map((view.mandatoryPins ?? []).map((entry) => [entry.instance, entry.occurrence])),
      definitions = new Map((view.definitions ?? []).map((entry) => [entry.instance, entry.dependencies]));
    const mathematicalRoles = new Map<string, readonly Extract<ConcreteDependency, { kind: 'math' }>[]>(),
      explanationRoles = new Map<string, readonly Extract<ConcreteDependency, { kind: 'explanation' }>[]>(),
      definitionRoles = new Map<string, readonly Extract<ConcreteDependency, { kind: 'definition' }>[]>();
    const getPort = (port: QualifiedConcretePort) => {
      meter!.tick();
      const node = nodes.get(port.occurrence),
        rule = node && raw.get(node.instance);
      requireWitness(node && rule && port.output < rule.outputs.length, 'Unknown concrete occurrence/raw instance/output');
      return { node, rule, fact: rule.outputs[port.output].fact };
    };
    for (const node of witness.occurrences) {
      meter.tick();
      const rule = raw.get(node.instance);
      requireWitness(rule, 'Unknown concrete raw instance');
      const mathematical = node.dependencies.filter((child) => child.kind === 'math');
      mathematicalRoles.set(node.id, mathematical);
      explanationRoles.set(
        node.id,
        node.dependencies.filter((child) => child.kind === 'explanation'),
      );
      definitionRoles.set(
        node.id,
        node.dependencies.filter((child) => child.kind === 'definition'),
      );
      if (rule.introduces.length)
        requireWitness(
          definitionProfile && node.prefix === mandatoryPins.get(rule.id),
          'An introducing occurrence is not its mandatory fixed owner',
        );
      requireWitness(
        mathematical.length === rule.hypotheses.length && mathematical.every((child, role) => child.role === role),
        'Concrete mathematical role list mismatch',
      );
      for (const child of node.dependencies) {
        const target = getPort(child.port);
        if (child.kind === 'math')
          requireWitness(target.fact === rule.hypotheses[child.role], 'Concrete ordered mathematical premise mismatch');
      }
      if (node.prefix !== undefined) {
        requireWitness(prefixNodes.has(node.prefix) && !pinned.has(node.prefix), 'Foreign or duplicated sealed prefix occurrence');
        pinned.set(node.prefix, node.id);
      }
    }
    if (!definitionProfile) requireWitness(pinned.size === prefixNodes.size, 'Missing performed prefix occurrence');
    for (const port of view.prefix.performed) requireWitness(pinned.has(port.occurrence), 'Missing mandatory performed prefix root');
    for (const [id, actualId] of pinned) {
      meter.tick();
      const prefix = prefixNodes.get(id)!,
        node = nodes.get(actualId)!;
      requireWitness(
        node.instance === prefix.instance && node.dependencies.length === prefix.dependencies.length,
        'Changed prefix raw instance or dependency list',
      );
      for (let role = 0; role < prefix.dependencies.length; role++) {
        const fixed = prefix.dependencies[role],
          actual = node.dependencies[role];
        meter.tick();
        requireWitness(
          roleKey(fixed) === roleKey(actual) &&
            actual.port.occurrence === pinned.get(fixed.port.occurrence) &&
            actual.port.output === fixed.port.output,
          'Changed sealed prefix dependency wiring',
        );
      }
    }
    for (const node of witness.occurrences) {
      const actual = definitionRoles.get(node.id)!,
        expected = definitions.get(node.instance) ?? [];
      requireWitness(actual.length === expected.length, 'Missing or extra mandatory definition role');
      for (let index = 0; index < expected.length; index++) {
        meter.tick();
        const child = expected[index],
          found = actual[index],
          target = getPort(found.port);
        requireWitness(
          found.kind === 'definition' &&
            found.object === child.object &&
            target.fact === child.fact &&
            target.node.prefix === child.pin.occurrence &&
            found.port.output === child.pin.output,
          'Definition dependency substitutes another object, owner or output',
        );
      }
    }
    // Iterative postorder validates the combined graph before recursive demand evaluation.
    const colors = new Map<string, number>(),
      heights = new Map<string, number>();
    for (const node of witness.occurrences) {
      if (colors.get(node.id) === 2) continue;
      const stack = [{ id: node.id, next: 0 }];
      while (stack.length) {
        meter.tick();
        const frame = stack[stack.length - 1],
          current = nodes.get(frame.id)!;
        colors.set(frame.id, 1);
        if (frame.next < current.dependencies.length) {
          const child = current.dependencies[frame.next++].port.occurrence;
          requireWitness(colors.get(child) !== 1, 'Combined mathematical/explanation cycle');
          if (colors.get(child) !== 2) stack.push({ id: child, next: 0 });
        } else {
          const height = 1 + current.dependencies.reduce((maximum, child) => Math.max(maximum, heights.get(child.port.occurrence)!), 0);
          requireWitness(height <= view.depth, 'Concrete combined depth exceeds the declared D');
          heights.set(frame.id, height);
          colors.set(frame.id, 2);
          stack.pop();
        }
      }
    }
    getPort(witness.root);
    requireWitness(getPort(witness.root).fact === view.goal.fact, 'Concrete final root raw fact mismatch');
    const historyRoots = view.prefix.performed.map((port) =>
      Object.freeze({
        occurrence: pinned.get(port.occurrence)!,
        output: port.output,
      }),
    );
    const collect = (
      roots: readonly QualifiedConcretePort[],
    ): {
      readonly ports: ReadonlySet<string>;
      readonly nodes: ReadonlySet<string>;
      readonly work: QualifiedWitnessWork;
    } => {
      const ports = new Set<string>(),
        reachedNodes = new Set<string>(),
        resources = new Set<string>(),
        todo = [...roots];
      let depth = 0;
      while (todo.length) {
        meter!.tick();
        const port = todo.pop()!,
          key = portKey(port);
        if (ports.has(key)) continue;
        const { node, rule } = getPort(port);
        ports.add(key);
        reachedNodes.add(node.id);
        depth = Math.max(depth, heights.get(node.id)!);
        for (const id of rule.outputs[port.output].resources) {
          meter!.tick();
          resources.add(id);
        }
        for (const child of node.dependencies) todo.push(child.port);
      }
      const ids = Object.freeze([...resources].sort(compare));
      return {
        ports,
        nodes: reachedNodes,
        work: Object.freeze({ resources: ids, cost: ids.length, depth }),
      };
    };
    const finalProof = collect([witness.root]),
      performedPrefix = collect(historyRoots),
      total = collect([witness.root, ...historyRoots]);
    requireWitness(
      total.nodes.size === nodes.size,
      'Concrete witness retains an unrelated occurrence outside the final goal and performed history',
    );
    if (options.affordableResources !== undefined) {
      const affordable = list(options.affordableResources, view.resources.length, meter, 'witness:resources').map((id) => text(id, meter!));
      const resourceIds = new Set(view.resources.map((resource) => resource.id));
      requireWitness(
        new Set(affordable).size === affordable.length && affordable.every((id) => resourceIds.has(id)),
        'Unknown or duplicate affordable resource',
      );
      const allowed = new Set(affordable);
      requireWitness(
        total.work.resources.every((id) => allowed.has(id)),
        'Concrete witness is outside the affordable resource set',
      );
    }
    const schemaMemo = new Map<string, boolean>(),
      demandMemo = new Map<string, boolean>();
    const checkPin = (port: QualifiedConcretePort, pin: QualifiedPrefixPort) =>
      port.occurrence === pinned.get(pin.occurrence) && port.output === pin.output;
    function accepted(port: QualifiedConcretePort, ids: readonly string[]): boolean {
      meter!.tick();
      return schema(port) && ids.every((id) => demand(port, id));
    }
    function schema(port: QualifiedConcretePort): boolean {
      meter!.tick();
      const key = portKey(port),
        retained = schemaMemo.get(key);
      if (retained !== undefined) return retained;
      const { node } = getPort(port),
        actual = explanationRoles.get(node.id)!;
      const alternatives = templates.get(rawKey({ instance: node.instance, output: port.output })) ?? [{ dependencies: [] }];
      let result = false;
      for (const alternative of alternatives) {
        meter!.tick();
        if (alternative.dependencies.length !== actual.length) continue;
        let matches = true;
        for (let index = 0; index < actual.length; index++) {
          meter!.tick();
          const expected = alternative.dependencies[index];
          if (
            expected.role !== actual[index].role ||
            expected.fact !== getPort(actual[index].port).fact ||
            !accepted(actual[index].port, expected.demands)
          ) {
            matches = false;
            break;
          }
        }
        const requiredDefinitions = definitions.get(node.instance) ?? [],
          actualDefinitions = definitionRoles.get(node.id)!;
        if (
          matches &&
          mathematicalRoles.get(node.id)!.every((child) => accepted(child.port, [])) &&
          requiredDefinitions.every((child, index) => accepted(actualDefinitions[index].port, child.demands))
        ) {
          result = true;
          break;
        }
      }
      schemaMemo.set(key, result);
      return result;
    }
    function demand(port: QualifiedConcretePort, id: string): boolean {
      meter!.tick();
      const key = JSON.stringify([port.occurrence, port.output, id]),
        retained = demandMemo.get(key);
      if (retained !== undefined) return retained;
      const state = states.get(id);
      requireWitness(state, 'Unknown concrete demand check');
      const { node, fact } = getPort(port),
        own = rawKey({ instance: node.instance, output: port.output });
      let result = false;
      if (state.kind === 'producer') {
        for (const producer of state.ports) {
          meter!.tick();
          if (rawKey(producer) === own) {
            result = true;
            break;
          }
        }
      } else if (state.kind === 'pin') result = checkPin(port, state.port);
      else if (state.kind === 'path') {
        for (const alternative of state.alternatives) {
          meter!.tick();
          if (rawKey(alternative.port) !== own) continue;
          if (
            alternative.roles.every((role) => {
              meter!.tick();
              return accepted(node.dependencies[role.role].port, role.demands);
            })
          ) {
            result = true;
            break;
          }
        }
      } else if (state.kind === 'contains') {
        for (const producer of state.ports) {
          meter!.tick();
          if (rawKey(producer) === own) {
            result = true;
            break;
          }
        }
        if (!result)
          for (const child of node.dependencies) {
            meter!.tick();
            if (state.channels.includes(child.kind) && demand(child.port, id)) {
              result = true;
              break;
            }
          }
      } else {
        result = !state.facts.includes(fact);
        if (result)
          for (const child of node.dependencies) {
            meter!.tick();
            if (state.channels.includes(child.kind) && !demand(child.port, id)) {
              result = false;
              break;
            }
          }
      }
      demandMemo.set(key, result);
      return result;
    }
    for (const key of total.ports) {
      const [occurrence, output] = JSON.parse(key) as [string, number];
      requireWitness(accepted({ occurrence, output }, []), 'Concrete active port has no valid registered explanation schema');
    }
    requireWitness(
      accepted(witness.root, view.goal.demands) && (!view.goal.pin || checkPin(witness.root, view.goal.pin)),
      'The consumed final root does not satisfy its demand conjunction',
    );
    for (const check of checks) {
      meter.stats.checks++;
      meter.tick();
      getPort(check.port);
      requireWitness(total.ports.has(portKey(check.port)), 'Typed demand check names an unused concrete output');
      requireWitness(
        accepted(check.port, check.demands) && (!check.pin || checkPin(check.port, check.pin)),
        'A typed use does not satisfy its demands on the shared concrete occurrence',
      );
    }
    const historyResources = new Set(performedPrefix.work.resources),
      additionalCost = total.work.resources.filter((id) => !historyResources.has(id)).length;
    return Object.freeze({
      status: 'accepted',
      witness,
      analysis: Object.freeze({
        context: view.context,
        finalProof: finalProof.work,
        performedPrefix: performedPrefix.work,
        total: total.work,
        additionalCost,
      }),
      statistics: meter.snapshot(),
    });
  } catch (error) {
    if (!(error instanceof WitnessStop)) throw error;
    return Object.freeze({
      status: error.status,
      reason: error.message,
      statistics:
        meter?.snapshot() ??
        Object.freeze({
          work: 0,
          bytes: 0,
          occurrences: 0,
          roles: 0,
          checks: 0,
        }),
    });
  }
}

export interface QualifiedTypedWitness {
  readonly identity: string;
  /** One concrete typed occurrence ID for every conjunctive grammar root, in root order. */
  readonly roots: readonly string[];
  readonly occurrences: readonly {
    readonly id: string;
    readonly transition: string;
    readonly dependencies: readonly string[];
  }[];
}
interface QualifiedErasedUse {
  readonly typed: string;
  readonly concrete: QualifiedConcretePort;
  readonly raw: QualifiedRawPort;
  readonly demands: readonly string[];
  readonly pin?: QualifiedPrefixPort;
}
interface QualifiedErasedApplication {
  readonly occurrence: string;
  readonly instance: string;
  readonly fullOutputs: readonly string[];
  readonly mathematical: readonly QualifiedConcretePort[];
  readonly explanations: readonly {
    readonly role: string;
    readonly port: QualifiedConcretePort;
  }[];
  readonly definitions: readonly { readonly object: string; readonly port: QualifiedConcretePort }[];
  readonly prefix?: string;
}
export type QualifiedErasureResult =
  | {
      readonly status: 'accepted';
      readonly witness: QualifiedConcreteWitness;
      readonly uses: readonly QualifiedErasedUse[];
      readonly applications: readonly QualifiedErasedApplication[];
      readonly analysis: QualifiedWitnessAnalysis;
      readonly statistics: QualifiedWitnessStatistics;
    }
  | {
      readonly status: 'rejected' | 'unsupported' | 'incomplete';
      readonly reason: string;
      readonly statistics: QualifiedWitnessStatistics;
    };

/** Preserve ordinary occurrences; reuse only exact sealed prefix occurrence identities, never raw identities. */
export function eraseQualifiedDemandWitness(
  compilation: QualifiedDemandCompilation,
  input: QualifiedTypedWitness,
  options: QualifiedWitnessOptions = {},
): QualifiedErasureResult {
  let meter: WitnessMeter | undefined;
  try {
    meter = new WitnessMeter(options);
    const grammar = inspectQualifiedDemandCompilation(compilation);
    if (!grammar) throw new WitnessStop('unsupported', 'Foreign qualified compilation handle');
    const view = inspectQualifiedDemandTable(compilation.table);
    if (!view) throw new WitnessStop('unsupported', 'Foreign qualified table handle');
    const data = dataRecord(input, ['identity', 'roots', 'occurrences']);
    requireWitness(text(data.identity, meter) === grammar.identity, 'Typed witness source/world/domain mismatch');
    const roots = list(data.roots, meter.limits.checks, meter, 'witness:roots').map((id) => text(id, meter!));
    requireWitness(roots.length === grammar.roots.length, 'Missing conjunctive final/prefix roots');
    const occurrences = list(data.occurrences, meter.limits.occurrences, meter, 'witness:occurrences').map((item) => {
      const node = dataRecord(item, ['id', 'transition', 'dependencies']);
      const dependencies = list(node.dependencies, meter!.limits.roles, meter!, 'witness:roles').map((id) => text(id, meter!));
      meter!.stats.roles += dependencies.length;
      if (meter!.stats.roles > meter!.limits.roles) throw new WitnessStop('incomplete', 'witness:roles');
      return {
        id: text(node.id, meter!),
        transition: text(node.transition, meter!),
        dependencies,
      };
    });
    meter.stats.occurrences = occurrences.length;
    requireWitness(new Set(occurrences.map((node) => node.id)).size === occurrences.length, 'Duplicate typed occurrence identity');
    const nodes = new Map(occurrences.map((node) => [node.id, node])),
      transitions = new Map(grammar.transitions.map((transition) => [transition.id, transition]));
    const atoms = new Map(grammar.atoms.map((atom) => [atom.id, atom])),
      raw = new Map(view.rules.map((rule) => [rule.id, rule]));
    const prefixes = new Map(view.prefix.occurrences.map((node) => [node.id, node]));
    const transitionOf = (id: string) => {
      meter!.tick();
      const node = nodes.get(id),
        transition = node && transitions.get(node.transition);
      requireWitness(node && transition, 'Unknown typed occurrence/transition');
      return transition;
    };
    for (const node of occurrences) {
      const transition = transitionOf(node.id);
      requireWitness(node.dependencies.length === transition.dependencies.length, 'Typed dependency role count mismatch');
      for (let index = 0; index < node.dependencies.length; index++)
        requireWitness(
          transitionOf(node.dependencies[index]).output === transition.dependencies[index].atom,
          'Typed dependency atom mismatch',
        );
    }
    roots.forEach((id, index) => requireWitness(transitionOf(id).output === grammar.roots[index], 'Wrong typed root atom'));
    const colors = new Map<string, number>();
    for (const root of roots) {
      if (colors.get(root) === 2) continue;
      const stack = [{ id: root, next: 0 }];
      while (stack.length) {
        meter.tick();
        const frame = stack[stack.length - 1],
          node = nodes.get(frame.id)!;
        colors.set(frame.id, 1);
        if (frame.next < node.dependencies.length) {
          const child = node.dependencies[frame.next++];
          requireWitness(colors.get(child) !== 1, 'Cyclic typed occurrence graph');
          if (colors.get(child) !== 2) stack.push({ id: child, next: 0 });
        } else {
          colors.set(frame.id, 2);
          stack.pop();
        }
      }
    }
    requireWitness(colors.size === nodes.size, 'Unrelated typed occurrence outside required roots');
    const concreteId = (id: string) => {
      const pin = transitionOf(id).pin;
      return pin ? JSON.stringify(['prefix', pin.occurrence]) : JSON.stringify(['typed', id]);
    };
    const concretePortOf = (id: string): QualifiedConcretePort =>
      Object.freeze({
        occurrence: concreteId(id),
        output: transitionOf(id).raw.output,
      });
    const selectedPool = new Set<string>(),
      pendingPool = occurrences.flatMap((node) => {
        const pin = transitionOf(node.id).pin;
        return pin ? [pin.occurrence] : [];
      });
    pendingPool.push(...view.prefix.performed.map((port) => port.occurrence));
    while (pendingPool.length) {
      meter.tick();
      const id = pendingPool.pop()!;
      if (selectedPool.has(id)) continue;
      const node = prefixes.get(id);
      requireWitness(node, 'Typed pin names an unknown fixed pool occurrence');
      selectedPool.add(id);
      for (const child of node.dependencies) pendingPool.push(child.port.occurrence);
    }
    const concreteNodes: QualifiedConcreteOccurrence[] = view.prefix.occurrences
      .filter((node) => selectedPool.has(node.id))
      .map((node) => {
        meter!.tick();
        meter!.reserve(128 + 80 * node.dependencies.length);
        return Object.freeze({
          id: JSON.stringify(['prefix', node.id]),
          instance: node.instance,
          prefix: node.id,
          dependencies: Object.freeze(
            node.dependencies.map(
              (child) =>
                Object.freeze({
                  ...roleDescriptor(child),
                  port: Object.freeze({
                    occurrence: JSON.stringify(['prefix', child.port.occurrence]),
                    output: child.port.output,
                  }),
                }) as QualifiedDependencyRole & {
                  readonly port: QualifiedConcretePort;
                },
            ),
          ),
        });
      });
    const uses: QualifiedErasedUse[] = [];
    for (const node of occurrences) {
      meter.tick();
      meter.reserve(128 + 80 * node.dependencies.length);
      const transition = transitionOf(node.id),
        atom = atoms.get(transition.output)!;
      if (transition.pin) {
        const prefix = prefixes.get(transition.pin.occurrence)!;
        requireWitness(
          prefix.instance === transition.raw.instance &&
            transition.pin.output === transition.raw.output &&
            prefix.dependencies.length === node.dependencies.length,
          'Typed pin does not preserve its exact occurrence/port',
        );
        for (let index = 0; index < prefix.dependencies.length; index++) {
          const fixed = prefix.dependencies[index],
            child = transitionOf(node.dependencies[index]);
          requireWitness(
            roleKey(fixed) === roleKey(transition.dependencies[index]) && child.pin && portKey(child.pin) === portKey(fixed.port),
            'Typed pin rewires an already performed dependency',
          );
        }
      } else
        concreteNodes.push(
          Object.freeze({
            id: concreteId(node.id),
            instance: transition.raw.instance,
            dependencies: Object.freeze(
              transition.dependencies.map(
                (child, index) =>
                  Object.freeze({
                    ...roleDescriptor(child),
                    port: concretePortOf(node.dependencies[index]),
                  }) as QualifiedDependencyRole & {
                    readonly port: QualifiedConcretePort;
                  },
              ),
            ),
          }),
        );
      uses.push(
        Object.freeze({
          typed: node.id,
          concrete: concretePortOf(node.id),
          raw: transition.raw,
          demands: atom.demands,
          ...(transition.pin ? { pin: transition.pin } : {}),
        }),
      );
    }
    const witness: QualifiedConcreteWitness = Object.freeze({
      identity: grammar.identity,
      root: concretePortOf(roots[0]),
      occurrences: Object.freeze(concreteNodes.sort((a, b) => compare(a.id, b.id))),
    });
    const prior = meter.snapshot();
    const remaining = {
      work: meter.limits.work - prior.work,
      bytes: meter.limits.bytes - prior.bytes,
      occurrences: meter.limits.occurrences,
      roles: meter.limits.roles,
      checks: meter.limits.checks,
    };
    const monitored = monitorQualifiedDemandWitness(compilation.table, witness, {
      ...options,
      limits: remaining,
      checks: [
        ...(options.checks ?? []),
        ...uses.map((use) => ({
          port: use.concrete,
          demands: use.demands,
          pin: use.pin,
        })),
      ],
    });
    const statistics = Object.freeze({
      ...monitored.statistics,
      work: prior.work + monitored.statistics.work,
      bytes: prior.bytes + monitored.statistics.bytes,
    });
    if (monitored.status !== 'accepted') return Object.freeze({ ...monitored, statistics });
    const applications = monitored.witness.occurrences.map((node): QualifiedErasedApplication =>
      Object.freeze({
        occurrence: node.id,
        instance: node.instance,
        fullOutputs: Object.freeze(raw.get(node.instance)!.outputs.map((output) => output.fact)),
        mathematical: Object.freeze(node.dependencies.filter((child) => child.kind === 'math').map((child) => child.port)),
        explanations: Object.freeze(
          node.dependencies
            .filter(
              (
                child,
              ): child is {
                readonly kind: 'explanation';
                readonly role: string;
                readonly port: QualifiedConcretePort;
              } => child.kind === 'explanation',
            )
            .map((child) => Object.freeze({ role: child.role, port: child.port })),
        ),
        definitions: Object.freeze(
          node.dependencies
            .filter(
              (child): child is { readonly kind: 'definition'; readonly object: string; readonly port: QualifiedConcretePort } =>
                child.kind === 'definition',
            )
            .map((child) => Object.freeze({ object: child.object, port: child.port })),
        ),
        ...(node.prefix === undefined ? {} : { prefix: node.prefix }),
      }),
    );
    return Object.freeze({
      status: 'accepted',
      witness: monitored.witness,
      uses: Object.freeze(uses.sort((a, b) => compare(a.typed, b.typed))),
      applications: Object.freeze(applications),
      analysis: monitored.analysis,
      statistics,
    });
  } catch (error) {
    if (!(error instanceof WitnessStop)) throw error;
    return Object.freeze({
      status: error.status,
      reason: error.message,
      statistics:
        meter?.snapshot() ??
        Object.freeze({
          work: 0,
          bytes: 0,
          occurrences: 0,
          roles: 0,
          checks: 0,
        }),
    });
  }
}
