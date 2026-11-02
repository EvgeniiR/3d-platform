/** Track only updates the framework has actually dispatched, including across resetModules. */
export class TaskAcknowledgements {
  private pending = new Set<Promise<void>>();
  private failed = false;
  private error: unknown;

  track(promise: Promise<void>): Promise<void> {
    this.pending.add(promise);
    void promise.then(
      () => this.pending.delete(promise),
      (error: unknown) => {
        this.pending.delete(promise);
        this.failed = true;
        this.error = error;
      },
    );
    // The runner still receives the original rejection, and a later drain cannot lose it.
    return promise;
  }

  async drain(): Promise<void> {
    do {
      if (this.failed) throw this.error;
      await Promise.all([...this.pending]);
    } while (this.pending.size);
    if (this.failed) throw this.error;
  }
}

const BRIDGE = Symbol.for('3d-platform.test.task-acknowledgements');
export function installAcknowledgements(acknowledgements: TaskAcknowledgements): () => void {
  const previous = Reflect.get(globalThis, BRIDGE);
  Reflect.set(globalThis, BRIDGE, acknowledgements);
  return () => {
    if (Reflect.get(globalThis, BRIDGE) === acknowledgements) {
      if (previous === undefined) Reflect.deleteProperty(globalThis, BRIDGE);
      else Reflect.set(globalThis, BRIDGE, previous);
    }
  };
}

export async function drainAcknowledgements(): Promise<void> {
  const acknowledgements = Reflect.get(globalThis, BRIDGE) as TaskAcknowledgements | undefined;
  await acknowledgements?.drain();
}
