/** Canonical spelling of audited constructor roles, never a permutation of unrelated theorem inputs. */
import { auxiliaryDefinitionMatches, canonicalLine, stableKey } from './identity';
import type { Application, EvidenceRef, PointDefinition, ProofSnapshot, RuleBinding } from './types';

export interface ConstructorRoles {
  readonly binding: RuleBinding;
  readonly premises: readonly EvidenceRef[];
  readonly changed: boolean;
}

/** Parent existence has one ordered role per distinct auxiliary parent; native/given parents need no premise. */
function parentRoles(snapshot: ProofSnapshot, before: readonly string[], after: readonly string[], premises: readonly EvidenceRef[]) {
  const roles = (parents: readonly string[]) => [...new Set(parents)].filter((point) => snapshot.points[point]?.origin === 'auxiliary');
  const original = roles(before),
    target = roles(after);
  if (original.length !== premises.length || original.length !== target.length || target.some((point) => !original.includes(point)))
    throw Error('Constructor existence roles do not match');
  return target.map((point) => premises[original.indexOf(point)]);
}

/**
 * Retain the recipient's definition spelling and concrete evidence for each corresponding symmetric role.
 * Rebuilt applications still need the original rule check and full forest replay; equal conclusions never merge evidence.
 */
export function canonicalConstructorRoles(
  snapshot: ProofSnapshot,
  app: Pick<Application, 'binding' | 'premises' | 'introduces'>,
): ConstructorRoles {
  const unchanged = { binding: app.binding, premises: app.premises, changed: false };
  if (app.introduces.length !== 1) return unchanged;
  const point = app.introduces[0],
    record = snapshot.points[point];
  if (record?.origin !== 'auxiliary') return unchanged;
  const definition = record.definition,
    original = app.binding;
  let binding: RuleBinding = original,
    premises = app.premises;
  let requested: PointDefinition | undefined;
  switch (original.kind) {
    case 'construction.midpoint':
      if (original.point !== point || definition.kind !== 'midpoint') return unchanged;
      requested = { kind: 'midpoint', a: original.a, b: original.b };
      binding = { ...original, a: definition.a, b: definition.b };
      if (stableKey(binding) !== stableKey(original))
        premises = parentRoles(snapshot, [original.a, original.b], [definition.a, definition.b], premises);
      break;
    case 'construction.division':
      if (original.point !== point || definition.kind !== 'division') return unchanged;
      requested = { kind: 'division', a: original.a, b: original.b, t: original.t };
      binding = { ...original, a: definition.a, b: definition.b, t: definition.t };
      if (stableKey(binding) !== stableKey(original))
        premises = parentRoles(snapshot, [original.a, original.b], [definition.a, definition.b], premises);
      break;
    case 'construction.foot-line':
      if (original.foot !== point || definition.kind !== 'foot-line') return unchanged;
      requested = { kind: 'foot-line', point: original.point, line: original.line };
      binding = { ...original, point: definition.point, line: definition.line };
      if (stableKey(binding) !== stableKey(original))
        premises = parentRoles(snapshot, [original.point, ...original.line], [definition.point, ...definition.line], premises);
      break;
    case 'construction.line-intersection': {
      if (original.point !== point || definition.kind !== 'line-intersection') return unchanged;
      requested = { kind: 'line-intersection', first: original.first, second: original.second };
      binding = { ...original, first: definition.first, second: definition.second };
      const sameFirst = stableKey(canonicalLine(original.first)) === stableKey(canonicalLine(definition.first));
      if (stableKey(binding) !== stableKey(original)) {
        if (premises.length !== 3) throw Error('Constructor intersection roles do not match');
        premises = sameFirst ? premises : [premises[1], premises[0], premises[2]];
      }
      break;
    }
    case 'construction.parallel-intersection':
      if (original.point !== point || definition.kind !== 'parallel-intersection') return unchanged;
      requested = { kind: 'parallel-intersection', through: original.through, direction: original.direction, carrier: original.carrier };
      binding = { ...original, through: definition.through, direction: definition.direction, carrier: definition.carrier };
      break;
    // A parallel-plane intersection's ordered inside/outside axis witnesses remain binding roles.
    // A plane-foot's line/angle roles and a translation's direction are not constructor permutations.
    default:
      return unchanged;
  }
  if (!requested || !auxiliaryDefinitionMatches(point, definition, requested)) throw Error('Constructor role identity mismatch');
  const changed = stableKey(binding) !== stableKey(original) || stableKey(premises) !== stableKey(app.premises);
  return changed ? { binding, premises, changed } : unchanged;
}
