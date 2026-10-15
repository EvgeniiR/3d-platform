/**
 * The task book a sweep walks: all of it in the full tier, three tasks of every kind in the
 * fast one. A sample by kind cannot drop a kind of task, which a sample by position could.
 * `atLeast` shrinks the lower bounds of a sweep's aggregate checks with the sample.
 */
import { boundFor, sampledPerGroup } from '../test/tier';
import { LIBRARY } from './library';

export const BOOK = sampledPerGroup(LIBRARY, (task) => task.kind, 3);
export const atLeast = (full: number): number => boundFor(full, Math.ceil(LIBRARY.length / BOOK.length));
