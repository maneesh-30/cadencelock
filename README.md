# CadenceLock

A lock that checks *how* you type, not only what you type. The right passphrase in the wrong rhythm stays out.

Telegraph operators could recognise each other by the rhythm of their keying, which they called a "fist". This is the same idea.

Built for Script Wars 2026 (Task 01) with plain HTML, CSS and JavaScript. No libraries, no build step.

**Live demo:** https://maneesh-30.github.io/cadencelock/

![Recording a rhythm three times, unlocking with it, then being refused for the right words in the wrong rhythm](screenshots/demo.gif)

## Try it in 30 seconds

1. Type `script wars 2026` three times, pressing Enter after each.
2. Type it once more, the same way. The stamp says **Unlocked**.
3. Now type it very slowly, or ask someone else to. The stamp says **Denied**, and the striped red bars show which gaps gave it away.
4. Drag the tolerance slider. The same attempt is judged again as you move it.

| Same rhythm | Same words, wrong rhythm |
|---|---|
| ![Unlocked](screenshots/unlocked.png) | ![Denied](screenshots/denied.png) |

## Features

**Required**
- Record a passphrase three times. The average gap between keys is saved in `localStorage`
- Timing from `performance.now()`, ignoring keys that repeat while held
- Paste, drop and autofill are blocked in both fields, with a message that says why
- Backspace, clearing and editing in the middle keep the timings matched to the text
- A tolerance slider from 20 to 250 ms
- A live chart of expected and actual gaps, for each pair of characters
- A clear result with a similarity percentage

**Optional extras from the brief**
- Strict mode (milliseconds) or normalised mode (rhythm only, whatever the speed)
- The last five attempts with their scores

**Beyond the brief**
- **A steady beat rarely gets in**, even when it is close in time. The long and short gaps have to be where yours are, and a longer phrase makes that harder to hit by luck
- **Hear it.** Play the saved rhythm and your attempt as telegraph clicks
- The passphrase is never stored, only a salted SHA-256 hash of it
- A typo while recording does not spoil your profile: the gap where you fixed it is left out of the average

Everything works from the keyboard, and good and bad gaps differ in pattern as well as colour.

This is a demonstration of typing rhythm, not a real security system. Anything kept in a browser can be read or changed by whoever is using it.

## User stories

Every story in the brief is done, with the optional ones:

- [x] A passphrase recorded three times, with the profile kept in `localStorage`: reload and it is still there
- [x] Gaps measured with `performance.now()`, ignoring keys that repeat while held
- [x] Paste blocked when recording and when unlocking
- [x] Backspace, clearing and editing keep the timings matched to the text
- [x] The **Tolerance** slider changes how strict the check is
- [x] A chart of expected and actual gaps, for each pair of characters
- [x] A clear unlocked or denied result, with a similarity percentage
- [x] No console errors
- [x] Optional: strict or normalised comparison, and the last five attempts
- [x] The score explained and both questions answered below

## The similarity score

A phrase of 16 characters has 15 gaps. Each gap is scored on its own, in `scoreGap()` ([js/rhythm.js](js/rhythm.js)):

```
score = 1 - |actual - expected| / (2 × tolerance)     never below 0
```

| Out by | Score |
|---|---|
| Nothing | 100% |
| Half the tolerance | 75% |
| The tolerance | 50% |
| Twice the tolerance or more | 0% |

The similarity is the plain average of all the gaps, and it has to be 70% or more. There is nothing random in it, so the same timings always give the same score.

**The long and short gaps must also fall in the right places.** The average alone has a hole: someone tapping at a steady speed is only a little out on every gap, and can score 80% without any rhythm at all. So `comparePattern()` puts the gaps in order from shortest to longest, for the saved rhythm and for the attempt, and measures how well the two orders agree (Spearman's rank correlation). The result runs from 1 for the same order to 0 for no relation, and an attempt needs 0.4. A perfectly steady beat gets 0, and a human one usually stays close to that. Because only the order counts, one hesitation does not spoil an otherwise good attempt.

This check needs a pattern to look for. If your three recordings do not agree on one, because you type at an even speed, it is switched off and the page tells you so.

**Normalised mode** first stretches or squeezes the attempt to last exactly as long as the saved rhythm, then scores it the same way. Typing everything at half speed is fine. Pausing in different places is not.

If the words are wrong, the score is 0% and the rhythm is not compared.

## Questions from the brief

### 1. Five letters, two Backspaces, then a held Shift and a capital

The handling is in [js/recorder.js](js/recorder.js), and it follows one rule: **there is always exactly one entry for each character in the field.**

Two events share the work:

- `#handleKey()` runs on `keydown` and only notes the time. It ignores any key that adds no text (`event.key.length !== 1`), and blocks letters that are repeating because they are held down.
- `#handleInput()` runs on `input`, after the text has really changed. `findChange()` compares the old and new text, and `applyChange()` makes the same change to the entries.

Typing `hello`, with one action every 100 ms:

| You do | Text | Entry times |
|---|---|---|
| Type `hello` | `hello` | 100, 200, 300, 400, 500 |
| Backspace | `hell` | 100, 200, 300, 400 |
| Backspace | `hel` | 100, 200, 300 |
| Hold Shift | `hel` | 100, 200, 300 |
| Press `P` | `helP` | 100, 200, 300, 900 |

Shift repeats `keydown` while it is held, but its `event.key` is `"Shift"`, which is five characters long, so it is ignored. It never causes an `input` event either, so nothing can be added.

Because the entries follow the text and not the keys, the same code also handles Ctrl+A then Delete, cutting, or clicking into the middle of a word. A change that adds more than one character at once could not have been typed, so it is undone.

The new `P` entry is marked `corrected`, because the gap before it includes the time spent fixing the typo.

### 2. A saved gap of 200 ms, typed in 300 ms

The gap is 100 ms out. `scoreGap(200, 300, tolerance)` gives:

| Tolerance | Calculation | Score for this gap |
|---|---|---|
| 50 ms | 1 − 100 / 100 | **0%** |
| 100 ms (default) | 1 − 100 / 200 | **50%** |
| 200 ms | 1 − 100 / 400 | **75%** |

So with the default setting the answer is exactly **50%**.

Dragging the slider changes `tolerance` and nothing else. The pass mark stays at 70%, and the check on the order of the gaps does not depend on it. A wider tolerance makes the same 100 ms matter less, so every score goes up or stays the same. Your last attempt is scored again as you drag, and the stamp can change from Denied to Unlocked in front of you.

In the chart, a gap counts as "in time" when it scores 50% or more, which means it is within the tolerance.

## Run it locally

The code uses JavaScript modules, which browsers only load over HTTP, so open it through any static server:

```
python -m http.server 8000
```

Then visit `http://localhost:8000`.

To run the tests (Node 20 or later, nothing to install):

```
node --test
```

## Files

| File | Job |
|---|---|
| `js/rhythm.js` | `getIntervals()`, averaging, scoring and comparing patterns |
| `js/recorder.js` | Keeps one timestamp for each character |
| `js/cadence.js` | The chart |
| `js/sounder.js` | Plays a rhythm as clicks |
| `js/vault.js` | Saving, and hashing the passphrase |
| `js/main.js` | The two forms, settings and history |
| `tests/cadencelock.test.js` | Tests for everything that does not need a browser |
