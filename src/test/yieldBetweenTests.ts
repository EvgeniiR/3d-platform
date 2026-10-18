import { beforeEach } from 'vitest';
import { yieldSweep } from './sweep';

// Shared module workers must also deliver messages between successive synchronous tests.
beforeEach(yieldSweep);
