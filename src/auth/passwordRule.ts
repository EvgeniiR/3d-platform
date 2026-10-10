/**
 * The length rule for a new password, shared by the sign-in forms and the server.
 *
 * It lives under `src/` because the server already imports shared limits from here
 * (`src/app/cloudLimits.ts` is the precedent): one number, so the hint under the field and the
 * server's refusal cannot drift apart.
 *
 * The lower bound is a length, not a set of characters. A requirement of "a capital, a digit
 * and a sign" makes people write `Password1!` and put passwords on a slip of paper, while
 * adding almost no strength. The upper bound is needed not for strength but so that a
 * megabyte string does not occupy the processor on a function that is slow by design.
 */
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 200;

/** Counted in characters, not UTF-16 units: a password with an emoji is not shorter than it looks. */
export function passwordLength(password: string): number {
  return [...password].length;
}
