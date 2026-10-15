import type { FastifyRequest } from 'fastify';
import type { AppLocale } from '../src/i18n/locale';

/** Legacy/API callers without a supported preference retain the original Russian responses. */
export function requestLocale(request: Pick<FastifyRequest, 'headers'>): AppLocale {
  const header = request.headers['accept-language'];
  if (typeof header !== 'string') return 'ru';
  const supported = header
    .split(',')
    .map((part, order) => {
      const [tag, ...parameters] = part.trim().split(';');
      const weight = parameters.find((value) => value.trim().startsWith('q='));
      const quality = weight ? Number(weight.trim().slice(2)) : 1;
      return { language: tag.toLowerCase().split('-')[0], quality, order };
    })
    .filter((part) => (part.language === 'ru' || part.language === 'en') && part.quality > 0 && part.quality <= 1)
    .sort((a, b) => b.quality - a.quality || a.order - b.order);
  return supported[0]?.language === 'en' ? 'en' : 'ru';
}
