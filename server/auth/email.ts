/**
 * An email address: normalization and validation.
 *
 * The validation is deliberately coarse — one `@`, non-empty parts, a dot in the domain and a
 * length limit. Full RFC 5322 validation is neither needed nor harmless: it accepts addresses
 * that people do not have, rejects ones that they do, and still proves nothing. The only real
 * proof is a letter that arrived, and we have that (`email_verified`).
 */

/** The limit from the schema (`users.email`): the mail protocol allows the same. */
export const EMAIL_MAX_LENGTH = 254;

/**
 * The form for storage and comparison. The case is folded entirely, the local part included:
 * by the standard it is case-sensitive, but no mail provider relies on that, whereas a
 * teacher who typed the address with a capital letter is met constantly.
 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isEmail(value: string): boolean {
  if (value.length < 3 || value.length > EMAIL_MAX_LENGTH) return false;
  if (/[\s<>,;"\\]/.test(value)) return false;
  const parts = value.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local.length === 0 || domain.length < 3) return false;
  // A domain without a dot is an internal network name, not an address a letter can reach from outside.
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
}
