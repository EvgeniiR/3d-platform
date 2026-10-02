import { tr } from '../../i18n/messages';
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
      setCopyStatus(tr("Запись скопирована."));
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      setCopyStatus(tr("Запись выделена. Нажмите Ctrl+C или выберите «Копировать» в меню выделенного текста."));
    }
  };
  const groups = [
    { id: 'root', title: tr("Квадратный корень"), note: <>{tr("Также можно писать ")}<code>√3</code>{tr(". Для ясности отделяйте множитель знаком ")}<code>*</code>{tr(". Корень из отрицательного числа не принимается; некоторые вложенные корни площадка не умеет вычислять.")}</> },
    { id: 'absolute', title: tr("Модуль"), note: <>{tr("Для модуля используйте ")}<code>abs(…)</code>{tr("; например, ")}<Formula tex="|{-3}|" />{tr(" равно 3. Вертикальные черты ")}<code>|-3|</code>{tr(" для ввода не поддерживаются.")}</> },
    { id: 'fraction', title: tr("Дроби"), note: <>{tr("Деление — ")}<code>/</code>{tr(". Десятичную дробь можно писать с запятой или точкой: ")}<code>2,5</code> = <code>2.5</code>.</> },
    { id: 'arithmetic', title: tr("Действия и скобки"), note: <><code>+</code>, <code>-</code>, <code>*</code>, <code>/</code>{tr(" — обычные действия. Скобки задают порядок вычислений. В знаменателе не может быть нуля. Если числитель или знаменатель — сумма или разность, заключите его в скобки: например, ")}<code>(1+sqrt(5))/2</code>.</> },
    { id: 'power', title: tr("Степень"), note: <>{tr("После ")}<code>^</code>{tr(" — целое число, в том числе отрицательное. Дробная степень ")}<code>3^(1/2)</code>{tr(" не принимается — используйте ")}<code>sqrt(3)</code>{tr(". Допустимы также знаки ")}<code>²</code>{tr(" и ")}<code>³</code>.</> },
    { id: 'trigonometry', title: tr("Тригонометрия"), note: <>{tr("Угол — в градусах, кратный 15, без знака °. Вместо ")}<code>tg</code>{tr(" и ")}<code>ctg</code>{tr(" можно писать ")}<code>tan</code>{tr(" и ")}<code>cot</code>. <code>sin(20)</code>{tr(" не принимается. Тангенс не определён при 90° + 180°k, котангенс — при 180°k (k — целое). Запись в радианах и константы ")}<code>pi</code>, <code>π</code>{tr(" для ввода не поддерживаются.")}</> },
  ] as const;
  return (
    <div className="help-input-workbench"><section className="help-practice" aria-labelledby="help-practice-title">
      <div className="help-practice__heading">
        <h4 id="help-practice-title">{tr("Попробуйте запись")}</h4>
        <span>{tr("Ваша фигура не изменится")}</span>
      </div>
      <div className="help-practice__workspace">
        <label className="help-practice__input">
          <span>{tr("Наберите с клавиатуры")}</span>
          <input ref={inputRef} value={expression} onChange={(event) => change(event.target.value)}
            spellCheck={false} autoComplete="off" aria-invalid={!parsed.ok}
            aria-describedby="help-practice-result help-practice-scope" />
        </label>
        <span className="help-practice__arrow" aria-hidden="true">→</span>
        <div className="help-practice__result" id="help-practice-result" role="status" aria-live="polite" aria-atomic="true">
          <span>{parsed.ok ? tr("Точное значение") : tr("Проверьте запись")}</span>
          {parsed.ok ? <Formula tex={radToTex(parsed.value)} /> : <p className="help-practice__error">{parsed.error}</p>}
        </div>
        <button type="button" className="help-link help-practice__copy-button" onClick={() => void copy()}>{tr("Скопировать запись")}</button>
      </div>
      <div className="help-practice__copy-status" role="status">{copyStatus}</div>
      <p id="help-practice-scope" className="help-small">{tr("Здесь проверяется запись числа. Ниже — отдельные правила для размеров, долей и углов.")}</p>
    </section>
    <section className="help-notation" aria-label={tr("Как записывать числа и действия")}>
      <h4>{tr("Выберите пример и попробуйте")}</h4>
      <div className="help-notation__groups">{groups.map((group) => <section className="help-notation__group" key={group.id} aria-labelledby={`help-notation-${group.id}`}>
        <h5 id={`help-notation-${group.id}`}>{group.title}</h5>
        <div className="help-notation__examples">{INPUT_EXAMPLES.filter((example) => example.group === group.id).map((example) =>
          <button type="button" className="help-example" key={example.input} aria-label={tr("Попробовать {{0}}", [example.input])}
            onClick={() => tryExample(example.input)}>
            <span className="help-example__meaning"><span>{example.label}</span><Formula tex={example.tex} /></span>
            <span className="help-example__entry"><code>{example.input}</code><span aria-hidden="true">{tr("Попробовать →")}</span></span>
          </button>)}</div>
        <p className="help-small">{group.note}</p>
      </section>)}</div>
    </section></div>
  );
}
