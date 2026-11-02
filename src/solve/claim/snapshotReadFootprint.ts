/** A faithful read-only checker view observes theorem dependencies separately from fresh source authentication. */
import { isImmutableData, stableKey } from './identity';
import type { ProofSnapshot } from './types';

const checkedSourceViews = new WeakMap<ProofSnapshot, ProofSnapshot>();
/** Only faithful privately issued observation views unwrap; arbitrary copied records retain ordinary source checks. */
export function sourceAdmissionSnapshot(snapshot: ProofSnapshot): ProofSnapshot {
  return checkedSourceViews.get(snapshot) ?? snapshot;
}
const readonlyTraps = {
  set: () => false,
  deleteProperty: () => false,
  defineProperty: () => false,
  setPrototypeOf: () => false,
  preventExtensions: () => false,
};

export interface SnapshotReadFootprint {
  readonly snapshot: ProofSnapshot;
  compatible(next: ProofSnapshot): boolean;
}
/** Global source fields stay fixed; observe the two arena fields and negative object reads. */
export function snapshotReadFootprint(snapshot: ProofSnapshot): SnapshotReadFootprint {
  if (!isImmutableData(snapshot)) throw Error('Checker observations require immutable source data');
  const names = new Set<PropertyKey>();
  const fields = new Map<string, Set<PropertyKey>>();
  const observed = new Map<string, object>();
  const recordDomains = new Set<string>();
  const globalReads = new Set<PropertyKey>();
  const mapReads = new Map<'planes' | 'sources', Set<PropertyKey>>();
  const mapDomains = new Set<'planes' | 'sources'>();
  const maps = new Map<'planes' | 'sources', object>();
  for (const name of ['planes', 'sources'] as const) {
    const reads = new Set<PropertyKey>();
    mapReads.set(name, reads);
    maps.set(
      name,
      new Proxy(
        { ...snapshot[name] },
        {
          ...readonlyTraps,
          get(target, key, receiver) {
            reads.add(key);
            return Reflect.get(target, key, receiver);
          },
          has(target, key) {
            reads.add(key);
            return Reflect.has(target, key);
          },
          getOwnPropertyDescriptor(target, key) {
            reads.add(key);
            return Reflect.getOwnPropertyDescriptor(target, key);
          },
          ownKeys(target) {
            mapDomains.add(name);
            return Reflect.ownKeys(target);
          },
        },
      ),
    );
  }
  const record = (key: PropertyKey, value: unknown) => {
    if (typeof key !== 'string' || !value || typeof value !== 'object') return value;
    if (observed.has(key)) return observed.get(key);
    const reads = new Set<PropertyKey>();
    fields.set(key, reads);
    const proxy = new Proxy(
      { ...value },
      {
        ...readonlyTraps,
        get(target, field, receiver) {
          reads.add(field);
          return Reflect.get(target, field, receiver);
        },
        has(target, field) {
          reads.add(field);
          return Reflect.has(target, field);
        },
        getOwnPropertyDescriptor(target, field) {
          reads.add(field);
          return Reflect.getOwnPropertyDescriptor(target, field);
        },
        ownKeys(target) {
          recordDomains.add(key);
          Reflect.ownKeys(target).forEach((field) => reads.add(field));
          return Reflect.ownKeys(target);
        },
      },
    );
    observed.set(key, proxy);
    return proxy;
  };
  let domain = false,
    identity = false,
    constructors = false,
    globalDomain = false;
  // Mutable shallow targets avoid Proxy invariants on frozen, non-configurable fields.
  // Returned point records are the original immutable definitions, which extension preserves.
  const points = new Proxy(
    { ...snapshot.points },
    {
      ...readonlyTraps,
      get(target, key, receiver) {
        names.add(key);
        return record(key, Reflect.get(target, key, receiver));
      },
      has(target, key) {
        names.add(key);
        return Reflect.has(target, key);
      },
      getOwnPropertyDescriptor(target, key) {
        names.add(key);
        const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
        return descriptor ? { ...descriptor, value: record(key, descriptor.value) } : descriptor;
      },
      ownKeys(target) {
        domain = true;
        return Reflect.ownKeys(target);
      },
    },
  );
  const view = new Proxy(
    { ...snapshot },
    {
      has(target, key) {
        if (key === 'constructors') constructors = true;
        else if (key !== 'points' && key !== 'id' && key !== 'planes' && key !== 'sources') globalReads.add(key);
        return Reflect.has(target, key);
      },
      ownKeys(target) {
        globalDomain = true;
        return Reflect.ownKeys(target);
      },
      ...readonlyTraps,
      get(target, key, receiver) {
        if (key === 'points') return points;
        if (key === 'planes' || key === 'sources') return maps.get(key);
        if (key === 'id') identity = true;
        if (key === 'constructors') constructors = true;
        else if (key !== 'id') globalReads.add(key);
        return Reflect.get(target, key, receiver);
      },
      getOwnPropertyDescriptor(target, key) {
        if (key === 'points') return { ...Reflect.getOwnPropertyDescriptor(target, key), value: points };
        if (key === 'planes' || key === 'sources') return { ...Reflect.getOwnPropertyDescriptor(target, key), value: maps.get(key) };
        if (key === 'id') identity = true;
        if (key === 'constructors') constructors = true;
        else if (key !== 'id') globalReads.add(key);
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    },
  );
  checkedSourceViews.set(view, snapshot);
  return {
    snapshot: view,
    compatible(next) {
      return (
        (!identity || next.id === snapshot.id) &&
        (!globalDomain || stableKey(Object.keys(next).sort()) === stableKey(Object.keys(snapshot).sort())) &&
        (!constructors || stableKey(next.constructors) === stableKey(snapshot.constructors)) &&
        (!domain || stableKey(Object.keys(next.points).sort()) === stableKey(Object.keys(snapshot.points).sort())) &&
        [...globalReads].every(
          (key) =>
            typeof key !== 'string' ||
            stableKey((next as unknown as Record<string, unknown>)[key]) ===
              stableKey((snapshot as unknown as Record<string, unknown>)[key]),
        ) &&
        [...mapReads].every(
          ([name, reads]) =>
            (!mapDomains.has(name) || stableKey(Object.keys(next[name]).sort()) === stableKey(Object.keys(snapshot[name]).sort())) &&
            [...reads].every((key) => typeof key !== 'string' || stableKey(next[name][key]) === stableKey(snapshot[name][key])),
        ) &&
        [...names].every((name) => {
          if (typeof name !== 'string') return true;
          const reads = fields.get(name);
          if (!reads) return !!next.points[name] === !!snapshot.points[name];
          if (
            recordDomains.has(name) &&
            stableKey(Object.keys(next.points[name] ?? {}).sort()) !== stableKey(Object.keys(snapshot.points[name] ?? {}).sort())
          )
            return false;
          return [...reads].every(
            (field) =>
              typeof field !== 'string' ||
              stableKey((next.points[name] as unknown as Record<string, unknown> | undefined)?.[field]) ===
                stableKey((snapshot.points[name] as unknown as Record<string, unknown> | undefined)?.[field]),
          );
        })
      );
    },
  };
}
