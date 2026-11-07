import type { Topic } from './engine/topic';

const TOPICS: Readonly<Record<string, () => Promise<Topic>>> = {
  projection: () => import('./topics/projection/topic').then((module) => module.topic),
};

/** The topic of an address, or `null` when no presentation has this id. The id comes from the URL, so `__proto__` is just an unknown id. */
export function loadTopic(id: string): Promise<Topic> | null {
  return Object.hasOwn(TOPICS, id) ? TOPICS[id]() : null;
}
