/** Names belong to announced or performed mathematical objects; provisional rival labels reserve nothing. */
import { plainName } from '../../math/format';
import type { RenderNamePins, RenderPointAlias } from '../claim/renderGraphTypes';

export interface SchoolNameLedger {
  readonly names: ReadonlyMap<string, string>;
  /** Only the ordinary renderer's already validated authored aliases may waive a pin. */
  readonly authoredAliases: ReadonlyMap<string, RenderPointAlias>;
}
export const emptySchoolNameLedger = (): SchoolNameLedger => ({ names: new Map(), authoredAliases: new Map() });

export function extendSchoolNameLedger(
  current: SchoolNameLedger,
  points: readonly string[],
  source: ReadonlyMap<string, string>,
  preferred: ReadonlyMap<string, string>,
  certificates: readonly RenderPointAlias[],
): SchoolNameLedger | undefined {
  const names = new Map(current.names),
    authoredAliases = new Map(current.authoredAliases);
  const sourceLabels = new Set([...source.values()].map(plainName));
  const occupied = new Map([...names].map(([id, name]) => [plainName(name), id]));
  for (const id of points) {
    if (source.has(id) || names.has(id)) continue;
    const certificate = certificates.find((alias) => alias.point === id && source.has(alias.target));
    const desired = plainName(certificate ? source.get(certificate.target)! : (preferred.get(id) ?? 'P'));
    if (!desired.trim()) return undefined;
    if (certificate) {
      if (occupied.has(desired) && occupied.get(desired) !== id) return undefined;
      names.set(id, desired);
      occupied.set(desired, id);
      authoredAliases.set(id, certificate);
      continue;
    }
    let chosen = desired,
      index = 1;
    while (sourceLabels.has(chosen) || occupied.has(chosen)) chosen = `${desired}${index++}`;
    names.set(id, chosen);
    occupied.set(chosen, id);
  }
  return { names, authoredAliases };
}

/** Different independently defined auxiliary points never gain one label or coordinate identity. */
export function compatibleSchoolNameLedger(
  ledger: SchoolNameLedger,
  source: ReadonlyMap<string, string>,
  certificates: readonly RenderPointAlias[],
  used?: ReadonlySet<string>,
): boolean {
  for (const [point, previous] of ledger.authoredAliases)
    if (used?.has(point) && !certificates.some((current) => current.point === point && current.target === previous.target)) return false;
  for (const certificate of certificates) {
    const required = source.get(certificate.target);
    if (required === undefined) return false;
    const existing = ledger.names.get(certificate.point);
    if (existing !== undefined && plainName(existing) !== plainName(required)) return false;
    if ([...ledger.names].some(([id, name]) => id !== certificate.point && plainName(name) === plainName(required))) return false;
  }
  return true;
}

export function schoolNamePins(ledger: SchoolNameLedger): RenderNamePins {
  return {
    points: Object.fromEntries([...ledger.names].filter(([id]) => !ledger.authoredAliases.has(id))),
    reserved: [...new Set(ledger.names.values())],
  };
}
