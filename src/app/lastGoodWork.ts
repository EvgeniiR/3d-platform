/**
 * The work the board last showed, kept where a crash cannot take it.
 *
 * When a render throws, React takes the whole tree down, and with it every piece of state
 * that knew what the teacher was working on. The crash screen still has to hand that work
 * over as a file and say truthfully whether it reached the draft. So the ordinary
 * workspace reports here after every commit: a way to build the file, and whether that
 * very state has been written. Only committed states arrive — a render that throws never
 * commits — so what is kept is the last state the teacher actually saw.
 *
 * The file is built only when it is asked for. The board commits on every drag frame, and
 * serialising the document each time would make the teacher pay, all lesson long, for a
 * screen that almost never appears.
 */
import type { DocumentState } from './document';

export interface ShownWork {
  /** The document and the name the ordinary export gives its file, built on request. */
  file(): { document: DocumentState; title: string };
  /** Whether the draft write of exactly this state has completed. */
  stored: boolean;
}

let shown: ShownWork | null = null;

/**
 * Report the work on the board. The returned function withdraws this report and nothing
 * newer, so a workspace that unmounts cannot erase the report of the one replacing it.
 */
export function publishShownWork(work: ShownWork): () => void {
  shown = work;
  return () => {
    if (shown === work) shown = null;
  };
}

/** The work last reported, or `null` when no board has shown a document. */
export function shownWork(): ShownWork | null {
  return shown;
}
