import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { tr } from '../i18n/messages';
import { loadTopic } from './catalog';
import { FrameClock } from './engine/clock';
import {
  advance,
  canHold,
  closeBranch,
  compileShow,
  hold,
  openBranch,
  opening,
  pressBack,
  pressNext,
  settle,
  shellOf,
  stateOf,
  type Position,
  type Show,
} from './engine/player';
import { follow, type Point } from './engine/hand';
import { FrameProbe, settledTier, storeTier, type Tier } from './engine/tier';
import type { Grip, Stage, Theme, Topic } from './engine/topic';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { loadFonts } from './ui/fonts';
import { Shell } from './ui/Shell';
import { readTheme, ROOMS, storeTheme } from './ui/theme';
import './ui/present.css';

loadFonts();

type Move = (show: Show, position: Position) => Position;

/** After this long without moving, a hand that has stopped counts as stopped. */
const HAND_STILL_MS = 450;

interface Hand {
  /** One frame of what the hand holds following it; true if the picture moved. */
  tick(seconds: number): boolean;
  release(): void;
}

/**
 * The hand on the scene: what it takes, how that follows it, and where it stops. The answer is asked
 * again only once the hand has come to rest, when it lets go or stays still.
 */
function attachHand(canvas: HTMLCanvasElement, stage: Stage, show: Show, position: { current: Position }, changed: () => void): Hand {
  let grip: Grip | null = null;
  let at: Point = [0, 0];
  let target: Point = [0, 0];
  let lifted = false;
  let still = 0;
  const local = (event: PointerEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const gripAt = (event: PointerEvent) => {
    if (!canHold(show, position.current)) return null;
    const [x, y] = local(event);
    return stage.grab(x, y, show.topic.steps[position.current.step].id, stateOf(show, position.current));
  };
  const rest = () => {
    const { held } = position.current;
    if (!grip || !held) return;
    const stopped = grip.settle(held);
    position.current = settle(show, position.current, stopped.held, stopped.answer);
    changed();
  };
  const onDown = (event: PointerEvent) => {
    grip = gripAt(event);
    if (!grip) return;
    at = target = local(event);
    lifted = false;
    canvas.setPointerCapture(event.pointerId);
    stage.hand(true);
    changed();
  };
  const onMove = (event: PointerEvent) => {
    if (!grip) {
      canvas.classList.toggle('present__view--grab', gripAt(event) !== null);
      return;
    }
    target = local(event);
    window.clearTimeout(still);
    still = window.setTimeout(rest, HAND_STILL_MS);
  };
  const onUp = () => {
    if (grip) lifted = true;
  };
  // A finger taken off at speed would leave a gesture running, and the browser spends the next tap, on Next, on stopping it.
  const onTouch = (event: TouchEvent) => {
    if (grip) event.preventDefault();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('touchstart', onTouch, { passive: false });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  return {
    tick(seconds) {
      if (!grip) return false;
      if (at !== target) {
        at = follow(at, target, seconds, canvas.clientHeight);
        position.current = hold(show, position.current, grip.move(...at));
        return true;
      }
      if (!lifted) return false;
      // What the hand let go of has caught up with it: only now is the place where it stopped known.
      window.clearTimeout(still);
      stage.hand(false);
      rest();
      grip = null;
      return true;
    },
    release: () => window.clearTimeout(still),
  };
}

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
        stage.draw(stateOf(show, position.current));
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
    if (wanted !== tier && (view.atRest || view.holding)) setTier(wanted);
  }, [wanted, tier, view.atRest, view.holding]);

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
      <p className="present__notice-text">{tr('Возможно, в адресе опечатка или эта презентация больше не доступна. Рабочая область работает как обычно.')}</p>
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
