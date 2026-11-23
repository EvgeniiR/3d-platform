import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { tr } from '../i18n/messages';
import { loadTopic } from './catalog';
import { FrameClock } from './engine/clock';
import {
  advance,
  canHold,
  closeBranch,
  compileShow,
  openBranch,
  opening,
  pressBack,
  pressNext,
  shellOf,
  stateOf,
  type Position,
  type Show,
} from './engine/player';
import { FrameProbe, settledTier, storeTier, type Tier } from './engine/tier';
import type { Theme, Topic } from './engine/topic';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { loadFonts } from './ui/fonts';
import { Shell } from './ui/Shell';
import { attachHand, type Hand } from './ui/stageHand';
import { readTheme, ROOMS, storeTheme } from './ui/theme';
import './ui/present.css';

loadFonts();

type Move = (show: Show, position: Position) => Position;

/**
 * The position outlives the stage, which a change of room rebuilds on a canvas of its own: the
 * effects compile their shaders for one room. A frame is not a React render.
 */
function Player({ topic, theme, onTheme }: { topic: Topic; theme: Theme; onTheme(): void }) {
  const show = useMemo(() => compileShow(topic), [topic]);
  const position = useRef(opening(show));
  const [view, setView] = useState(() => shellOf(show, position.current));
  const scene = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const clock = useRef<FrameClock | null>(null);
  // What is drawn changes only at a rest, whoever asked: a picture that changes its kind in mid-step reads as a fault.
  const settled = useMemo(() => settledTier(location.search), []);
  const [tier, setTier] = useState<Tier>(settled ?? 'full');
  const [wanted, setWanted] = useState(tier);
  const probe = useRef(settled ? null : new FrameProbe());

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.className = 'present__view';
    canvas.setAttribute('aria-hidden', 'true');
    scene.current!.append(canvas);
    const invalidate = () => clock.current?.invalidate();
    const stage = topic.createStage({ canvas, labels: labels.current!, rail: rail.current!, top: top.current!, invalidate }, theme, tier);
    let hand: Hand | null = null;
    const running = new FrameClock(
      (seconds) => {
        const held = hand?.tick(seconds) ?? false;
        const moved = advance(show, position.current, seconds);
        const changed = moved !== position.current;
        position.current = moved;
        if (changed && probe.current) {
          const measured = probe.current.note(seconds);
          if (measured) probe.current = null;
          if (measured === 'low') {
            storeTier('low');
            setWanted('low');
          }
        }
        return changed || held;
      },
      () => {
        stage.draw(stateOf(show, position.current), show.topic.steps[position.current.step].id, canHold(show, position.current));
        const next = shellOf(show, position.current);
        // Most frames of a step change nothing in the shell, and those must not render it.
        setView((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      },
    );
    clock.current = running;
    const fit = () => {
      stage.resize(innerWidth, innerHeight, devicePixelRatio);
      running.invalidate();
    };
    hand = attachHand(canvas, stage, show, position, invalidate);
    fit();
    running.start();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
      hand?.release();
      running.stop();
      clock.current = null;
      stage.dispose();
      canvas.remove();
    };
  }, [show, topic, theme, tier]);

  // The clock calls no one at a rest, so the show itself says when it has come to one.
  useEffect(() => {
    if (wanted !== tier && view.canChangeTier) setTier(wanted);
  }, [wanted, tier, view.canChangeTier]);

  const switchTier = () => {
    const next = wanted === 'low' ? 'full' : 'low';
    probe.current = null;
    storeTier(next);
    setWanted(next);
  };

  const move = useCallback(
    (change: Move) => {
      position.current = change(show, position.current);
      clock.current?.invalidate();
    },
    [show],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const onControl = event.target instanceof Element && event.target.closest('button, a') !== null;
      if (event.key === 'ArrowRight' || (event.key === ' ' && !onControl)) move(pressNext);
      else if (event.key === 'ArrowLeft') move(pressBack);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  return (
    <>
      <div ref={scene} className="present__scene" />
      <div ref={labels} className="present__labels" />
      <Shell
        topic={topic}
        theme={theme}
        view={view}
        tier={tier}
        wanted={wanted}
        actions={{
          onBack: () => move(pressBack),
          onNext: () => move(pressNext),
          onReturn: () => move(closeBranch),
          onBranch: (id) => move((compiled, current) => openBranch(compiled, current, id)),
          onTheme,
          onTier: switchTier,
        }}
        rail={rail}
      />
      <div ref={top} className="present__top" />
    </>
  );
}

function Unknown() {
  return (
    <div className="present__notice">
      <h1 className="present__notice-title">{tr('Такой презентации нет')}</h1>
      <p className="present__notice-text">
        {tr('Возможно, в адресе опечатка или эта презентация больше не доступна. Рабочая область работает как обычно.')}
      </p>
      {/* Leaving the route reloads the page (`src/main.tsx`). */}
      <a className="present__button present__button--next present__exit" href="#">
        {tr('Открыть рабочую область')}
      </a>
    </div>
  );
}

function Page({ id }: { id: string }) {
  const loading = useMemo(() => loadTopic(id), [id]);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    let current = true;
    // A failure reaches the boundary through a render, like any other failure of the page.
    loading?.then(
      (loaded) => {
        if (current) setTopic(loaded);
      },
      (error: unknown) =>
        setTopic(() => {
          throw error;
        }),
    );
    return () => {
      current = false;
    };
  }, [loading]);

  useEffect(() => {
    if (!loading) document.title = tr('Такой презентации нет');
    else if (topic) document.title = tr(topic.title);
  }, [loading, topic]);

  const switchTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    storeTheme(next);
    setTheme(next);
  };

  return (
    <main className={`present present--${theme}`} style={ROOMS[theme] as CSSProperties}>
      {!loading ? <Unknown /> : topic && <Player topic={topic} theme={theme} onTheme={switchTheme} />}
    </main>
  );
}

/** The whole of a presentation address: the show of `id`, or a way out when there is no such show. */
export function PresentationPage({ id }: { id: string }) {
  return (
    <ErrorBoundary>
      <Page id={id} />
    </ErrorBoundary>
  );
}
