import { describe, expect, it } from 'vitest';
import { BROWSER_RUNTIME_CASES, browserRuntimeFixture } from '../../e2e/solver-runtime-cases';
import { parseDocument } from './persist';
import { toDocumentState } from './store';

describe('frozen native-browser runtime source documents', () => {
  it.each(BROWSER_RUNTIME_CASES)('imports $task/$method without losing the authored source', (entry) => {
    const fixture = browserRuntimeFixture(entry);
    const document = toDocumentState(fixture.state);
    const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
    expect(parsed.ok ? [] : parsed.errors).toEqual([]);
    if (!parsed.ok) return;
    expect(parsed.document.scene).toEqual(document.scene);
    expect(parsed.document.slots).toMatchObject(document.slots);
    expect(parsed.document.solutionMethod).toBe(entry.method);
    if (entry.membership === 'held-out') {
      expect(parsed.document.statement).toEqual({ mode: 'scene', edited: true, nodes: fixture.state.statement.nodes });
      expect(parsed.document.scene.points.map(({ name }) => name)).toEqual(['N1', 'M1', 'L1', 'K1', 'N', 'M', 'L', 'K']);
    } else {
      expect(parsed.document.statement).toEqual({ mode: 'generated', generator: { kind: 'library', taskId: entry.task } });
    }
  });
});
