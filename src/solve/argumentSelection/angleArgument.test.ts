import { repeatedCooutputAngle } from './repeatedCooutputAngle.testSupport';
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { withIncrementalAngles } from '../angles/incrementalCapability';
import { solve } from '../solvers';
import { captureArgument, reconstructArgument } from './reconstruct';
import { createArgumentOperation } from './operation';
import { parseArgumentIntent, argumentIntentIdentity } from './codec';
import type { StoredArgumentIntent } from './types';
import { proofSemanticSignature } from '../claim/proofQuality';
import { stableKey } from '../claim/identity';
import * as search from '../planning/incrementalSearch';

type Mutable<T> = T extends readonly (infer Item)[]
  ? Mutable<Item>[]
  : T extends object
    ? { -readonly [Key in keyof T]: Mutable<T[Key]> }
    : T;

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

it.each(incrementalGeometryFixtures)('reconstructs the complete selected $id angle without invoking search', (fixture) => {
  const input = fixture.input();
  const solved = solve('angle-planes', input);
  expect(solved.ok).toBe(true);
  if (!solved.ok) throw Error(solved.error);
  if (solved.diagnostics?.kind !== 'semantic-proof') throw Error('Missing original typed proof');
  const captured = captureArgument('angle-planes', input, solved, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
  if (captured.status !== 'ready') throw Error(captured.reason);
  expect(captured.intent.owner.family).toBe('angle');
  expect(captured.intent.owner.plan).toBe('ordinary.angle.acyclic-v1');
  expect(captured.intent.owner.auxiliaries).toHaveLength(2);
  expect(captured.intent.owner.names?.map(({ name }) => name)).toEqual(expect.arrayContaining(['O', 'H']));
  const serialized = JSON.parse(JSON.stringify(captured.intent));
  expect(parseArgumentIntent(serialized).status).toBe('ready');
  vi.spyOn(search, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('Selected reconstruction cannot rediscover its optimizer winner');
  });
  const reopened = withIncrementalAngles(false, () => reconstructArgument('angle-planes', input, serialized, createArgumentOperation()));
  expect(reopened.status, reopened.status === 'published' ? '' : reopened.reason).toBe('published');
  if (reopened.status !== 'published') throw Error(reopened.reason);
  expect(reopened.optimization).toBe('not-requested');
  expect(reopened.solution).toEqual(solved.solution);
  expect(reopened.argumentIdentity).toBe(argumentIntentIdentity(captured.intent));
  expect(proofSemanticSignature(reopened.diagnostics.proof)).toBe(proofSemanticSignature(solved.diagnostics.proof));
  expect(reopened.diagnostics.derivation?.gaps).toEqual([]);
  expect(reopened.transfer.snapshot).toBe(reopened.diagnostics.snapshot);
  expect(reopened.transfer.candidate.root).toEqual(reopened.diagnostics.proof.root);
  setAppLocale('en');
  const english = reconstructArgument('angle-planes', input, serialized, createArgumentOperation());
  expect(english.status, english.status === 'published' ? '' : english.reason).toBe('published');
  if (english.status !== 'published') throw Error(english.reason);
  expect(english.solution.answerTex).toBe(reopened.solution.answerTex);
  expect(english.diagnostics.names).toEqual(reopened.diagnostics.names);
  expect(english.solution.steps.some(({ note }) => /[А-Яа-яЁё]/.test(note ?? ''))).toBe(false);
});

