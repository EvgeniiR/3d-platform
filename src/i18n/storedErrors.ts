import english from './en.json' with { type: 'json' };
import { appLocale, type AppLocale } from './locale';
import { tr } from './messages';

// Most sessions never need to translate a cloud refusal from an earlier language.
let reverse: Map<string, string> | undefined;
function russianSource(reason: string) {
  reverse ??= new Map(
    Object.entries(english)
      .filter(([source]) => !source.includes('::'))
      .map(([source, translation]) => [translation, source]),
  );
  return reverse.get(reason);
}

/** Only product-owned cloud errors enter this boundary; authored content never does. */
export function storedErrorMessage(error: { reason: string; code?: string; locale?: AppLocale }): string {
  const originalLocale = error.locale ?? (/[А-Яа-яЁё]/.test(error.reason) ? 'ru' : 'en');
  if (originalLocale === appLocale()) return error.reason;
  const source = originalLocale === 'ru' ? error.reason : russianSource(error.reason);
  if (source && source in english) return tr(source);
  // Parameterized server refusals retain their actionable meaning through their code.
  switch (error.code) {
    case 'quota-scenes':
      return tr('Облачная библиотека заполнена. Работа сохранена на устройстве. Удалите ненужную задачу и отправьте работу заново.');
    case 'quota-bytes':
      return tr('Место в облаке закончилось. Работа сохранена на устройстве. Удалите ненужные задачи и отправьте работу заново.');
    case 'title-too-large':
      return tr('Название слишком длинное для облака. Сократите его и отправьте работу заново.');
    case 'body-too-large':
    case 'payload-too-large':
      return tr('Работа слишком большая для облака. Она сохранена локально.');
    case 'invalid-document':
      return tr('Работа записана в непонятном для облака виде и не отправлена. Она сохранена локально.');
    case 'invalid-document-id':
      return tr('Идентификатор работы не подходит для облака. Работа сохранена локально, сохраните её копией.');
    case 'inconsistent-envelope':
      return tr('Работа не отправлена: её описание не совпадает с содержимым. Работа сохранена локально.');
    default:
      return tr('Облако не приняло изменения. Работа сохранена на устройстве. Повторите отправку позже.');
  }
}
