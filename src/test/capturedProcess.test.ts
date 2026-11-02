import { expect, it, onTestFinished } from 'vitest';
import { capturedProcess } from './capturedProcess';

it('keeps both output streams and a failing child exit without blocking the worker', async () => {
  const child = capturedProcess(process.execPath, [
    '-e',
    "process.stdout.write('output'); process.stderr.write('diagnostic'); process.exitCode = 7",
  ]);
  onTestFinished(child.kill);
  await expect(child.result).resolves.toEqual({ stdout: 'output', stderr: 'diagnostic', status: 7, signal: null });
});
it('propagates process startup errors', async () => {
  const child = capturedProcess('/no-such-3d-platform-test-command', []);
  onTestFinished(child.kill);
  await expect(child.result).rejects.toMatchObject({ code: 'ENOENT' });
});
it('retains independent stdout and stderr budgets', async () => {
  const within = capturedProcess(process.execPath, ['-e', "process.stdout.write('1234'); process.stderr.write('5678')"], 4);
  onTestFinished(within.kill);
  await expect(within.result).resolves.toMatchObject({ stdout: '1234', stderr: '5678', status: 0 });
  const excess = capturedProcess(process.execPath, ['-e', "process.stdout.write('123456789')"], 4);
  onTestFinished(excess.kill);
  await expect(excess.result).rejects.toThrow('stdout exceeds 4 bytes');
});
it.skipIf(process.platform === 'win32')(
  'cancels and reaps the whole owned process group after observable nested-child readiness',
  async () => {
    const nested = "process.stdout.write(String(process.pid)+'\\n'); process.stdin.resume()";
    const parent = `const {spawn}=require('node:child_process'); const child=spawn(process.execPath,['-e',${JSON.stringify(nested)}],{stdio:['pipe','inherit','inherit']}); process.on('SIGTERM',()=>{}); child.once('exit',()=>process.exit(0));`;
    const child = capturedProcess(process.execPath, ['-e', parent]);
    onTestFinished(child.kill);
    let text = '';
    const pid = await new Promise<number>((resolve) =>
      child.stdout.on('data', (chunk: Buffer) => {
        text += chunk.toString();
        if (text.includes('\n')) resolve(Number(text.trim()));
      }),
    );
    expect(pid).toBeGreaterThan(0);
    await child.kill();
    await expect(child.result).resolves.toMatchObject({ status: 0, signal: null });
    expect(() => process.kill(pid, 0)).toThrowError(expect.objectContaining({ code: 'ESRCH' }));
  },
);
