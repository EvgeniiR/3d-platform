/** The displayed keyboard recipes are exercised against the production parser. */
export const INPUT_EXAMPLES = [
  { group: 'root', label: 'Корень с множителем', input: '2*sqrt(3)', tex: '2\\sqrt{3}', plain: '2√3' },
  { group: 'root', label: 'Корень по-русски', input: 'корень(3)', tex: '\\sqrt{3}', plain: '√3' },
  { group: 'absolute', label: 'Модуль', input: 'abs(-3)', tex: '|{-3}|', plain: '3' },
  { group: 'fraction', label: 'Обыкновенная дробь', input: '5/2', tex: '\\frac{5}{2}', plain: '5/2' },
  { group: 'fraction', label: 'Десятичная дробь', input: '2,5', tex: '2{,}5', plain: '5/2' },
  { group: 'arithmetic', label: 'Действия и скобки', input: '2*(3+4)-1', tex: '2(3+4)-1', plain: '13' },
  { group: 'arithmetic', label: 'Числитель в скобках', input: '(1+sqrt(5))/2', tex: '\\frac{1+\\sqrt{5}}{2}', plain: '(1+√5)/2' },
  { group: 'power', label: 'Степень', input: '3^2', tex: '3^2', plain: '9' },
  { group: 'power', label: 'Отрицательная степень', input: '2^(-1)', tex: '2^{-1}', plain: '1/2' },
  { group: 'trigonometry', label: 'Синус', input: 'sin(30)', tex: '\\sin 30^\\circ', plain: '1/2' },
  { group: 'trigonometry', label: 'Косинус', input: 'cos(60)', tex: '\\cos 60^\\circ', plain: '1/2' },
  { group: 'trigonometry', label: 'Тангенс', input: 'tg(45)', tex: '\\tan 45^\\circ', plain: '1' },
  { group: 'trigonometry', label: 'Котангенс', input: 'ctg(45)', tex: '\\cot 45^\\circ', plain: '1' },
] as const;
