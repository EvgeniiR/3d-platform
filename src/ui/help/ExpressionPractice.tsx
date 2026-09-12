import { type ReactNode, useRef, useState } from 'react';
import { tryParseExact } from '../../math/parse';
import { radToTex } from '../../math/format';
import { Formula } from '../atoms';
import { INPUT_EXAMPLES } from './inputExamples';

export function ExpressionPractice(): ReactNode {
  const [expression, setExpression] = useState('2*sqrt(3)');
  const [copyStatus, setCopyStatus] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const parsed = tryParseExact(expression);
  const change = (value: string) => { setExpression(value); setCopyStatus(''); };
  const tryExample = (value: string) => {
    change(value);
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.closest('.help-practice')?.scrollIntoView({ block: 'nearest' });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(expression);
      setCopyStatus('Запись скопирована.');
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setCopyStatus('Запись выделена. Нажмите Ctrl+C или выберите «Копировать» в меню выделенного текста.');
    }
  };
  const groups = [
    { id: 'root', title: 'Квадратный корень', note: <>Также можно писать <code>√3</code>. Для ясности отделяйте множитель знаком <code>*</code>. Корень из отрицательного числа не принимается; некоторые вложенные корни площадка не умеет вычислять.</> },
    { id: 'absolute', title: 'Модуль', note: <>Для модуля используйте <code>abs(…)</code>; например, <Formula tex="|{-3}|" /> равно 3. Вертикальные черты <code>|-3|</code> для ввода не поддерживаются.</> },
    { id: 'fraction', title: 'Дроби', note: <>Деление — <code>/</code>. Десятичную дробь можно писать с запятой или точкой: <code>2,5</code> = <code>2.5</code>.</> },
    { id: 'arithmetic', title: 'Действия и скобки', note: <><code>+</code>, <code>-</code>, <code>*</code>, <code>/</code> — обычные действия. Скобки задают порядок вычислений. В знаменателе не может быть нуля. Если числитель или знаменатель — сумма или разность, заключите его в скобки: например, <code>(1+sqrt(5))/2</code>.</> },
    { id: 'power', title: 'Степень', note: <>После <code>^</code> — целое число, в том числе отрицательное. Дробная степень <code>3^(1/2)</code> не принимается — используйте <code>sqrt(3)</code>. Допустимы также знаки <code>²</code> и <code>³</code>.</> },
    { id: 'trigonometry', title: 'Тригонометрия', note: <>Угол — в градусах, кратный 15, без знака °. Вместо <code>tg</code> и <code>ctg</code> можно писать <code>tan</code> и <code>cot</code>. <code>sin(20)</code> не принимается. Тангенс не определён при 90° + 180°k, котангенс — при 180°k (k — целое). Запись в радианах и константы <code>pi</code>, <code>π</code> для ввода не поддерживаются.</> },
  ] as const;
  return (
    <div className="help-input-workbench"><section className="help-practice" aria-labelledby="help-practice-title">
      <div className="help-practice__heading">
        <h4 id="help-practice-title">Попробуйте запись</h4>
        <span>Ваша фигура не изменится</span>
      </div>
      <div className="help-practice__workspace">
        <label className="help-practice__input">
          <span>Наберите с клавиатуры</span>
          <input ref={inputRef} value={expression} onChange={(event) => change(event.target.value)}
            spellCheck={false} autoComplete="off" aria-invalid={!parsed.ok}
            aria-describedby="help-practice-result help-practice-scope" />
        </label>
        <span className="help-practice__arrow" aria-hidden="true">→</span>
        <div className="help-practice__result" id="help-practice-result" role="status" aria-live="polite" aria-atomic="true">
          <span>{parsed.ok ? 'Точное значение' : 'Проверьте запись'}</span>
          {parsed.ok ? <Formula tex={radToTex(parsed.value)} /> : <p className="help-practice__error">{parsed.error}</p>}
        </div>
        <button type="button" className="help-link help-practice__copy-button" onClick={() => void copy()}>Скопировать запись</button>
      </div>
      <div className="help-practice__copy-status" role="status">{copyStatus}</div>
      <p id="help-practice-scope" className="help-small">Здесь проверяется запись числа. Ниже — отдельные правила для размеров, долей и углов.</p>
    </section>
    <section className="help-notation" aria-label="Как записывать числа и действия">
      <h4>Выберите пример и попробуйте</h4>
      <div className="help-notation__groups">{groups.map((group) => <section className="help-notation__group" key={group.id} aria-labelledby={`help-notation-${group.id}`}>
        <h5 id={`help-notation-${group.id}`}>{group.title}</h5>
        <div className="help-notation__examples">{INPUT_EXAMPLES.filter((example) => example.group === group.id).map((example) =>
          <button type="button" className="help-example" key={example.input} aria-label={`Попробовать ${example.input}`}
            onClick={() => tryExample(example.input)}>
            <span className="help-example__meaning"><span>{example.label}</span><Formula tex={example.tex} /></span>
            <span className="help-example__entry"><code>{example.input}</code><span aria-hidden="true">Попробовать →</span></span>
          </button>)}</div>
        <p className="help-small">{group.note}</p>
      </section>)}</div>
    </section></div>
  );
}
