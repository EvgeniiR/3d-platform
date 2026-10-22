import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';
import { beforeAll, describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { observeCompetitions, type CompetitionPool } from '../claim/competition';
import { applicationId, hasSnapshotIdentity, isImmutableData, stableKey } from '../claim/identity';
import { sectionInput } from '../sections/prepare.testSupport';
import { SECTION_AREA_PLANNERS } from '../sections/registry';
import { solveSection } from '../sections/solve';
import type { Application, ApplicationStore, EvidenceRef } from '../claim/types';
import {
  CAPTURE_LIMITS,
  captureOriginalSections,
  createSectionCaptureObserver,
  captureDataDigest,
  decodeReplayCapture,
  encodeReplayCapture,
  replayOriginalCapture,
  type CaptureSource,
  type ReplayCapture,
} from './replayCapture';

const code = { revision: 'a'.repeat(40), sourceDigest: 'b'.repeat(64), node: process.version, v8: process.versions.v8 };
let pools: CompetitionPool[], source: CaptureSource, original: ReplayCapture, bytes: Uint8Array;
function decoded(data = original) {
  return decodeReplayCapture(encodeReplayCapture(data), code, source);
}
function rawEnvelope(data: unknown): Uint8Array {
  const payload = serialize(data),
    digest = createHash('sha256').update(payload).digest('hex');
  return Buffer.concat([Buffer.from(`section-capture-v1:${digest}\n`), payload]);
}
function mutation(edit: (data: any) => void): ReplayCapture {
  const copy = structuredClone(original);
  edit(copy);
  return copy;
}
function refuses(data: ReplayCapture) {
  expect(() => replayOriginalCapture(decoded(data))).toThrow();
}
/** Re-sign every application after a semantic mutation so the semantic checker, not just a stale ID, must reject it. */
function rewire(data: any, edit: (app: Application) => Application) {
  const entry = data.certificates[0],
    old = entry.store as ApplicationStore,
    changed: Record<string, Application> = {},
    ids = new Map<string, string>();
  const visit = (id: string): string => {
    const previous = ids.get(id);
    if (previous) return previous;
    const app = edit(structuredClone(old[id]));
    const premises = app.premises.map((ref) => ({ ...ref, app: visit(ref.app) }));
    const { id: _id, ...payload } = { ...app, premises };
    const next = { ...payload, id: applicationId(payload) };
    changed[next.id] = next;
    ids.set(id, next.id);
    return next.id;
  };
  entry.candidate.applications = entry.candidate.applications.map(visit);
  entry.candidate.root.app = visit(entry.candidate.root.app);
  entry.store = changed;
}

beforeAll(() => {
  const input = { ...sectionInput('pyramid'), method: 'synthetic' as const, chapter: 'perpendicularity' as const };
  source = { task: 'engineering-pyramid-section', method: 'synthetic', kind: 'section', taskDigest: captureDataDigest(input), input };
  pools = [];
  const result = observeCompetitions(
    (pool) => pools.push(pool),
    () => solveSection(input, 'section', { planners: SECTION_AREA_PLANNERS, candidateBudget: 1 }),
  );
  expect(result.status).toBe('proved');
  original = captureOriginalSections(pools, code, source, 1);
  bytes = encodeReplayCapture(original);
}, 180_000);

describe('original section certificate capture', () => {
  it('losslessly restores original immutable identity, full archive, ordered references, cooutputs and exact owner wiring', () => {
    const restored = decodeReplayCapture(bytes, code, source),
      entry = restored.certificates[0],
      retained = pools[0].candidates[0];
    expect(stableKey(restored)).toBe(stableKey(original));
    expect(entry.snapshot.id).toBe(retained.plan.snapshot.id);
    expect(hasSnapshotIdentity(entry.snapshot)).toBe(true);
    expect(isImmutableData(entry.snapshot)).toBe(true);
    expect(Object.isFrozen(entry.store)).toBe(true);
    expect(entry.store).toEqual(retained.store);
    expect(entry.candidate).toEqual(retained.candidate);
    expect(entry.renderPlan).toEqual(retained.renderPlan);
    const apps = Object.values(entry.store);
    expect(apps.some((app) => app.outputs.length > 1)).toBe(true);
    expect(apps.some((app) => app.premises.some((ref) => ref.output > 0))).toBe(true);
    expect(apps.some((app) => app.introduces.length)).toBe(true);
    expect(stableKey(entry.snapshot)).toContain('i');
    const first = replayOriginalCapture(restored),
      second = replayOriginalCapture(restored);
    expect(first).toEqual([retained.proof]);
    expect(second).toEqual(first);
    expect(second[0]).not.toBe(first[0]);
    expect(() => {
      (entry.snapshot as { id: string }).id = 'changed';
    }).toThrow();
  });

  it('retains only the declared observed prefix while accounting for later pools', () => {
    const observer = createSectionCaptureObserver(code, source, 1);
    observer.observe(pools[0]);
    observer.observe(pools[0]);
    const capture = observer.finish();
    expect(capture.certificates).toEqual(original.certificates);
    expect(capture.observed).toEqual({ pools: 2, retained: pools[0].candidates.length * 2, captured: 1 });
    expect(capture.scope).toBe('observed-retained-prefix');
  });

  it('checks integrity and explicit code, source, adapter, registry, policy, context and resource contracts', () => {
    const damaged = Uint8Array.from(bytes);
    damaged[damaged.length - 1] ^= 1;
    expect(() => decodeReplayCapture(damaged, code, source)).toThrow('integrity');
    expect(() => decodeReplayCapture(bytes, { ...code, sourceDigest: 'changed' }, source)).toThrow('code identity');
    expect(() => decodeReplayCapture(bytes, code, { ...source, taskDigest: 'changed' })).toThrow('source identity');
    for (const edit of [
      (data: any) => {
        data.adapter = 'unknown';
      },
      (data: any) => {
        data.registry[0].revision++;
      },
      (data: any) => {
        data.certificates[0].policy += ':foreign';
      },
      (data: any) => {
        data.certificates[0].context.chapter = 'foundations';
        data.certificates[0].proof.context.chapter = 'foundations';
      },
      (data: any) => {
        data.certificates[0].snapshot.id += ':foreign';
      },
      (data: any) => {
        data.certificates[0].limits.replayOperations = -1;
      },
    ])
      expect(() => decoded(mutation(edit))).toThrow();
    expect(() =>
      encodeReplayCapture(
        mutation((data) => {
          data.callback = () => true;
        }),
      ),
    ).toThrow('plain data');
    expect(() => decodeReplayCapture(new Uint8Array(CAPTURE_LIMITS.bytes + 85), code, source)).toThrow('byte limit');
    expect(() => captureOriginalSections(pools, code, source, CAPTURE_LIMITS.certificates + 1)).toThrow('certificate limit');
    expect(() => captureOriginalSections([{ ...pools[0], authority: { validate: () => true } }], code, source)).toThrow('authority');
    expect(() =>
      captureOriginalSections([{ ...pools[0], registry: pools[0].registry.map((rule) => ({ ...rule })) }], code, source),
    ).toThrow('registry');
  });

  it('rejects sparse arrays, cyclic data, expanded alias bombs and oversized nesting before immutable restoration', () => {
    for (const extra of [new Array(2), Object.assign([1], { foreign: true })]) {
      const malformed = mutation((data) => {
        data.extra = extra;
      });
      expect(() => decodeReplayCapture(rawEnvelope(malformed), code, source)).toThrow('dense arrays');
      expect(() =>
        encodeReplayCapture(
          mutation((data) => {
            data.extra = extra;
          }),
        ),
      ).toThrow('dense arrays');
    }
    const cyclic: unknown[] = [];
    cyclic.push(cyclic);
    expect(() =>
      encodeReplayCapture(
        mutation((data) => {
          data.extra = cyclic;
        }),
      ),
    ).toThrow('cyclic');
    let shared: unknown = 'leaf';
    for (let i = 0; i < 21; i++) shared = [shared, shared];
    expect(() =>
      encodeReplayCapture(
        mutation((data) => {
          data.extra = shared;
        }),
      ),
    ).toThrow(/limit/);
    let deep: unknown = null;
    for (let i = 0; i < 260; i++) deep = [deep];
    expect(() =>
      encodeReplayCapture(
        mutation((data) => {
          data.extra = deep;
        }),
      ),
    ).toThrow('nesting');
    expect(() => replayOriginalCapture(original)).toThrow('trusted code/source decoding');
  });

  it('rejects rehashed semantic tampering of source, bindings, premise roles, revisions, output slots and observed proof', () => {
    for (const edit of [
      (data: any) => {
        data.certificates[0].snapshot.admission.scene.points[0].name = 'foreign-source';
      },
      (data: any) => {
        data.certificates[0].proof.cost++;
      },
      (data: any) => {
        const root = data.certificates[0].candidate.root;
        root.output = 999;
      },
      (data: any) => {
        rewire(data, (app) => ({ ...app, revision: (app.revision + 1) as 1 }));
      },
      (data: any) => {
        rewire(data, (app) => (app.premises.length > 1 ? { ...app, premises: [...app.premises].reverse() } : app));
      },
      (data: any) => {
        rewire(data, (app) => (app.premises.length ? { ...app, premises: app.premises.map((ref) => ({ ...ref, output: 999 })) } : app));
      },
      (data: any) => {
        rewire(data, (app) => ({ ...app, binding: { ...app.binding, kind: 'distance.zero' } as Application['binding'] }));
      },
    ])
      refuses(mutation(edit));
  });

  it('rejects an auxiliary owner removed from the consumed ancestry even while its construction remains in the archive', () => {
    const data = mutation(() => {}),
      entry = data.certificates[0];
    const owner = entry.proof.applications.find((app) => app.introduces.length)!;
    const consumer = entry.proof.applications.find((app) => app.premises.some((ref) => ref.app === owner.id));
    expect(consumer).toBeDefined();
    rewire(data, (app) =>
      app.id === consumer!.id ? { ...app, premises: app.premises.filter((ref: EvidenceRef) => ref.app !== owner.id) } : app,
    );
    refuses(data);
  });

  it('rejects a different original request context even when its source record is self-consistent', () => {
    const foreign = { ...source, input: { ...source.input, scene: templateScene('cube', { a: '2' }) } };
    expect(() => captureOriginalSections(pools, code, foreign)).toThrow();
    expect(() =>
      captureOriginalSections(pools, code, {
        ...source,
        input: { ...source.input, chapter: 'foundations' },
      }),
    ).toThrow();
  });
});
