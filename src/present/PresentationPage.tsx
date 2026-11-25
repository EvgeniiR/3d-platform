import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { tr } from '../i18n/messages';
import { loadPresentation } from './catalog';
import { FrameClock } from './engine/clock';
import {
  advance,
  canHold,
  choose,
  closeBranch,
  compileShow,
  goToPart,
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
function Player({ topic, entryStep, theme, onTheme }: { topic: Topic; entryStep?: string; theme: Theme; onTheme(): void }) {
  const show = useMemo(() => compileShow(topic), [topic]);
  const position = useRef(opening(show, entryStep));
  const [view, setView] = useState(() => shellOf(show, position.current));
  const scene = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const clock = useRef<FrameClock | null>(null);
  const activeHand = useRef<Hand | null>(null);
  // What is drawn changes only at a rest, whoever asked: a picture that changes its kind in mid-step reads as a fault.
  const settled = useMemo(() => settledTier(location.search), []);
  const [tier, setTier] = useState<Tier>(settled ?? 'full');
  const [wanted, setWanted] = useState(tier);
  const probe = useRef(settled ? null : new FrameProbe());

  const move = useCallback(
    (change: Move) => {
      const next = change(show, position.current);
      if (next === position.current) return;
      activeHand.current?.cancel();
      position.current = next;
      clock.current?.invalidate();
    },
    [show],
  );

  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.className = 'present__view';
    canvas.setAttribute('aria-hidden', 'true');
    scene.current!.append(canvas);
    const invalidate = () => clock.current?.invalidate();
    let drawn: Position | null = null;
    const stage = topic.createStage(
      {
        canvas,
        labels: labels.current!,
        rail: rail.current!,
        top: top.current!,
        invalidate,
        choose: (values) => {
          if (position.current === drawn) move((compiled, current) => choose(compiled, current, values));
        },
      },
      theme,
      tier,
    );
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
        drawn = position.current;
        stage.draw(stateOf(show, drawn), show.topic.steps[drawn.step].id, canHold(show, drawn), drawn.branch?.id);
        const next = shellOf(show, drawn);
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
    activeHand.current = hand;
    fit();
    running.start();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
      activeHand.current = null;
      hand?.release();
      running.stop();
      clock.current = null;
      stage.dispose();
      canvas.remove();
    };
  }, [move, show, topic, theme, tier]);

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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('.present__part-navigation, .present__choice-panel, .present__guide-toggle, .present__guide')) return;
      if (event.key === 'ArrowRight' || (event.key === ' ' && !target?.closest('button, a'))) {
        event.preventDefault();
        move(pressNext);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        move(pressBack);
      }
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
        partEntries={show.partEntries}
        theme={theme}
        view={view}
        tier={tier}
        wanted={wanted}
        actions={{
          onBack: () => move(pressBack),
          onNext: () => move(pressNext),
          onReturn: () => move(closeBranch),
          onBranch: (id) => move((compiled, current) => openBranch(compiled, current, id)),
          onPart: (part) => move((compiled, current) => goToPart(compiled, current, part)),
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
  const loading = useMemo(() => loadPresentation(id), [id]);
  const [presentation, setPresentation] = useState<Awaited<typeof loading>>(null);
  const [theme, setTheme] = useState(readTheme);

  useEffect(() => {
    let current = true;
    // A failure reaches the boundary through a render, like any other failure of the page.
    loading?.then(
      (loaded) => {
        if (current) setPresentation(loaded);
      },
      (error: unknown) =>
        setPresentation(() => {
          throw error;
        }),
    );
    return () => {
      current = false;
    };
  }, [loading]);

  useEffect(() => {
    if (!loading) document.title = tr('Такой презентации нет');
    else if (presentation) document.title = tr(presentation.topic.title);
  }, [loading, presentation]);

  const switchTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    storeTheme(next);
    setTheme(next);
  };

  return (
    <main className={`present present--${theme}`} style={ROOMS[theme] as CSSProperties}>
      {!loading ? <Unknown /> : presentation && <Player {...presentation} theme={theme} onTheme={switchTheme} />}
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
