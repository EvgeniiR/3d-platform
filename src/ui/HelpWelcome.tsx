import { type ReactNode, useState } from 'react';
import { Button } from './atoms';
import { Modal } from './Modals';
import { IntroDrawing } from './help/IntroDrawing';
import './helpWelcome.css';

const DISMISSED_KEY = 'stereometry.help-welcome.dismissed';
function wasDismissed(): boolean {
  try { return localStorage.getItem(DISMISSED_KEY) === '1'; }
  catch { return false; }
}
/** Guidance preferences never enter lesson persistence or history. */
export function useHelpWelcome(): [boolean, () => void] {
  const [dismissed, setDismissed] = useState(wasDismissed);
  return [dismissed, () => {
    try { localStorage.setItem(DISMISSED_KEY, '1'); } catch { /* Session dismissal still works. */ }
    setDismissed(true);
  }];
}
export function HelpWelcome({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }): ReactNode {
  return <Modal title="Знакомство с площадкой" className="modal--welcome" onClose={onDismiss} closeText="Пропустить">
    <div className="welcome-layout">
      <figure><span className="welcome-visual-label">Начните с одного построения</span><IntroDrawing /><figcaption><span aria-hidden="true" />Диагональ AB₁ на боковой грани</figcaption></figure>
      <div className="welcome-copy"><p className="welcome-eyebrow">Стереометрия · 10–11 класс</p>
        <h3>Первый чертёж<br />для урока</h3>
        <p className="welcome-lead">Проведите диагональ, рассмотрите её на развёртке и настройте вид для объяснения у доски.</p>
        <ol className="welcome-route" aria-label="Маршрут знакомства"><li>Выберите фигуру</li><li>Проведите диагональ</li><li>Сравните виды</li><li>Выберите оформление</li></ol>
        <p className="welcome-meta">Около 5 минут · Без ввода с клавиатуры</p>
        <Button variant="primary" onClick={onOpen}>Начать знакомство</Button>
        <p className="welcome-safety">Учебный пример откроется отдельно. Ваша работа останется на месте.</p>
        <p className="welcome-later">К знакомству можно вернуться через «Справку». Учебный пример доступен до перезагрузки страницы.</p>
      </div>
    </div>
  </Modal>;
}
