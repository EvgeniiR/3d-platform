/**
 * The two tiers of a picture and how a machine gets one. The first frames of a playing step are
 * measured once, and a machine that cannot hold the pace takes the cheap tier for good; a choice made
 * by hand ends the measuring. The thresholds wait for the field check on a weak school computer.
 */

export type Tier = 'full' | 'low';

const TIER_KEY = 'stereometry:present-tier';
/** The first frames compile shaders and fill caches: they say nothing about the pace. */
const WARM_UP = 10;
const SAMPLE = 40;
/** Slower than this a step no longer reads as motion. */
const SLOWEST_FRAME_SECONDS = 1 / 28;

type Reading = Pick<Storage, 'getItem'>;
type Writing = Pick<Storage, 'setItem'>;

function localStore(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** What the address says, for a run that must not depend on the machine; else what this machine has settled on. */
export function settledTier(search: string, storage: Reading | null = localStore()): Tier | null {
  const asked = new URLSearchParams(search).get('low');
  if (asked === '1') return 'low';
  if (asked === '0') return 'full';
  try {
    const stored = storage?.getItem(TIER_KEY);
    return stored === 'low' || stored === 'full' ? stored : null;
  } catch {
    return null;
  }
}

export function storeTier(tier: Tier, storage: Writing | null = localStore()): void {
  try {
    storage?.setItem(TIER_KEY, tier);
  } catch {
    // A tier that cannot be kept is measured again next time.
  }
}

/** Takes the frames of a playing step and answers once, with the tier they call for. */
export class FrameProbe {
  private seen = 0;
  private readonly frames: number[] = [];

  note(seconds: number): Tier | null {
    this.seen += 1;
    if (this.seen <= WARM_UP) return null;
    this.frames.push(seconds);
    if (this.frames.length < SAMPLE) return null;
    const median = [...this.frames].sort((a, b) => a - b)[SAMPLE / 2];
    return median > SLOWEST_FRAME_SECONDS ? 'low' : 'full';
  }
}
