/** The one-line notices the reducer leaves under the drawing. */
import type { AppMessage } from './types';

/** Something to read: a refusal, a warning, a result. Nothing to take back. */
export const note = (text: string): AppMessage => ({ text });

/** A refusal belongs to the current unsuccessful question-field attempt. */
export const captureRefusal = (key: string, text: string): AppMessage => ({ text, questionCapture: key });

/** A change one undo step takes back; the line offers the way back next to the loss. */
export const undoable = (text: string): AppMessage => ({ text, undo: true });

/** The same, under its own heading: not every undoable change is a loss. */
export const undoableAs = (label: string, text: string): AppMessage => ({ text, undo: true, label });
