import { useEffect, useState } from 'react';
import { watchSiteVersion } from '../app/siteVersion';
import { Button } from './atoms';
import './siteUpdateNotice.css';

export function SiteUpdateNotice({ canReload, storageUnavailable }: { canReload: boolean; storageUnavailable: boolean }) {
  const [version, setVersion] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    return watchSiteVersion(import.meta.env.VITE_BUILD_ID, setVersion);
  }, []);
  if (!version || version === dismissed) return null;
  return <aside className="site-update" aria-label="Обновление площадки">
    <div className="site-update__text" role="status">
      <strong>Доступна новая версия площадки.</strong>
      <span>{storageUnavailable
        ? 'Сначала экспортируйте задачу: автосохранение недоступно.'
        : canReload
          ? 'Задача сохранена на устройстве. При перезагрузке пометки и показ шагов сбросятся.'
          : 'Ожидаем сохранения текущей работы на устройстве…'}</span>
    </div>
    <div className="site-update__actions">
      <Button onClick={() => { if (canReload) location.reload(); }} disabled={!canReload}>Перезагрузить страницу</Button>
      <Button variant="ghost" onClick={() => setDismissed(version)}>Позже</Button>
    </div>
  </aside>;
}
