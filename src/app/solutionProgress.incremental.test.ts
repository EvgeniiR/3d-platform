import { expect, it } from 'vitest';
import { incrementalGeometryFixtures } from '../solve/planning/incrementalGeometryFixtures.testSupport';
import { solve } from '../solve/solvers';
import { captureArgument, createArgumentOperation } from '../solve/argumentSelection';
import { decodeSchoolProofExplorationProgress } from './solutionProgressSchoolProofCodec';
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
  const intent = {
    version: 'guided-solution-exploration-v1',
    profile: 'checked-school-proof-v1',
    actions: 'school-proof-moves-v2',
    method: 'synthetic',
    history: [],
    argument: captured.intent,
  };
  const decoded = decodeSchoolProofExplorationProgress(JSON.parse(JSON.stringify(intent)));
  expect(decoded.status).toBe('ready');
  if (decoded.status !== 'ready') throw Error(decoded.reason);
  expect(decoded.progress.argument).toEqual(captured.intent);
  const changed = {
    ...intent,
    argument: { ...intent.argument, nodes: intent.argument.nodes.map((node, index) => (index ? node : { ...node, revision: -1 })) },
  };
  expect(decodeSchoolProofExplorationProgress(changed).status).toBe('refused');
  const document = toDocumentState({ ...createInitialState(), scene: input.scene! });
  expect(DOCUMENT_VERSION).toBe(34);
  const old = parseDocument({ ...document, version: 31 });
  expect(old.ok && old.document.version).toBe(DOCUMENT_VERSION);
  const future = parseDocument({ ...document, version: DOCUMENT_VERSION + 1 });
  expect(future.ok).toBe(false);
});
