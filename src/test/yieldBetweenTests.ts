import { beforeEach } from 'vitest';

// Long synchronous sweeps run test after test without returning to the event loop, so the worker
// cannot answer its RPC to the main process and vitest reports «Timeout calling onTaskUpdate».
// One macrotask between tests lets the worker reply; no single test runs anywhere near the limit.
beforeEach(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
