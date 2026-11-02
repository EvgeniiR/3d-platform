import { spawn } from 'node:child_process';

/** Capture a dedicated child group without occupying the test worker's event loop. */
export function capturedProcess(command: string, args: readonly string[], maxBuffer = 64 * 1024 * 1024) {
  const grouped = process.platform !== 'win32';
  const child = spawn(command, args, { detached: grouped, stdio: ['ignore', 'pipe', 'pipe'] });
  let closed = false,
    error: unknown;
  const terminate = () => {
    if (closed || !child.pid) return;
    try {
      if (grouped) process.kill(-child.pid, 'SIGTERM');
      else child.kill();
    } catch (reason) {
      if ((reason as NodeJS.ErrnoException).code !== 'ESRCH') throw reason;
    }
  };
  let finish!: () => void;
  const closure = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const result = new Promise<{ stdout: string; stderr: string; status: number | null; signal: NodeJS.Signals | null }>(
    (resolve, reject) => {
      const stdout: Buffer[] = [],
        stderr: Buffer[] = [];
      const bytes = { stdout: 0, stderr: 0 };
      const collect = (stream: 'stdout' | 'stderr', target: Buffer[], chunk: Buffer) => {
        bytes[stream] += chunk.length;
        if (bytes[stream] > maxBuffer) {
          error ??= Error(`Child process ${stream} exceeds ${maxBuffer} bytes`);
          terminate();
        } else target.push(chunk);
      };
      child.stdout.on('data', (chunk: Buffer) => collect('stdout', stdout, chunk));
      child.stderr.on('data', (chunk: Buffer) => collect('stderr', stderr, chunk));
      child.once('error', (reason) => {
        error = reason;
      });
      child.once('close', (status, signal) => {
        closed = true;
        finish();
        if (error) reject(error);
        else resolve({ stdout: Buffer.concat(stdout).toString('utf8'), stderr: Buffer.concat(stderr).toString('utf8'), status, signal });
      });
    },
  );
  return {
    result,
    stdout: child.stdout,
    kill: async () => {
      terminate();
      await closure;
    },
  };
}
