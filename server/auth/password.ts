/**
 * Storing and checking passwords.
 *
 * The algorithm is `scrypt` from the Node standard library. It was chosen not as the best
 * possible (argon2id is considered preferable) but as sufficient and not requiring a
 * dependency with a native build: a package with a binary module would have to be built in the
 * image and updated separately, and that is exactly the work a platform with one maintainer
 * must not have. `scrypt` in the stdlib is tested, does not break on a Node version change
 * and requires memory, which is what makes brute force expensive.
 *
 * The parameters are written into the hash string itself. This is not an ornament of the
 * format: when `COST` grows in a few years, old hashes must keep being verified with their
 * old parameters, otherwise rolling out the new cost would cut off everyone who has not
 * changed their password.
 */

import { type ScryptOptions, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

// Our own wrapper instead of `promisify`: that picks the overload without the cost parameters,
// and the hash would silently be computed with the defaults, not with those set below.
function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error); else resolve(key);
    });
  });
}

/** 2^15 — about 32 MiB of memory and tens of milliseconds per check. */
const COST = 2 ** 15;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_BYTES = 32;
const SALT_BYTES = 16;
/** Twice the required `128 * N * r`: without headroom Node refuses on `maxmem`. */
const MAX_MEMORY = 2 * 128 * COST * BLOCK_SIZE;

/**
 * The lower bound is a length, not a set of characters. A requirement of "a capital, a digit
 * and a sign" makes people write `Password1!` and put passwords on a slip of paper, while
 * adding almost no strength. The upper bound is needed not for strength but so that a
 * megabyte string does not occupy the processor on a function that is slow by design.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 200;

export function passwordProblem(password: string): string | null {
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) {
    return `Пароль короче ${PASSWORD_MIN_LENGTH} символов. Длина здесь важнее сложности: возьмите несколько слов подряд.`;
  }
  if (length > PASSWORD_MAX_LENGTH) return `Пароль длиннее ${PASSWORD_MAX_LENGTH} символов.`;
  return null;
}

/** A string like `scrypt$32768$8$1$<salt>$<key>`; the password itself never gets into it. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, KEY_BYTES, {
    N: COST, r: BLOCK_SIZE, p: PARALLELISM, maxmem: MAX_MEMORY,
  });
  return ['scrypt', COST, BLOCK_SIZE, PARALLELISM, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/**
 * A hash that no password matches.
 *
 * It is needed where there is nothing to check: there is no address at all or the account has
 * no password set. Without it a refusal would come back instantly and a success after the tens
 * of milliseconds of `scrypt`, and the difference in response time would tell anyone who wants
 * to know whether this teacher has an account here. Exactly what the form's identical answer
 * text is for.
 *
 * It is computed once on first use and reused: it has no strength of its own and must not —
 * it exists only to spend the same amount of time.
 */
let dummy: Promise<string> | null = null;

export function dummyPasswordHash(): Promise<string> {
  dummy ??= hashPassword(randomBytes(32).toString('base64url'));
  return dummy;
}

/**
 * Checking a password. Any fault in the hash string is `false`, not an exception: a corrupted
 * record or one of a foreign format means exactly the same as a wrong password, and these
 * outcomes must not be told apart outwardly.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, cost, blockSize, parallelism, salt, key] = parts;
  const expected = Buffer.from(key, 'base64url');
  if (expected.length === 0) return false;

  let actual: Buffer;
  try {
    actual = await scrypt(password, Buffer.from(salt, 'base64url'), expected.length, {
      N: Number(cost), r: Number(blockSize), p: Number(parallelism), maxmem: MAX_MEMORY,
    });
  } catch {
    return false;
  }
  // Constant-time comparison: the ordinary `===` on buffers gives away the length of the common
  // prefix through the response time, and that is a hint to someone guessing.
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
