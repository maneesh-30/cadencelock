/** The arithmetic of rhythm: gaps, averages and scores. Pure functions. */

/** Average score, in percent, needed to unlock. */
export const PASS_MARK = 70;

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
 */
export function scoreAttempt(expected, actual, { tolerance, isNormalised = false }) {
  const total = (gaps) => gaps.reduce((sum, gap) => sum + gap, 0);
  const scale = isNormalised && total(actual) > 0 ? total(expected) / total(actual) : 1;
  const compared = actual.map((gap) => gap * scale);
  const gapScores = expected.map((gap, i) => scoreGap(gap, compared[i] ?? Infinity, tolerance));
  const percent = gapScores.length ? (100 * total(gapScores)) / gapScores.length : 0;
  return { percent, isMatch: percent >= PASS_MARK, gapScores, compared };
}
