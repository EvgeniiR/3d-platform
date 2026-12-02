import { expect, it } from 'vitest';
import { incrementalGeometryFixtures } from '../solve/planning/incrementalGeometryFixtures.testSupport';
import { solve } from '../solve/solvers';
import { captureArgument, createArgumentOperation } from '../solve/argumentSelection';
import { parseArgumentIntent } from '../solve/argumentSelection/codec';
import { DOCUMENT_VERSION } from './document';
import { createInitialState, toDocumentState } from './store';
import { parseDocument } from './persist';

it('keeps bounded argument choices through the document migration and rejects malformed selectors as unreadable progress', () => {
  const fixture = incrementalGeometryFixtures[0],
    input = fixture.input();
  const published = solve('angle-planes', input);
  const captured = captureArgument('angle-planes', input, published, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? undefined : captured.reason).toBe('ready');
  if (captured.status !== 'ready') throw Error(captured.status);
  const decoded = parseArgumentIntent(JSON.parse(JSON.stringify(captured.intent)));
  expect(decoded.status).toBe('ready');
  if (decoded.status !== 'ready') throw Error(decoded.reason);
  expect(decoded.intent).toEqual(captured.intent);
  const changed = { ...captured.intent, nodes: captured.intent.nodes.map((node, index) => (index ? node : { ...node, revision: -1 })) };
  expect(parseArgumentIntent(changed).status).toBe('invalid');
  const document = toDocumentState({ ...createInitialState(), scene: input.scene! });
  expect(document.version).toBe(DOCUMENT_VERSION);
  const old = parseDocument({ ...document, version: 31 });
  expect(old.ok && old.document.version).toBe(DOCUMENT_VERSION);
  const future = parseDocument({ ...document, version: DOCUMENT_VERSION + 1 });
  expect(future.ok).toBe(false);
});
