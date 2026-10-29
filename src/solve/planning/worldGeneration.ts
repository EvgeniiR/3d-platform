/** Fair grounding of independent admitted worlds under a bounded number of resident frontiers. */
import type { CompiledGoalGraph, GoalGraphJob } from './goalGraph';
import type { GenerationEvent } from './generationSession';

export interface GroundingWorld<T> {
  readonly id: string;
  /** Undefined is a rejected domain admission, never a resource cutoff. */
  open(): { readonly job?: GoalGraphJob; readonly work: number; readonly pause?: string; finish?(graph: CompiledGoalGraph): T } | undefined;
}
export interface WorldGrounding<T> {
  append(worlds: readonly GroundingWorld<T>[]): void;
  /** One fair compiler turn while declaration readers may still append more worlds. */
  turn(): Generator<GenerationEvent<T>, void>;
  finish(): Generator<GenerationEvent<T>, void>;
  readonly resourcePause: string | undefined;
}

/** The target is a reconstruction scheduling hint; only independently declared worlds may enter. */
export function createWorldGrounding<T>(target?: string | (() => string | undefined), residentFrontiers = 4): WorldGrounding<T> {
  if (!Number.isSafeInteger(residentFrontiers) || residentFrontiers < 1) throw Error('Invalid grounding residency');
  const queued: GroundingWorld<T>[] = [];
  const active = new Map<GroundingWorld<T>, { readonly compilation: NonNullable<ReturnType<GroundingWorld<T>['open']>>; pause?: string }>();
  let resourcePause: string | undefined;
  const pause = () => {
    resourcePause = `world-frontiers:${[...new Set([...active.values()].map((state) => state.pause))].join(',')}`;
  };
  function* turn(allowOtherWorlds: boolean): Generator<GenerationEvent<T>, void> {
    if (resourcePause) return;
    const requestedTarget = typeof target === 'function' ? target() : target;
    const requested = requestedTarget ? queued.findIndex((world) => world.id === requestedTarget) : -1;
    // During targeted reconstruction, ordinary worlds wait until the target's reader closes or all declarations finish.
    if (queued.length && active.size < residentFrontiers && (allowOtherWorlds || !requestedTarget || requested >= 0)) {
      const [world] = queued.splice(requested >= 0 ? requested : 0, 1),
        compilation = world.open();
      if (compilation) active.set(world, { compilation, ...(compilation.pause ? { pause: compilation.pause } : {}) });
      yield { kind: 'work', used: Math.max(1, compilation?.work ?? 1) };
    }
    for (const [world, state] of active) {
      if (state.pause) continue;
      const job = state.compilation.job;
      if (!job) throw Error('Unpaused world has no grounding cursor');
      const before = job.examined,
        completed = job.resume(64);
      yield { kind: 'work', used: Math.max(1, job.examined - before) };
      if (job.resourcePause.length) {
        state.pause = job.resourcePause.join('-');
      } else if (completed) {
        if (!state.compilation.finish) throw Error('Completed world has no declaration formatter');
        yield { kind: 'plan', plan: state.compilation.finish(completed) };
        active.delete(world);
      }
    }
    if (active.size >= residentFrontiers && [...active.values()].every((state) => !!state.pause)) {
      pause();
      yield { kind: 'resource-pause', reason: resourcePause! };
      // Active cursors and unopened descriptors remain in this suspended frame.
      if (active.size || queued.length) return;
    }
  }
  return {
    append(worlds) {
      queued.push(...worlds);
    },
    turn: () => turn(false),
    *finish() {
      while (!resourcePause && (queued.length || active.size)) {
        yield* turn(true);
        if (!resourcePause && !queued.length && active.size && [...active.values()].every((state) => !!state.pause)) {
          pause();
          yield { kind: 'resource-pause', reason: resourcePause! };
          if (active.size) return;
        }
      }
    },
    get resourcePause() {
      return resourcePause;
    },
  };
}

/** A capped world retains its cursor while other worlds continue; only aggregate residency pauses the producer. */
export function* groundWorlds<T>(
  worlds: readonly GroundingWorld<T>[],
  target?: string | (() => string | undefined),
  residentFrontiers = 4,
): Generator<GenerationEvent<T>, void> {
  const scheduler = createWorldGrounding<T>(target, residentFrontiers);
  scheduler.append(worlds);
  yield* scheduler.finish();
}
