/**
 * The text of the letters.
 *
 * Three, all about one thing: access to an account through a link. There are no mailings or
 * notifications, so there is no queue, no unsubscribe and no templating engine here. They live
 * apart from the routes because they are the only thing a teacher reads from the platform
 * outside its interface: tone and accuracy matter more than convenience of calling. Each
 * explains why it came and what to do if it was not expected — otherwise it looks like a
 * hacking attempt, which it may well be.
 *
 * The link carries the token in the hash: what comes after `#` the browser sends neither in
 * `Referer` nor to the server log, and the form is drawn by the client anyway.
 */

import { authSubjectPath, type AuthSubject } from '../auth/subjects';
import type { Letter } from './mailer';
import type { AppLocale } from '../../src/i18n/locale';

const subjectNames = {
  stereometry: { en: 'Solid geometry', ru: 'Стереометрия', workspaceRu: 'площадке для стереометрии' },
  motion: { en: 'Motion', ru: 'Движение', workspaceRu: 'площадке «Движение»' },
} satisfies Record<AuthSubject, Record<AppLocale | 'workspaceRu', string>>;

function letterContent(origin: string, token: string, subject: AuthSubject, locale: AppLocale, action: 'confirm' | 'reset') {
  const names = subjectNames[subject];
  return {
    prefix: `MathPlatform · ${names[locale]}:`,
    workspaceRu: names.workspaceRu,
    link: `${origin}${authSubjectPath(subject, locale)}#${action}=${encodeURIComponent(token)}`,
  };
}

/**
 * “Set your password” — the letter of `send-link`, the entry point of password recovery.
 *
 * The same text for an unknown address and a known one except for the occasion line: the
 * password is set by whoever received the letter, and nobody else.
 */
export function setPasswordLetter(
  to: string,
  origin: string,
  token: string,
  isNew: boolean,
  locale: AppLocale = 'ru',
  subject: AuthSubject = 'stereometry',
): Letter {
  const { prefix, workspaceRu, link } = letterContent(origin, token, subject, locale, 'reset');
  if (locale === 'en') {
    return {
      to,
      subject: isNew ? `${prefix} set your password` : `${prefix} reset your password`,
      text: [
        'Hello,',
        '',
        isNew
          ? 'A request was made to create a MathPlatform account using this email address.'
          : 'A password reset was requested for the MathPlatform account associated with this email address.',
        'Use the link below to set your password and sign in:',
        '',
        link,
        '',
        'This link expires in one hour and can be used only once.',
        '',
        'If you did not request this email, you can ignore or delete it.',
        'Nothing has changed. This request cannot give anyone access to your account unless the link is used.',
      ].join('\n'),
    };
  }
  return {
    to,
    subject: isNew ? `${prefix} задайте пароль` : `${prefix} восстановление доступа`,
    text: [
      'Здравствуйте!',
      '',
      isNew ? `Этот адрес указали при регистрации на ${workspaceRu}.` : 'Кто-то попросил восстановить доступ к аккаунту с этим адресом.',
      'Чтобы войти, задайте пароль:',
      '',
      link,
      '',
      'Ссылка работает час и срабатывает один раз.',
      '',
      'Если это были не вы — просто удалите письмо. Пока по ссылке не перешли, ничего не',
      'изменилось: без неё аккаунтом с вашим адресом воспользоваться нельзя.',
    ].join('\n'),
  };
}

/**
 * “Confirm your registration” — the letter of `register` for an address nobody has proved yet.
 *
 * The link confirms the address and signs in with the password typed in the form, but only in
 * the browser that submitted the form; elsewhere it asks for a password (`POST /api/auth/confirm`).
 * The text says only what is certain for the reader: someone registered with this address,
 * and nothing changes without the link.
 */
export function registrationLetter(to: string, origin: string, token: string, locale: AppLocale, subject: AuthSubject): Letter {
  const { prefix, workspaceRu, link } = letterContent(origin, token, subject, locale, 'confirm');
  if (locale === 'en') {
    return {
      to,
      subject: `${prefix} confirm your email address`,
      text: [
        'Hello,',
        '',
        'Someone registered on MathPlatform using this email address.',
        'Open the link below to confirm the address and sign in:',
        '',
        link,
        '',
        'This link expires in one hour and can be used only once.',
        '',
        'If it was not you, delete this email. Nothing changes without the link:',
        'no one can use an account with your address.',
      ].join('\n'),
    };
  }
  return {
    to,
    subject: `${prefix} подтвердите адрес`,
    text: [
      'Здравствуйте!',
      '',
      `Кто-то зарегистрировался на ${workspaceRu} с этим адресом почты.`,
      'Чтобы подтвердить адрес и войти, откройте ссылку:',
      '',
      link,
      '',
      'Ссылка работает час и срабатывает один раз.',
      '',
      'Если это были не вы — просто удалите письмо. Без перехода по ссылке ничего не',
      'изменится: аккаунтом с вашим адресом воспользоваться нельзя.',
    ].join('\n'),
  };
}

/**
 * “You already have an account” — the letter of `register` for an address that is verified.
 *
 * The password typed in the registration form was not stored and is not applied; the only way
 * in offered here is to set a new one by the link, which is the ordinary recovery.
 */
export function accountExistsLetter(to: string, origin: string, token: string, locale: AppLocale, subject: AuthSubject): Letter {
  const { prefix, workspaceRu, link } = letterContent(origin, token, subject, locale, 'reset');
  if (locale === 'en') {
    return {
      to,
      subject: `${prefix} you already have an account`,
      text: [
        'Hello,',
        '',
        'Someone tried to register on MathPlatform using this email address, but an account with this address already exists.',
        'If you forgot your password, set a new one with the link below:',
        '',
        link,
        '',
        'This link expires in one hour and can be used only once.',
        '',
        'If it was not you, delete this email. Your account and password are unchanged.',
      ].join('\n'),
    };
  }
  return {
    to,
    subject: `${prefix} аккаунт уже существует`,
    text: [
      'Здравствуйте!',
      '',
      `Кто-то пытался зарегистрироваться на ${workspaceRu} с этим адресом, но аккаунт с ним уже есть.`,
      'Если вы забыли пароль, задайте новый по ссылке:',
      '',
      link,
      '',
      'Ссылка работает час и срабатывает один раз.',
      '',
      'Если это были не вы — просто удалите письмо. Аккаунт и пароль остались прежними.',
    ].join('\n'),
  };
}
