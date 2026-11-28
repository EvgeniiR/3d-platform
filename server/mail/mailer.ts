/**
 * Sending letters.
 *
 * The platform has exactly three kinds of letters, all service ones: address confirmation,
 * password reset and the reply to an attempt to register an already taken address. There are
 * no mailings and will not be, so there is no queue, no unsubscribe and no templating engine
 * here — an interface of a single method.
 *
 * **Letters are text only.** An HTML version would require layout for a dozen mail clients
 * and would worsen deliverability: a letter of two paragraphs and a link gains nothing from
 * markup, while filters treat it noticeably better.
 *
 * Development and tests can inject a mailer to collect letters in memory.
 */

import { createTransport, type Transporter } from 'nodemailer';

import type { MailConfig } from '../config';

/** The shared brand works in either language; MAIL_FROM sets the DKIM-authorized address. */
const MAIL_SENDER_NAME = 'MathPlatform';

export interface Letter {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export interface Mailer {
  send(letter: Letter): Promise<void>;
}

/** The SMTP transport is shared across deliveries and initialized on the first send. */
export function createMailer(config: MailConfig): Mailer {
  let transport: Transporter | null = null;
  return {
    async send(letter) {
      transport ??= createTransport({
        host: config.host,
        port: config.port,
        // 465 is TLS from the first byte, 587 is STARTTLS. The difference must follow from the
        // port: an explicit flag here would one day diverge from the port, and letters would stop going out.
        secure: config.port === 465,
        auth: { user: config.user, pass: config.password },
      });
      await transport.sendMail({
        from: { name: MAIL_SENDER_NAME, address: config.from },
        to: letter.to,
        subject: letter.subject,
        text: letter.text,
      });
    },
  };
}
