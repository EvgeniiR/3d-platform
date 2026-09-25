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

const darkBlockMatch = /:root\[data-theme='dark'\]\s*\{([^}]+)\}/.exec(css);
if (!darkBlockMatch) throw new Error('Блок тёмной темы не найден');
const darkBlock = darkBlockMatch[1];

/**
 * Токен ищется в указанном фрагменте — по умолчанию во всём файле, что для токена,
 * не переопределённого под тёмную тему (сигнальные цвета сцены — `--cue-a` и другие),
 * находит его единственное, общее для обеих тем значение. Токен, переопределённый в
 * `:root[data-theme='dark']`, ищут явно в `darkBlock`.
 */
function token(name: string, source = css): string {
  const match = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(source);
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

  it('a word of the statement stays readable in the accent of its object', () => {
    // A task field's token is filled with the accent its object carries in the drawing
    // (`statement-token--cue-*`) while the text inside stays the ordinary one. Every fill
    // is checked rather than a chosen one: the defect here lives in the colour, and there
    // are three colours.
    for (const accent of ['--cue-a-soft', '--cue-b-soft', '--cue-result-soft']) {
      expect(contrast(token('--text'), token(accent)), accent).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the accent is carried by the border too, not by the fill alone', () => {
    // The three fills are pale and differ from one another only slightly; what says which
    // object this is, at the back of the class, is the border — and it has to be visible
    // both on its own fill and against the panel around the statement.
    for (const [accent, soft] of [['--cue-a', '--cue-a-soft'], ['--cue-b', '--cue-b-soft'], ['--cue-result', '--cue-result-soft']]) {
      expect(contrast(token(accent), token(soft)), accent).toBeGreaterThanOrEqual(3);
      expect(contrast(token(accent), panel), accent).toBeGreaterThanOrEqual(3);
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

describe('контраст текста — тёмная тема', () => {
  const panel = token('--panel', darkBlock);
  const panelSoft = token('--panel-soft', darkBlock);
  const background = token('--bg', darkBlock);

  it('основной и осмысленный вторичный текст проходят AA на всех фонах площадки', () => {
    for (const surface of [panel, panelSoft, background]) {
      expect(contrast(token('--text', darkBlock), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token('--text-secondary', darkBlock), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('декоративные надписи проходят AA на панелях, где они и применяются', () => {
    for (const surface of [panel, panelSoft]) {
      expect(contrast(token('--text-decorative', darkBlock), surface)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('статусные цвета остаются читаемым текстом на тёмной панели', () => {
    // Тёмный «ржавый» и «тёмно-зелёный» светлой темы (--danger, --warn, --ok, --mark)
    // сами по себе не читаются на тёмном фоне: тёмной теме нужны свои, светлые значения.
    for (const status of ['--danger', '--warn', '--mark']) {
      expect(contrast(token(status, darkBlock), panel), status).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('a word of the statement stays readable in the accent of its object', () => {
    // Сам акцент (--cue-a и другие) общий для обеих тем (`src/scene/palette.ts`); своя
    // у тёмной темы — только тёмная подложка под него.
    for (const soft of ['--cue-a-soft', '--cue-b-soft', '--cue-result-soft']) {
      expect(contrast(token('--text', darkBlock), token(soft, darkBlock)), soft).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the accent is carried by the border too, not by the fill alone', () => {
    for (const [accent, soft] of [['--cue-a', '--cue-a-soft'], ['--cue-b', '--cue-b-soft'], ['--cue-result', '--cue-result-soft']]) {
      expect(contrast(token(accent), token(soft, darkBlock)), accent).toBeGreaterThanOrEqual(3);
      expect(contrast(token(accent), panel), accent).toBeGreaterThanOrEqual(3);
    }
  });

  it('выключенный элемент отличается от работающего цветом', () => {
    expect(token('--text-disabled', darkBlock)).not.toBe(token('--text-secondary', darkBlock));
  });

  it('фон сцены совпадает с тёмным фоном холста, как и на светлой теме', () => {
    // `background` тёмной палитры сцены — то же число, что и здесь; `src/scene/palette.ts`
    // хранит его как `0x10192a`, а вторая половина инварианта живёт в `palette.test.ts`.
    expect(token('--scene-surface', darkBlock)).toBe('#10192a');
  });
});
