/** The arithmetic of rhythm: gaps, averages and scores. Pure functions. */

/** Average score, in percent, needed to unlock. */
export const PASS_MARK = 70;

/**
 * How far the order of an attempt's gaps must agree with the saved order, from
 * -1 (opposite) through 0 (unrelated) to 1 (the same).
 */
const PATTERN_MARK = 0.4;

/** How well the recorded takes must agree before their pattern can be relied on. */
const DISTINCT_MARK = 0.6;

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Gaps between neighbouring key presses. n timestamps give n - 1 gaps. */
export function getIntervals(timestamps) {
  return timestamps.slice(1).map((time, i) => Math.max(0, time - timestamps[i]));
}

/**
 * Averages several takes of the same phrase, gap by gap.
 *
 * A gap that contains a correction says how long it took to fix a typo, not how
 * the person types, so it is left out when another take has a clean one.
 *
 * @param {{ intervals: number[], corrected: boolean[] }[]} takes
 */
export function averageTakes(takes) {
  return takes[0].intervals.map((_, gap) => {
    const clean = takes.filter((take) => !take.corrected[gap]);
    const usable = clean.length ? clean : takes;
    return usable.reduce((sum, take) => sum + take.intervals[gap], 0) / usable.length;
  });
}

/** The place of each value from shortest to longest. Equal values share a place. */
function rank(values) {
  return values.map((value) => {
    const shorter = values.filter((other) => other < value).length;
    const equal = values.filter((other) => other === value).length;
    return shorter + (equal - 1) / 2;
  });
}

/**
 * Do the long and short gaps fall in the same places? This is Spearman's rank
 * correlation. Using the order and not the lengths means one hesitation cannot
 * outweigh everything else. A steady beat has no order, so it gives 0.
 */
export function comparePattern(expected, actual) {
  const [a, b] = [rank(expected), rank(actual)];
  const middle = (expected.length - 1) / 2;
  const product = (x, y) => x.reduce((sum, value, i) => sum + (value - middle) * (y[i] - middle), 0);
  const size = Math.sqrt(product(a, a) * product(b, b));
  return size ? product(a, b) / size : 0;
}

/**
 * Was there a repeatable pattern in the takes? Each one is compared with the
 * average of the others. Someone who types at an even speed has no pattern to
 * match, and must not be locked out for that.
 */
export function isDistinct(takes) {
  return average(takes.map((take) =>
    comparePattern(take.intervals, averageTakes(takes.filter((other) => other !== take))))) >= DISTINCT_MARK;
}

/**
 * Scores one gap from 0 to 1.
 *
 *   score = 1 - |actual - expected| / (2 * tolerance), never below 0
 *
 * A perfect match scores 1, being out by the tolerance scores 0.5, and being
 * out by twice the tolerance or more scores 0.
 */
export function scoreGap(expected, actual, tolerance) {
  return Math.max(0, 1 - Math.abs(actual - expected) / (2 * tolerance));
}

/**
 * Compares an attempt with the saved profile.
 *
 * In normalised mode the attempt is first stretched or squeezed to last as long
 * as the profile. That forgives typing the whole phrase slower or faster, and
 * judges only the pattern of long and short gaps.
 *
 * The average score alone would let a steady beat in, because every gap is then
 * only a little out. So with `needsPattern`, the order of the gaps has to agree
 * as well.
 */
export function scoreAttempt(expected, actual, { tolerance, isNormalised = false, needsPattern = false }) {
  const total = (gaps) => gaps.reduce((sum, gap) => sum + gap, 0);
  const scale = isNormalised && total(actual) > 0 ? total(expected) / total(actual) : 1;
  const compared = actual.map((gap) => gap * scale);
  const gapScores = expected.map((gap, i) => scoreGap(gap, compared[i] ?? Infinity, tolerance));
  const percent = gapScores.length ? (100 * total(gapScores)) / gapScores.length : 0;
  const hasPattern = !needsPattern
    || (actual.length === expected.length && comparePattern(expected, actual) >= PATTERN_MARK);
  return { percent, hasPattern, isMatch: percent >= PASS_MARK && hasPattern, gapScores, compared };
}
