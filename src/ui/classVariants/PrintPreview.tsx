import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../../i18n/messages';

/** Fit a whole physical A4 page; its inner layout remains the printer's layout. */
export function PrintPreview({ children }: { children: ReactNode }): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => {
      if (!host.current) return;
      const width = Math.max(240, host.current.clientWidth - 26);
      const height = Math.max(320, window.innerHeight * 0.9 - 270);
      setScale(Math.min(1, width / ((210 * 96) / 25.4), height / ((297 * 96) / 25.4)));
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    if (host.current) observer?.observe(host.current);
    window.addEventListener('resize', fit);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, []);
  return (
    <div ref={host} className="class-variants__a4-preview" role="region" aria-label={tr('Предварительный просмотр листов A4')}>
      <div className="class-variants__scaled-pages" style={{ zoom: scale }}>
        {children}
      </div>
    </div>
  );
}
