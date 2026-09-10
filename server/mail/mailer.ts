/**
 * Отправка писем.
 *
 * Писем у площадки ровно три вида, все служебные: подтверждение адреса, сброс пароля и
 * ответ на попытку зарегистрировать уже занятый адрес. Рассылок нет и не будет, поэтому
 * здесь нет ни очереди, ни отписок, ни шаблонизатора — интерфейс из одного метода.
 *
 * **Письма только текстовые.** HTML-версия потребовала бы вёрстки под десяток почтовых
 * клиентов и ухудшила бы доставляемость: письмо из двух абзацев и ссылки не выигрывает от
 * разметки ничего, а фильтры относятся к нему заметно лучше.
 *
 * **Ненастроенная почта — это журнал, а не отказ.** В разработке и в тестах SMTP не нужен,
 * а ссылка из письма нужна: она пишется в журнал, откуда её видно. На боевой машине это
 * состояние недопустимо, и `server/index.ts` предупреждает о нём при старте.
 */

import { createTransport, type Transporter } from 'nodemailer';

import type { MailConfig } from '../config';

/**
 * Имя отправителя в поле «От кого». Живёт в коде, а не в окружении: это решение о бренде,
 * а не про инфраструктуру одной машины, и MAIL_FROM отвечает только за адрес, с которого
 * реально уходит письмо и на который настроен DKIM.
 */
const MAIL_SENDER_NAME = 'MathPlatform · Стереометрия';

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
 * Транспорт создаётся один на процесс: nodemailer держит пул соединений, и новый транспорт
 * на каждое письмо означал бы новое TLS-рукопожатие ради двух килобайт текста.
 */
function smtpMailer(config: MailConfig, logger: Logger): Mailer {
  let transport: Transporter | null = null;
  return {
    async send(letter) {
      transport ??= createTransport({
        host: config.host,
        port: config.port,
        // 465 — TLS с первого байта, 587 — STARTTLS. Различие обязано следовать из порта:
        // явный флаг здесь однажды разойдётся с портом, и письма перестанут уходить.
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
        // Адресат в журнал не попадает: письмо не ушло, но чей это адрес — знать журналу
        // незачем. Вызывающий решает, что сказать человеку.
        logger.error({ err: cause, subject: letter.subject }, 'письмо не отправлено');
        throw cause;
      }
    },
  };
}

function journalMailer(logger: Logger): Mailer {
  return {
    async send(letter) {
      logger.info({ to: letter.to, subject: letter.subject, text: letter.text }, 'почта не настроена: письмо в журнал');
    },
  };
}
