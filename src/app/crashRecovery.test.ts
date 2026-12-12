import { describeError, DEVELOPER_ADDRESS, developerMailto } from './crashMessage';
import { describe, expect, it } from 'vitest';

import {
  consumeCleanStart,
  crashRepeats,
  notePageStart,
  recordCrash,
  REPEAT_WINDOW_MS,
  requestCleanStart,
  type SessionStore,
} from './crashRecovery';

function memoryStore(): SessionStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

/** A storage the browser refuses: every access throws, as with blocked site data. */
const blocked: SessionStore = {
  getItem: () => {
    throw new DOMException('blocked', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('blocked', 'SecurityError');
  },
  removeItem: () => {
    throw new DOMException('blocked', 'SecurityError');
  },
};

const MINUTE = 60_000;

describe('repeated crash detection', () => {
  it('counts a crash soon after the reload that followed a crash as a repeat', () => {
    const storage = memoryStore();
    recordCrash(storage, 1_000);
    notePageStart(storage, 5_000);

    expect(crashRepeats(storage, 5_000 + 10_000)).toBe(true);
    expect(crashRepeats(storage, 5_000 + REPEAT_WINDOW_MS)).toBe(true);
  });

  it('measures the window from the reload, not from the first crash', () => {
    const storage = memoryStore();
    recordCrash(storage, 0);
    // The teacher read the crash screen for ten minutes before reloading.
    notePageStart(storage, 10 * MINUTE);

    expect(crashRepeats(storage, 11 * MINUTE)).toBe(true);
    expect(crashRepeats(storage, 10 * MINUTE + REPEAT_WINDOW_MS + 1)).toBe(false);
  });

  it('treats a first crash in the tab as new', () => {
    const storage = memoryStore();
    notePageStart(storage, 0);

    expect(crashRepeats(storage, 1_000)).toBe(false);
  });

  it('treats a crash on the page that crashed first as new until a reload happens', () => {
    const storage = memoryStore();
    recordCrash(storage, 1_000);

    expect(crashRepeats(storage, 2_000)).toBe(false);
  });

  it('forgets the crash once a later page has loaded after the reload', () => {
    const storage = memoryStore();
    recordCrash(storage, 0);
    notePageStart(storage, 1_000);
    // The board worked; the teacher reloaded again for an unrelated reason.
    notePageStart(storage, 30_000);

    expect(crashRepeats(storage, 40_000)).toBe(false);
    expect(storage.data.size).toBe(0);
  });

  it('starts over from each crash: a third crash after a second reload is a repeat again', () => {
    const storage = memoryStore();
    recordCrash(storage, 0);
    notePageStart(storage, 1_000);
    expect(crashRepeats(storage, 2_000)).toBe(true);
    recordCrash(storage, 2_000);
    notePageStart(storage, 3_000);

    expect(crashRepeats(storage, 4_000)).toBe(true);
  });

  it('ignores a damaged record', () => {
    for (const raw of ['{', 'null', '"text"', '{"crashedAt":"soon"}', '{"reloadedAt":5}']) {
      const storage = memoryStore();
      storage.setItem('stereometry:crash', raw);
      notePageStart(storage, 1_000);
      expect(crashRepeats(storage, 2_000)).toBe(false);
    }
  });

  it('answers «not repeated» without storage, and never throws', () => {
    for (const storage of [null, blocked]) {
      expect(() => notePageStart(storage, 0)).not.toThrow();
      expect(() => recordCrash(storage, 0)).not.toThrow();
      expect(crashRepeats(storage, 0)).toBe(false);
    }
  });
});

describe('clean start request', () => {
  it('is consumed exactly once', () => {
    const storage = memoryStore();
    expect(requestCleanStart(storage)).toBe(true);

    expect(consumeCleanStart(storage)).toBe(true);
    expect(consumeCleanStart(storage)).toBe(false);
  });

  it('is absent unless requested', () => {
    expect(consumeCleanStart(memoryStore())).toBe(false);
  });

  it('reports that it could not be written when storage is refused', () => {
    expect(requestCleanStart(null)).toBe(false);
    expect(requestCleanStart(blocked)).toBe(false);
    expect(consumeCleanStart(blocked)).toBe(false);
  });

  it('is not acted on when it cannot be removed, so it cannot fire on every load', () => {
    const storage = memoryStore();
    requestCleanStart(storage);
    const stuck: SessionStore = {
      ...storage,
      removeItem: () => {
        throw new Error('quota');
      },
    };

    expect(consumeCleanStart(stuck)).toBe(false);
  });
});

describe('error description', () => {
  it('names the kind and the message of an error', () => {
    expect(describeError(new TypeError('x is undefined'))).toBe('TypeError: x is undefined');
    expect(describeError(new RangeError(''))).toBe('RangeError');
    expect(describeError('plain text')).toBe('plain text');
  });

  it('keeps a long message to one bounded line', () => {
    const text = describeError(new Error('a'.repeat(2_000)));
    expect(text.length).toBeLessThanOrEqual(520);
    expect(text.endsWith('…')).toBe(true);
  });

  it('survives a value that cannot be turned into text', () => {
    const hostile = {
      toString() {
        throw new Error('no');
      },
    };
    expect(describeError(hostile)).toBe('Неизвестная ошибка');
  });
});

describe('letter to the developer', () => {
  it('goes to the published contact and carries only the error and the build', () => {
    const link = developerMailto('TypeError: x is undefined', 'build-42');
    const url = new URL(link);

    expect(url.protocol).toBe('mailto:');
    expect(url.pathname).toBe(DEVELOPER_ADDRESS);
    const subject = decodeURIComponent(/subject=([^&]*)/.exec(link)![1]);
    const body = decodeURIComponent(/body=([^&]*)/.exec(link)![1]);
    expect(subject).toBe('Ошибка на площадке «Стереометрия»');
    expect(body).toBe('Ошибка: TypeError: x is undefined\r\nВерсия площадки: build-42\r\n');
  });

  it('encodes characters that would otherwise end a field', () => {
    const link = developerMailto('a&b=c?d#e', 'x');
    expect(link).not.toContain('a&b');
    expect(decodeURIComponent(/body=([^&]*)/.exec(link)![1])).toContain('a&b=c?d#e');
  });
});
