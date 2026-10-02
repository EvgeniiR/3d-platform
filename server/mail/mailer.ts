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
 * **Unconfigured mail is a log, not a refusal.** In development and in tests SMTP is not
 * needed, but the link from the letter is: it is written to the log, where it can be seen. On
 * a production machine this state is not acceptable, and `server/index.ts` warns about it at startup.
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

interface Logger {
  info(details: Record<string, unknown>, message: string): void;
  error(details: Record<string, unknown>, message: string): void;
}

export function createMailer(config: MailConfig | null, logger: Logger): Mailer {
  return config === null ? journalMailer(logger) : smtpMailer(config, logger);
}

/**
 * One transport is created per process: nodemailer keeps a connection pool, and a new transport
 * for every letter would mean a new TLS handshake for the sake of two kilobytes of text.
 */
function smtpMailer(config: MailConfig, logger: Logger): Mailer {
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
      try {
        await transport.sendMail({
          from: { name: MAIL_SENDER_NAME, address: config.from },
          to: letter.to,
          subject: letter.subject,
          text: letter.text,
        });
      } catch (cause) {
        // The addressee does not go into the log: the letter was not sent, but whose address it
        // was the log has no need to know. The caller decides what to tell the person.
        logger.error({ err: cause, subject: letter.subject }, 'letter not sent');
        throw cause;
      }
    },
  };
}

function journalMailer(logger: Logger): Mailer {
  return {
    async send(letter) {
      logger.info({ to: letter.to, subject: letter.subject, text: letter.text }, 'mail not configured: letter written to the log');
    },
  };
}
