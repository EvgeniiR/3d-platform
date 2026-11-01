import type { Page } from '@playwright/test';
import type { SolverCommand, SolverResponse } from '../src/app/solverProtocol';
import type { SolverRuntimeCommand, SolverRuntimeResponse } from '../src/app/solverRuntimeProtocol';
import type { Solution } from '../src/solve/types';

interface HeldMessage {
  id: number;
  key: string;
  type: SolverResponse['type'];
  worker: number;
  port?: number;
  methodLabels?: string[];
  solution?: Solution;
}
interface WorkerMessages {
  hold: boolean;
  urls: string[];
  terminated: number[];
  commands: { id: number; key: string; worker: number; port?: number }[];
  released: { worker: number; port: number }[];
  messages: HeldMessage[];
  release(id: number): void;
  failCurrent(): void;
}
export type WorkerWindow = Window & { solverWorkerMessages: WorkerMessages };

/** Control delivery/faults only: mathematical messages always originate in the built native worker. */
export async function controlWorkerMessages(page: Page, initiallyHeld = false): Promise<void> {
  await page.addInitScript((hold) => {
    const nativeWorker = window.Worker;
    const workers: Worker[] = [];
    const deliveries: { message: HeldMessage; deliver: () => void }[] = [];
    const messages: WorkerMessages = {
      hold,
      urls: [],
      terminated: [],
      commands: [],
      released: [],
      messages: [],
      release(id) {
        const ready = deliveries.filter((entry) => entry.message.id === id);
        for (const entry of ready) {
          deliveries.splice(deliveries.indexOf(entry), 1);
          entry.deliver();
        }
      },
      failCurrent() {
        const current = messages.commands.at(-1);
        const worker = current === undefined ? undefined : workers[current.worker];
        if (!worker?.onerror) throw new Error('No application worker error handler');
        // A deliberate transport-fault probe, kept separate from real-runtime measurements.
        worker.onerror.call(worker, new ErrorEvent('error', { message: 'Controlled solver transport fault' }));
      },
    };
    (window as unknown as WorkerWindow).solverWorkerMessages = messages;
    window.Worker = class extends nativeWorker {
      private listener: Worker['onmessage'] = null;
      private ordinal: number;
      private solver: boolean;
      private runtime: boolean;
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.ordinal = workers.length;
        workers.push(this);
        this.runtime = /\/solverRuntimeWorker-[^/]+\.js$/.test(String(url));
        this.solver = this.runtime || /\/solverWorker-[^/]+\.js$/.test(String(url));
        if (this.solver) messages.urls.push(String(url));
        this.addEventListener('message', (event: MessageEvent<SolverResponse | SolverRuntimeResponse>) => {
          const listener = this.listener;
          if (!listener) return;
          if (!this.solver) {
            listener.call(this, event);
            return;
          }
          const envelope = this.runtime ? (event.data as SolverRuntimeResponse) : undefined;
          if (envelope && envelope.channel !== 'solver') {
            listener.call(this, event);
            return;
          }
          const data = envelope ? (envelope.response as SolverResponse) : (event.data as SolverResponse);
          const outcome = data.type === 'selected' || data.type === 'methods' ? data.outcome : undefined;
          const message: HeldMessage = {
            id: data.id,
            worker: this.ordinal,
            ...(envelope ? { port: envelope.port } : {}),
            key: data.key,
            type: data.type,
            ...(data.type === 'methods' ? { methodLabels: data.methods.map((method) => method.label) } : {}),
            ...(outcome?.ok ? { solution: outcome.solution } : {}),
          };
          messages.messages.push(message);
          const deliver = () => listener.call(this, event);
          if (messages.hold) deliveries.push({ message, deliver });
          else deliver();
        });
      }
      override postMessage(command: SolverCommand | SolverRuntimeCommand) {
        if (this.runtime) {
          const envelope = command as SolverRuntimeCommand;
          if (envelope.type === 'release') messages.released.push({ worker: this.ordinal, port: envelope.port });
          else if (envelope.channel === 'solver')
            messages.commands.push({
              id: envelope.command.id,
              key: envelope.command.request.key,
              worker: this.ordinal,
              port: envelope.port,
            });
        } else if (this.solver) {
          const dedicated = command as SolverCommand;
          messages.commands.push({ id: dedicated.id, key: dedicated.request.key, worker: this.ordinal });
        }
        super.postMessage(command);
      }
      override terminate() {
        if (this.solver) messages.terminated.push(this.ordinal);
        super.terminate();
      }
      override get onmessage(): Worker['onmessage'] {
        return this.listener;
      }
      override set onmessage(listener: Worker['onmessage']) {
        this.listener = listener;
      }
    };
  }, initiallyHeld);
}