it.each(incrementalGeometryFixtures)(
  'refuses altered selectors and source premises for $id while retaining explicit recovery data',
  (fixture) => {
    const input = fixture.input(),
      solved = solve('angle-planes', input);
    const captured = captureArgument('angle-planes', input, solved, createArgumentOperation());
    if (captured.status !== 'ready') throw Error(captured.reason);
    const change = (alter: (intent: Mutable<StoredArgumentIntent>) => void) => {
      const intent = JSON.parse(JSON.stringify(captured.intent)) as Mutable<StoredArgumentIntent>;
      alter(intent);
      const result = reconstructArgument('angle-planes', input, intent, createArgumentOperation());
      expect(result.status).not.toBe('published');
      return result;
    };
    change((intent) => {
      intent.nodes[intent.root.producer].revision++;
    });
    change((intent) => {
      intent.nodes[intent.root.producer].rule = 'angle.cosine';
    });
    change((intent) => {
      intent.root.output = 1;
    });
    change((intent) => {
      const node = intent.nodes.find((node) => node.binding.kind === 'angle.linear-dihedral')!;
      [node.premises[0], node.premises[4]] = [node.premises[4], node.premises[0]];
    });
    change((intent) => {
      const node = intent.nodes.find((node) => node.outputs.length > 1)!;
      [node.outputs[0], node.outputs[1]] = [node.outputs[1], node.outputs[0]];
    });
    change((intent) => {
      intent.nodes[intent.root.producer].premises[0].producer = intent.root.producer;
    });
    change((intent) => {
      const foot = intent.owner.auxiliaries.find(({ definition }) => definition.kind === 'foot-line')!;
      if (foot.definition.kind !== 'foot-line') throw Error('Missing foot definition');
      foot.definition.point = 'C';
    });
    change((intent) => {
      intent.owner.names![0].point = 'A';
    });
    change((intent) => {
      intent.owner.names![1].name = intent.owner.names![0].name;
    });
    const colliding = JSON.parse(JSON.stringify(captured.intent)) as Mutable<StoredArgumentIntent>;
    colliding.owner.names![0].name = 'A';
    const collisionSafe = reconstructArgument('angle-planes', input, colliding, createArgumentOperation());
    expect(collisionSafe.status, collisionSafe.status === 'published' ? '' : collisionSafe.reason).toBe('published');
    if (collisionSafe.status === 'published') {
      expect(collisionSafe.diagnostics.names?.A).toBe('A');
      expect(collisionSafe.diagnostics.names?.[colliding.owner.names![0].point]).not.toBe('A');
    }
    change((intent) => {
      intent.sourceFingerprint = 'as1:0000000000000000';
    });
    const changed = fixture.input();
    changed.scene!.template!.params.a = '12';
    const result = reconstructArgument('angle-planes', changed, captured.intent, createArgumentOperation());
    expect(result.status).not.toBe('published');
    expect(captured.intent.sourceFingerprint).not.toBe('as1:0000000000000000');
  },
);

it('reconstructs a selected proof after an unrelated authored helper is appended, preserving its auxiliary name pins', () => {
  const input = incrementalGeometryFixtures[0].input();
  const solved = solve('angle-planes', input);
  const captured = captureArgument('angle-planes', input, solved, createArgumentOperation());
  if (captured.status !== 'ready') throw Error(captured.reason);
  const changed = incrementalGeometryFixtures[0].input();
  changed.scene!.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'C' } });
  vi.spyOn(search, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('A helper cannot force selected witness rediscovery');
  });
  const reopened = reconstructArgument('angle-planes', changed, captured.intent, createArgumentOperation());
  expect(reopened.status, reopened.status === 'published' ? '' : reopened.reason).toBe('published');
  if (reopened.status !== 'published') throw Error(reopened.reason);
  expect(reopened.argumentIdentity).toBe(captured.publication.argumentIdentity);
  expect(reopened.diagnostics.names).toEqual(
    expect.objectContaining(Object.fromEntries(captured.intent.owner.names!.map(({ point, name }) => [point, name]))),
  );
});

