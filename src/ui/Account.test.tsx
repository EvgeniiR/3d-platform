import { describe, expect, it } from 'vitest';

import { PASSWORD_MIN_LENGTH } from '../auth/passwordRule';
import { tr } from '../i18n/messages';
import { readConfirmToken, readResetToken } from './Account';

describe('tokens in the page address', () => {
  it('reads the registration token and not the recovery one', () => {
    expect(readConfirmToken('#confirm=abc_DEF-123')).toBe('abc_DEF-123');
    expect(readConfirmToken('#reset=abc')).toBeNull();
    expect(readResetToken('#confirm=abc')).toBeNull();
  });

  it('decodes percent-encoding and ignores neighbouring parameters', () => {
    expect(readConfirmToken('#confirm=a%2Bb&x=1')).toBe('a+b');
    expect(readConfirmToken('#x=1&confirm=tok')).toBe('tok');
    expect(readConfirmToken('')).toBeNull();
    expect(readConfirmToken('#p=publication')).toBeNull();
  });
});

describe('the password hint', () => {
  it('names the shared minimum in both languages', () => {
    expect(tr('Не короче {{0}} символов', [PASSWORD_MIN_LENGTH], 'ru')).toBe('Не короче 6 символов');
    expect(tr('Не короче {{0}} символов', [PASSWORD_MIN_LENGTH], 'en')).toBe('At least 6 characters');
    expect(tr('Пароль должен быть не короче {{0}} символов.', [PASSWORD_MIN_LENGTH], 'ru')).toBe(
      'Пароль должен быть не короче 6 символов.',
    );
  });
});
