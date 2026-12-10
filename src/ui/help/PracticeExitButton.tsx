import { tr } from '../../i18n/messages';
import { Button } from '../atoms';

export function PracticeExitButton({ onExit }: { onExit: () => void }) {
  return (
    <Button className="practice-exit" variant="primary" onClick={onExit}>
      {tr('Выйти из обучения')}
    </Button>
  );
}
