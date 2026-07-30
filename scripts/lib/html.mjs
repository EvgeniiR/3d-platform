/**
 * Разбор собранной страницы. Сборка кладёт всё в один index.html, и обоим
 * постобработчикам — упаковщику и генератору артефакта — нужно доставать
 * из него одни и те же куски.
 */

/**
 * Находит единственный тег: открывающий ищется регулярным выражением,
 * закрывающий — по строке. Возвращает и содержимое, и границы,
 * чтобы блок можно было не только прочитать, но и вырезать.
 *
 * @returns {{ inner: string, start: number, end: number }}
 *   start — начало открывающего тега, end — конец закрывающего.
 */
export function tagBlock(source, openPattern, close) {
  const match = openPattern.exec(source);
  if (!match) throw new Error(`В сборке не найден тег ${openPattern}`);
  const innerStart = match.index + match[0].length;
  const innerEnd = source.indexOf(close, innerStart);
  if (innerEnd === -1) throw new Error(`В сборке не найден ${close}`);
  return { inner: source.slice(innerStart, innerEnd), start: match.index, end: innerEnd + close.length };
}

export function tagContent(source, openPattern, close) {
  return tagBlock(source, openPattern, close).inner;
}

/**
 * Страница обязана быть самодостаточной: ни одной загрузки со стороны.
 * Иначе она не откроется без интернета и не пройдёт политику безопасности хостинга.
 */
export function assertSelfContained(page) {
  const external = [...page.matchAll(/(?:src|href)\s*=\s*["'](?!data:|#)([^"']+)["']/g)].map((m) => m[1]);
  if (external.length > 0) {
    throw new Error(`Остались внешние ресурсы: ${external.slice(0, 5).join(', ')}`);
  }
}

export const kb = (bytes) => `${Math.round(bytes / 1024)} КБ`;