it('restores a plane-angle witness whose metric theorem repeats its midpoint cooutput in the construction ancestry', () => {
  const fixture = repeatedCooutputAngle();
  const captured = captureArgument('angle-planes', fixture.input, fixture.published, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
  if (captured.status !== 'ready') throw Error(captured.reason);
  const bundle = captured.intent.nodes.find((node) => node.rule === 'metric.foot-line-lengths')!;
  expect(bundle.outputs.map((role) => role.kind)).toEqual(['division', 'length-sq']);
  expect(
    captured.intent.nodes.some((node) => node.rule === 'construction.midpoint' && node.outputs.some((role) => role.kind === 'division')),
  ).toBe(true);
  vi.spyOn(search, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('A repeated cooutput selected argument must restore without discovery');
  });
  const reopened = reconstructArgument(
    'angle-planes',
    fixture.input,
    JSON.parse(JSON.stringify(captured.intent)),
    createArgumentOperation(),
  );
  expect(reopened.status, reopened.status === 'published' ? '' : reopened.reason).toBe('published');
  if (reopened.status !== 'published') throw Error(reopened.reason);
  expect(reopened.solution.answerTex).toBe(fixture.published.solution.answerTex);
  expect(reopened.diagnostics.proof.applications.some((app) => app.rule === 'metric.foot-line-lengths' && app.outputs.length === 2)).toBe(
    true,
  );
});

it('captures only the selected definition closure when later independent arena work adds an unused helper', () => {
  const initial = repeatedCooutputAngle(),
    later = repeatedCooutputAngle(true);
  const first = captureArgument('angle-planes', initial.input, initial.published, createArgumentOperation());
  const second = captureArgument('angle-planes', later.input, later.published, createArgumentOperation());
  expect(first.status, first.status === 'ready' ? '' : first.reason).toBe('ready');
  expect(second.status, second.status === 'ready' ? '' : second.reason).toBe('ready');
  if (first.status !== 'ready' || second.status !== 'ready') throw Error('Selected closure capture refused');
  expect(Object.values(later.published.diagnostics.snapshot!.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(2);
  expect(second.intent.owner.auxiliaries).toHaveLength(1);
  // The order of independent siblings follows each checked proof, which depends on the snapshot; the closure itself does not.
  const closure = (intent: typeof first.intent) => intent.nodes.map((node) => stableKey({ rule: node.rule, binding: node.binding })).sort();
  expect(closure(second.intent)).toEqual(closure(first.intent));
  expect(second.intent.owner.auxiliaries).toEqual(first.intent.owner.auxiliaries);
  expect(second.publication.solution.answerTex).toBe(first.publication.solution.answerTex);
});

it('keeps a selected mathematical witness when a teacher rename reserves its former auxiliary alias', () => {
  const fixture = incrementalGeometryFixtures[0],
    input = fixture.input();
  const solved = solve('angle-planes', input),
    captured = captureArgument('angle-planes', input, solved, createArgumentOperation());
  if (captured.status !== 'ready' || !solved.ok || solved.diagnostics?.kind !== 'semantic-proof') throw Error('Missing selected witness');
  const pin = captured.intent.owner.names![0],
    scene = structuredClone(input.scene!);
  scene.points.find((point) => point.id === 'B')!.name = pin.name;
  const renamed = {
    ...input,
    scene,
    allPoints: input.allPoints?.map((point) => (point.id === 'B' ? { ...point, name: pin.name } : point)),
    slots: Object.fromEntries(
      Object.entries(input.slots).map(([key, points]) => [
        key,
        points.map((point) => (point.id === 'B' ? { ...point, name: pin.name } : point)),
      ]),
    ),
  };
  vi.spyOn(search, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('No selected proof rediscovery');
  });
  const restored = reconstructArgument('angle-planes', renamed, captured.intent, createArgumentOperation());
  expect(restored.status, restored.status === 'published' ? '' : restored.reason).toBe('published');
  if (restored.status !== 'published') throw Error(restored.reason);
  expect(restored.argumentIdentity).toBe(argumentIntentIdentity(captured.intent));
  expect(proofSemanticSignature(restored.diagnostics.proof)).toBe(proofSemanticSignature(solved.diagnostics.proof));
  expect(restored.diagnostics.names?.B).toBe(pin.name);
  expect(restored.diagnostics.names?.[pin.point]).not.toBe(pin.name);
});
