/**
 * Per-user quotas.
 *
 * The numbers live here, not in `src/app/cloudLimits.ts`: the client does not need them for a
 * single check — the quota is checked only in the same transaction as the write, because
 * otherwise two simultaneous writes would slip past it together. The very existence of these
 * two quotas is accepted, while their values are a proposal and change without editing the contract.
 *
 * The rule by which they were chosen: **a quota is admissible only where the teacher has a way
 * to work it off.** Scenes can be deleted, so the limit is surmountable and running into it is
 * a temporary nuisance. The bytes of publications are not in the quota at all: a publication
 * cannot be withdrawn, and including them in the limit would one day shut a person's saving of
 * scenes for good.
 */

/** A school year is about 200 lessons; 500 leaves headroom and bounds the full pull. */
export const QUOTA_SCENES = 500;

/** The total bytes of `payload` of live `documents` rows — scenes and the draft together. */
export const QUOTA_BYTES = 128 * 1024 * 1024;

export function quotaScenesMessage(): string {
  return (
    `В облаке уже ${QUOTA_SCENES} сцен — это предел одной библиотеки. Работа сохранена локально: ` +
    'удалите ненужные задачи и отправьте её заново из списка неотправленных.'
  );
}

export function quotaBytesMessage(): string {
  const mib = Math.round(QUOTA_BYTES / (1024 * 1024));
  return (
    `Библиотека заняла в облаке весь отведённый объём — ${mib} МиБ. Работа сохранена локально: ` +
    'удалите самые тяжёлые задачи и отправьте её заново из списка неотправленных.'
  );
}
