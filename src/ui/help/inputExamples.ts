import { tr } from '../../i18n/messages';
/** The displayed keyboard recipes are exercised against the production parser. */
export const INPUT_EXAMPLES = [
  { group: 'root', label: tr('Корень с множителем'), input: '2*sqrt(3)', tex: '2\\sqrt{3}', plain: '2√3' },
  { group: 'root', label: tr('Корень по-русски'), input: tr('корень(3)'), tex: '\\sqrt{3}', plain: '√3' },
  { group: 'absolute', label: tr('Модуль'), input: 'abs(-3)', tex: '|{-3}|', plain: '3' },
  { group: 'fraction', label: tr('Обыкновенная дробь'), input: '5/2', tex: '\\frac{5}{2}', plain: '5/2' },
  { group: 'fraction', label: tr('Десятичная дробь'), input: '2,5', tex: '2{,}5', plain: '5/2' },
  { group: 'arithmetic', label: tr('Действия и скобки'), input: '2*(3+4)-1', tex: '2(3+4)-1', plain: '13' },
  { group: 'arithmetic', label: tr('Числитель в скобках'), input: '(1+sqrt(5))/2', tex: '\\frac{1+\\sqrt{5}}{2}', plain: '(1+√5)/2' },
  { group: 'power', label: tr('Степень'), input: '3^2', tex: '3^2', plain: '9' },
  { group: 'power', label: tr('Отрицательная степень'), input: '2^(-1)', tex: '2^{-1}', plain: '1/2' },
  { group: 'trigonometry', label: tr('Синус'), input: 'sin(30)', tex: '\\sin 30^\\circ', plain: '1/2' },
  { group: 'trigonometry', label: tr('Косинус'), input: 'cos(60)', tex: '\\cos 60^\\circ', plain: '1/2' },
  { group: 'trigonometry', label: tr('Тангенс'), input: tr('tg(45)'), tex: '\\tan 45^\\circ', plain: '1' },
  { group: 'trigonometry', label: tr('Котангенс'), input: tr('ctg(45)'), tex: '\\cot 45^\\circ', plain: '1' },
] as const;
