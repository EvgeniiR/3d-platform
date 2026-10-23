/** The public ephemeral Explorer entry. Live handles are never reconstructed from stored views. */
import { createApqProvider } from './apqProvider';
import { probeSolutionExploration } from './admission';
import { createGuidedSession } from './session';
import type { ExplorationAdmission, ExplorationRequest } from './types';

export { probeSolutionExploration } from './admission';

export * from './types';
export type { ApqMathAction, ApqQuantity } from './apqProjection';

export function createSolutionExploration(request: ExplorationRequest): ExplorationAdmission {
  const support = probeSolutionExploration(request);
  if (!support.supported) return { status: 'unsupported', reason: support.reason };
  try {
    return { status: 'ready', session: createGuidedSession(createApqProvider(request)) };
  } catch {
    return { status: 'unsupported', reason: 'input' };
  }
}
