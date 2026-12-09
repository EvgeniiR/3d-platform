/** Lossless wire encoding for a complete trace-section selector. */
import {
  ARGUMENT_PROFILE,
  TRACE_SECTION_ARGUMENT_PROFILE,
  type ArgumentChoices,
  type StoredArgumentIntent,
  type StoredTraceSectionInstruction,
} from './types';

export const TRACE_SECTION_SELECTOR_NODES = 256;
const TABLE_LIMIT = 256;
const PORT_RADIX = 2048;
const alias = (index: number) => `~${index.toString(36)}`;

function mapData<T>(value: T, replace: (text: string) => string): T {
  if (typeof value === 'string') return replace(value) as T;
  if (!value || typeof value !== 'object') return value;
  return (
    Array.isArray(value)
      ? value.map((item) => mapData(item, replace))
      : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapData(item, replace)]))
  ) as T;
}

function mapChoices(intent: ArgumentChoices, replace: (text: string) => string): ArgumentChoices {
  return {
    ...intent,
    owner: mapData(intent.owner, replace),
    nodes: mapData(intent.nodes, replace),
    goal: mapData(intent.goal, replace),
  };
}

export function traceSectionIdentifiers(owner: ArgumentChoices['owner']): Set<string> {
  return new Set([...owner.auxiliaries, ...owner.planes, ...owner.sources].map(({ id }) => id));
}

export function encodeTraceSectionIntent(intent: ArgumentChoices): StoredArgumentIntent {
  if (intent.owner.family !== 'section' || intent.context.method !== 'traces') return intent;
  const identifiers = [...traceSectionIdentifiers(intent.owner)]
    .filter((id) => id.length >= 12)
    .sort()
    .slice(0, TABLE_LIMIT);
  const indexed = new Map(identifiers.map((id, index) => [id, alias(index)]));
  const packed = mapChoices(intent, (text) => indexed.get(text) ?? (text.startsWith('~') ? `~${text}` : text));
  const program = packed.nodes.map<StoredTraceSectionInstruction>((node) => {
    if (node.rule !== node.binding.kind) throw Error('trace-section-rule');
    return [
      node.binding,
      node.revision,
      node.premises.map(({ producer, output }) => {
        if (output < 0 || output >= PORT_RADIX) throw Error('trace-section-port');
        return producer * PORT_RADIX + output;
      }),
      node.outputs,
      node.introduces,
    ];
  });
  return { ...packed, profile: TRACE_SECTION_ARGUMENT_PROFILE, identifiers, nodes: [], program };
}

/** Call only after the compact payload has passed the plain-data budget. */
export function expandTraceSectionIntent(intent: StoredArgumentIntent): ArgumentChoices {
  if (intent.profile !== TRACE_SECTION_ARGUMENT_PROFILE) return intent;
  const { identifiers, program, nodes: packedNodes, profile: _packedProfile, ...rest } = intent;
  if (
    !Array.isArray(identifiers) ||
    identifiers.length > TABLE_LIMIT ||
    identifiers.some((value) => typeof value !== 'string' || !value) ||
    new Set(identifiers).size !== identifiers.length
  )
    throw Error('trace-section-identifiers');
  if (
    !Array.isArray(packedNodes) ||
    packedNodes.length !== 0 ||
    !Array.isArray(program) ||
    program.length === 0 ||
    program.length > TRACE_SECTION_SELECTOR_NODES
  )
    throw Error('trace-section-instructions');
  const nodes = program.map((instruction: StoredTraceSectionInstruction) => {
    if (!Array.isArray(instruction) || instruction.length !== 5) throw Error('trace-section-instruction');
    const [binding, revision, premises, outputs, introduces] = instruction;
    if (
      !binding ||
      typeof binding !== 'object' ||
      Array.isArray(binding) ||
      !Array.isArray(premises) ||
      !Array.isArray(outputs) ||
      !Array.isArray(introduces)
    )
      throw Error('trace-section-instruction');
    return {
      rule: binding.kind,
      revision,
      binding,
      premises: premises.map((port: number) => {
        if (!Number.isSafeInteger(port) || port < 0 || port >= TRACE_SECTION_SELECTOR_NODES * PORT_RADIX) throw Error('trace-section-port');
        return { producer: Math.floor(port / PORT_RADIX), output: port % PORT_RADIX };
      }),
      outputs,
      introduces,
    };
  });
  const indexed = new Map(identifiers.map((id, index) => [alias(index), id]));
  const used = new Set<string>();
  const decoded = mapChoices({ ...rest, profile: ARGUMENT_PROFILE, nodes }, (text) => {
    if (!text.startsWith('~')) return text;
    if (text.startsWith('~~')) return text.slice(1);
    const id = indexed.get(text);
    if (!id) throw Error('trace-section-reference');
    used.add(text);
    return id;
  });
  if (used.size !== indexed.size) throw Error('trace-section-unused-identifier');
  return decoded;
}
