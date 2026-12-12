import { appLocale } from '../i18n/locale';
import { pagePath } from '../i18n/publicPage';
import { tr } from '../i18n/messages';
import { type ReactNode, useState } from 'react';
import { Button } from './atoms';
import { Modal } from './Modals';
import { IntroDrawing } from './help/IntroDrawing';
import './helpWelcome.css';

const DISMISSED_KEY = 'stereometry.help-welcome.dismissed';
function wasDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}
/** Guidance preferences never enter lesson persistence or history. */
export function useHelpWelcome(): [boolean, () => void] {
  const [dismissed, setDismissed] = useState(wasDismissed);
  return [
    dismissed,
    () => {
      try {
        localStorage.setItem(DISMISSED_KEY, '1');
      } catch {
        /* Session dismissal still works. */
      }
      setDismissed(true);
    },
  ];
}
/**
 * On an empty board the invitation offers a choice between the introduction and the workspace.
 * Focus starts on the dialog so the teacher can read both choices before using either.
 */
export function HelpWelcome({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }): ReactNode {
  return (
    <Modal title={tr('Знакомство с площадкой')} className="modal--welcome" onClose={onDismiss} initialFocus="dialog">
      <div className="welcome-layout">
        <figure>
          <span className="welcome-visual-label">{tr('Вот что вы построите')}</span>
          <IntroDrawing />
          <figcaption>
            <span aria-hidden="true" />
            {tr('Сечение AMD₁ по следу секущей плоскости')}
          </figcaption>
        </figure>
        <div className="welcome-copy">
          <p className="welcome-eyebrow">{tr('Стереометрия · 10–11 класс')}</p>
          <h3>{tr('Постройте сечение шаг за шагом')}</h3>
          <p className="welcome-lead">
            {tr(
              'Постройте сечение параллелепипеда, рассмотрите его на развёртке и в проекции. Затем откройте готовую задачу и покажите первый шаг решения и ответ.',
            )}
          </p>
          <p className="welcome-meta">{tr('Около 10 минут · Мышь или касание')}</p>
          <div className="welcome-actions">
            <Button variant="primary" onClick={onOpen}>
              {tr('Начать знакомство')}
            </Button>
            <Button onClick={onDismiss}>{tr('Сразу к работе')}</Button>
          </div>
          <a className="welcome-book" href={'./' + pagePath(appLocale(), 'library/')} target="_blank" rel="noopener">
            {tr('Задачник по стереометрии')} <span aria-hidden="true">↗</span>
          </a>
          <p className="welcome-later">{tr('Знакомство можно открыть позже через «Справка».')}</p>
        </div>
      </div>
    </Modal>
  );
}
