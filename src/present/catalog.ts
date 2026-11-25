import type { Topic } from './engine/topic';

interface PresentationRoute {
  readonly load: () => Promise<{ topic: Topic }>;
  readonly entryStep?: string;
}

const loadSections = () => import('./topics/sections/topic');

const routes: Readonly<Record<string, PresentationRoute>> = {
  projection: { load: () => import('./topics/projection/topic') },
  sections: { load: loadSections },
  'sections-by-traces': { load: loadSections, entryStep: 'projection' },
  angles: { load: () => import('./topics/angles/topic') },
  distances: { load: () => import('./topics/distances/topic') },
  volume: { load: () => import('./topics/volume/topic') },
  paths: { load: () => import('./topics/paths/topic') },
  coordinates: { load: () => import('./topics/coordinates/topic') },
};

/** A URL selects one published show. Unknown ids, including inherited property names, stay unknown. */
export function loadPresentation(id: string): Promise<{ topic: Topic; entryStep?: string }> | null {
  if (!Object.hasOwn(routes, id)) return null;
  const { load, entryStep } = routes[id];
  return load().then(({ topic }) => ({ topic, entryStep }));
}
