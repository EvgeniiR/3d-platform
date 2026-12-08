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
 * An invitation, not a briefing: the card says what the introduction is and offers to
 * start it. The route of steps, the isolation of the practice document and its lifetime
 * belong to the introduction itself and to the Help overview — the card is only shown on
 * an empty board, where there is no work to reassure anyone about. Focus stays on the
 * dialog so that the first thing the teacher sees highlighted is not “Skip”.
 */
export function HelpWelcome({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }): ReactNode {
  return (
    <Modal
      title={tr('Знакомство с площадкой')}
      className="modal--welcome"
      onClose={onDismiss}
      closeText={tr('Пропустить')}
      initialFocus="dialog"
    >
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
          <Button variant="primary" onClick={onOpen}>
            {tr('Начать знакомство')}
          </Button>
          <p className="welcome-later">{tr('Знакомство можно открыть позже через «Справка».')}</p>
        </div>
      </div>
    </Modal>
  );
}
