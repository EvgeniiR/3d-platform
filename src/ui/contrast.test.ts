import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Сторож читаемости в классе.
 *
 * Осмысленный текст объясняет следующий шаг, и увидеть его должны и ученик с задней
 * парты, и учитель на проекторе. Проверяется не «красиво», а измеримое: контраст по
 * WCAG для обычного текста — не ниже 4,5:1.
 */

const css = readFileSync(fileURLToPath(new URL('../styles.css', import.meta.url)), 'utf-8');

function token(name: string): string {
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`Токен ${name} не найден`);
  return match[1];
}

/** Относительная яркость по WCAG 2.1. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe('контраст текста', () => {
  const panel = token('--panel');
  const panelSoft = token('--panel-soft');
  const background = token('--bg');

  it('основной и осмысленный вторичный текст проходят AA на всех фонах площадки', () => {
    for (const surface of [panel, panelSoft, background]) {
      expect(contrast(token('--text'), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token('--text-secondary'), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('декоративные надписи проходят AA на панелях, где они и применяются', () => {
    // На фоне страницы этот токен не используется: там лежат только сами панели.
    for (const surface of [panel, panelSoft]) {
      expect(contrast(token('--text-decorative'), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('выключенный элемент отличается от работающего цветом, а не только прозрачностью', () => {
    expect(token('--text-disabled')).not.toBe(token('--text-secondary'));
    expect(css).toContain('color: var(--text-disabled)');
  });

  it('прежний слабоконтрастный токен не может вернуться незаметно', () => {
    // 2,89:1 на мягкой панели — именно с этого начинался разбор читаемости.
    expect(css).not.toContain('--text-faint');
  });

  it('инструктивный текст не мельче 13 px, а вся шкала растёт под грубый указатель', () => {
    expect(/--fs-secondary:\s*13px/.test(css)).toBe(true);
    const coarse = /@media \(pointer: coarse\) \{\s*:root \{([^}]+)\}/.exec(css);
    expect(coarse).not.toBeNull();
    expect(/--fs-secondary:\s*14px/.test(coarse![1])).toBe(true);
  });
});
