import type { Topic } from './engine/topic';

const topics: Readonly<Record<string, () => Promise<{ topic: Topic }>>> = {
  projection: () => import('./topics/projection/topic'),
  sections: () => import('./topics/sections/topic'),
  angles: () => import('./topics/angles/topic'),
  distances: () => import('./topics/distances/topic'),
  volume: () => import('./topics/volume/topic'),
  paths: () => import('./topics/paths/topic'),
  coordinates: () => import('./topics/coordinates/topic'),
};

/** A URL selects one published show. Unknown ids, including inherited property names, stay unknown. */
export function loadTopic(id: string): Promise<Topic> | null {
  return Object.hasOwn(topics, id) ? topics[id]().then((module) => module.topic) : null;
}
