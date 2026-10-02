/**
 * The text of the letter.
 *
 * The platform has one: "set a password". There are no mailings or notifications, so there is
 * no queue, no unsubscribe and no templating engine here. It lives apart from the routes
 * because it is the only thing a teacher reads from the platform outside its interface: tone
 * and accuracy matter more than convenience of calling. The letter explains why it came and
 * what to do if it was not expected — otherwise it looks like a hacking attempt, which it may
 * well be.
 *
 * The link carries the token in the hash: what comes after `#` the browser sends neither in
 * `Referer` nor to the server log, and the password form is drawn by the client anyway.
 */

import { APP_PATH } from '../appPath';
import type { Letter } from './mailer';
import type { AppLocale } from '../../src/i18n/locale';

/**
 * “Set your password” ("Set a password") — the only letter that opens access to an account.
 *
 * The same one both when creating an account and when recovering: in both cases the password
 * is set by whoever received the letter, and nobody else. So the text speaks about the action,
 * not about the occasion — otherwise one would have to explain a difference that does not exist.
 */
export function setPasswordLetter(to: string, origin: string, token: string, isNew: boolean, locale: AppLocale = 'ru'): Letter {
  if (locale === 'en') {
    const link = `${origin}${APP_PATH}?lang=en#reset=${encodeURIComponent(token)}`;
    return {
      to,
      subject: isNew ? 'MathPlatform · Solid geometry: set your password' : 'MathPlatform · Solid geometry: reset your password',
      text: [
        'Hello,', '',
        isNew ? 'A request was made to create a MathPlatform account using this email address.'
          : 'A password reset was requested for the MathPlatform account associated with this email address.',
        'Use the link below to set your password and sign in:', '', link, '',
        'This link expires in one hour and can be used only once.', '',
        'If you did not request this email, you can ignore or delete it.',
        'Nothing has changed. This request cannot give anyone access to your account unless the link is used.',
      ].join('\n'),
    };
  }
  const link = `${origin}${APP_PATH}#reset=${encodeURIComponent(token)}`;
  return {
    to,
    subject: isNew ? 'MathPlatform · Стереометрия: задайте пароль' : 'MathPlatform · Стереометрия: восстановление доступа',
    text: [
      'Здравствуйте!',
      '',
      isNew
        ? 'Этот адрес указали при заведении аккаунта на площадке для стереометрии.'
        : 'Кто-то попросил восстановить доступ к аккаунту с этим адресом.',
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
