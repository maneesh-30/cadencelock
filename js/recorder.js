/**
 * Records when each character in a text field was typed.
 *
 * The rule that keeps everything in step: there is exactly one entry for every
 * character in the field, always. Two events share the work.
 *
 *   keydown  notes the moment a key went down, and nothing else
 *   input    runs after the text has really changed, and makes the same change
 *            to the entries
 *
 * Shift, arrows and other keys that add no text never cause an input event, so
 * they cannot add an entry.
 */
import { getIntervals } from './rhythm.js';

/**
 * Finds what changed between two versions of the text.
 * @returns {{ start, removed, inserted }} characters removed and inserted at `start`
 */
export function findChange(before, after) {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start
    && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return { start, removed: before.length - start - end, inserted: after.length - start - end };
}

/** Applies one edit to the entries. Returns null if it could not have been typed. */
export function applyChange(entries, { start, removed, inserted }, time) {
  if (inserted > 1) return null; // several characters at once: pasted or autofilled
  const next = entries.slice();
  next.splice(start, removed);
  // The gap that now spans the removed text, or the edit, is not natural typing.
  const hasCorrection = removed > 0 || start < next.length;
  if (inserted) next.splice(start, 0, { time, corrected: entries.pendingCorrection || hasCorrection });
  if (start + inserted < next.length) next[start + inserted] = { ...next[start + inserted], corrected: true };
  // Remember a deletion until the next character is typed over it.
  next.pendingCorrection = !inserted && (removed > 0 || Boolean(entries.pendingCorrection)) && next.length > 0;
  return next;
}

export class Recorder {
  #entries = [];
  #text = '';
  #keyTime = null;

  /**
   * @param {HTMLInputElement} input
   * @param options.onChange () => void, after every accepted edit
   * @param options.onBlocked () => void, after a paste, drop or autofill is refused
   */
  constructor(input, { onChange, onBlocked }) {
    this.input = input;
    this.onChange = onChange;
    this.onBlocked = onBlocked;
    input.addEventListener('keydown', (event) => this.#handleKey(event));
    input.addEventListener('input', () => this.#handleInput());
    for (const type of ['paste', 'drop']) {
      input.addEventListener(type, (event) => {
        event.preventDefault();
        onBlocked();
      });
    }
  }

  get text() { return this.#text; }

  /** The rhythm so far: gaps in ms, and which of them contain a correction. */
  get take() {
    return {
      intervals: getIntervals(this.#entries.map((entry) => entry.time)),
      corrected: this.#entries.slice(1).map((entry) => entry.corrected),
    };
  }

  clear() {
    this.input.value = '';
    this.#text = '';
    this.#entries = [];
    this.#keyTime = null;
  }

  #handleKey(event) {
    const addsText = event.key.length === 1 && !event.ctrlKey && !event.metaKey;
    if (!addsText) return;
    if (event.repeat) event.preventDefault(); // a held key types one character
    else this.#keyTime = performance.now();
  }

  #handleInput() {
    const change = findChange(this.#text, this.input.value);
    // Phone keyboards may not say which key was pressed, so fall back to now.
    const next = applyChange(this.#entries, change, this.#keyTime ?? performance.now());
    this.#keyTime = null;
    if (!next) {
      this.input.value = this.#text;
      this.onBlocked();
      return;
    }
    this.#entries = next;
    this.#text = this.input.value;
    this.onChange();
  }
}
