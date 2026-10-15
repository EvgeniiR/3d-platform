import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { trRich } from './trRich';

describe('trRich', () => {
  it('places the elements and the plain values where the message says, in the source language', () => {
    const markup = renderToStaticMarkup(<p>{trRich('Нажмите {{0}} в его свойствах, шаг {{1}}.', [<b key="b">Кнопка</b>, 3])}</p>);
    expect(markup.replace(/<!-- -->/g, '')).toBe('<p>Нажмите <b>Кнопка</b> в его свойствах, шаг 3.</p>');
  });

  it('keeps a message without placeholders whole', () => {
    expect(renderToStaticMarkup(<p>{trRich('Без вставок', [])}</p>)).toBe('<p>Без вставок</p>');
  });
});
