import test from 'node:test';
import assert from 'node:assert/strict';
import { averageTakes, comparePattern, getIntervals, isDistinct, PASS_MARK, scoreAttempt, scoreGap } from '../js/rhythm.js';
import { applyChange, findChange } from '../js/recorder.js';
import { addToHistory, DEFAULT_SETTINGS, hashPhrase, parseVault } from '../js/vault.js';

/** Types a list of texts, one after another, 100 ms apart. */
function type(...versions) {
  let entries = [];
  let before = '';
  versions.forEach((after, i) => {
    entries = applyChange(entries, findChange(before, after), (i + 1) * 100);
    assert.equal(entries.length, after.length, `one entry per character in "${after}"`);
    before = after;
  });
  return entries;
}
const times = (entries) => entries.map((entry) => entry.time);

test('n timestamps give n - 1 gaps', () => {
  assert.deepEqual(getIntervals([1000, 1200, 1250]), [200, 50]);
  assert.deepEqual(getIntervals([1000]), []);
  assert.deepEqual(getIntervals([]), []);
});

test('five letters, two Backspaces, then a capital: entries match the text', () => {
  const entries = type('h', 'he', 'hel', 'hell', 'hello', 'hell', 'hel', 'helP');
  assert.deepEqual(times(entries), [100, 200, 300, 800]);
  assert.deepEqual(entries.map((e) => e.corrected), [false, false, false, true]);
});

test('clearing everything leaves nothing behind', () => {
  const entries = type('a', 'ab', 'abc', '', 'x');
  assert.deepEqual(entries.map((e) => ({ ...e })), [{ time: 500, corrected: false }]);
});

test('replacing a selection and editing in the middle stay in step', () => {
  assert.deepEqual(times(type('a', 'ab', 'abc', 'abcd', 'aX')), [100, 500]);
  const middle = type('a', 'ab', 'abc', 'aXbc');
  assert.deepEqual(times(middle), [100, 400, 200, 300]);
  assert.deepEqual(middle.map((e) => e.corrected), [false, true, true, false]);
  assert.ok(getIntervals(times(middle)).every((gap) => gap >= 0));
});

test('typing over a selection counts the new letter, even if it looks the same', () => {
  assert.deepEqual(findChange('hellp', 'h', 1), { start: 0, removed: 5, inserted: 1 });
  assert.deepEqual(findChange('xaab', 'xb', 2), { start: 1, removed: 3, inserted: 1 });
  assert.deepEqual(findChange('a', 'a', 1), { start: 0, removed: 1, inserted: 1 });
  const entries = applyChange(type('h', 'he', 'hel'), findChange('hel', 'h', 1), 5000);
  assert.deepEqual(times(entries), [5000]);
});

test('repeated letters are added and removed one at a time', () => {
  assert.deepEqual(times(type('a', 'aa', 'aaa', 'aa')), [100, 200]);
});

test('several characters at once are refused', () => {
  assert.equal(applyChange([], findChange('', 'pasted'), 1), null);
});

test('a 200 ms gap typed in 300 ms', () => {
  assert.equal(scoreGap(200, 300, 100), 0.5);
  assert.equal(scoreGap(200, 300, 50), 0);
  assert.equal(scoreGap(200, 300, 200), 0.75);
  assert.equal(scoreGap(200, 200, 20), 1);
});

test('the total is the average of the gaps, and more tolerance never hurts', () => {
  const [saved, typed] = [[100, 200, 300], [100, 300, 500]];
  assert.equal(scoreAttempt(saved, typed, { tolerance: 100 }).percent, 50);
  let last = 0;
  for (let tolerance = 20; tolerance <= 250; tolerance += 5) {
    const { percent, isMatch } = scoreAttempt(saved, typed, { tolerance });
    assert.ok(percent >= last);
    assert.equal(isMatch, percent >= PASS_MARK);
    last = percent;
  }
});

test('normalised mode forgives speed but not a different pattern', () => {
  const saved = [100, 300, 100, 200];
  const slower = saved.map((gap) => gap * 1.8);
  const even = [175, 175, 175, 175];
  const options = { tolerance: 50, isNormalised: true };
  assert.ok(scoreAttempt(saved, slower, options).percent > 99.99);
  assert.ok(!scoreAttempt(saved, slower, { tolerance: 50 }).isMatch);
  assert.ok(!scoreAttempt(saved, even, options).isMatch);
});

// "script wars 2026" typed naturally: longer waits at the spaces and the digits.
const NATURAL = [120, 95, 140, 110, 160, 130, 240, 150, 90, 125, 260, 210, 170, 190, 145];
const jitter = (gaps, size) => gaps.map((gap, i) => gap + size * [1, -1, 0.5, -0.5, 0][i % 5]);

test('an even beat is refused even when it is close in time', () => {
  for (const isNormalised of [false, true]) {
    const options = { tolerance: 100, isNormalised, needsPattern: true };
    for (const even of [130, 156, 170]) {
      const beat = NATURAL.map(() => even);
      assert.ok(scoreAttempt(NATURAL, beat, options).percent >= PASS_MARK, 'the average alone would let it in');
      assert.equal(scoreAttempt(NATURAL, beat, options).isMatch, false);
    }
    assert.ok(scoreAttempt(NATURAL, jitter(NATURAL, 30), options).isMatch);
    const hesitated = jitter(NATURAL, 20).with(4, 700);
    assert.ok(scoreAttempt(NATURAL, hesitated, { ...options, isNormalised: false }).isMatch, 'one pause is forgiven');
  }
});

test('pattern agreement runs from 1 to -1, and a steady beat has none', () => {
  assert.equal(comparePattern([1, 2, 3], [10, 20, 900]), 1);
  assert.equal(comparePattern([1, 2, 3], [3, 2, 1]), -1);
  assert.equal(comparePattern([1, 2, 3], [5, 5, 5]), 0);
});

test('someone who types evenly has no pattern to be held to', () => {
  const takes = (...list) => list.map((intervals) => ({ intervals, corrected: intervals.map(() => false) }));
  assert.equal(isDistinct(takes(NATURAL, jitter(NATURAL, 15), jitter(NATURAL, -15))), true);
  assert.equal(isDistinct(takes([100, 101, 99, 100], [101, 99, 100, 100], [99, 100, 101, 100])), false);
  assert.equal(isDistinct(takes([100, 100, 100], [100, 100, 100], [100, 100, 100])), false);
});

test('profiles saved by an earlier version still load', () => {
  const profile = { salt: 's', hash: 'h', intervals: [100, 200] };
  assert.deepEqual(parseVault(JSON.stringify({ profile })).profile, { ...profile, isDistinct: true });
  assert.equal(parseVault(JSON.stringify({ profile: { ...profile, isDistinct: false } })).profile.isDistinct, false);
});

test('a missing gap scores zero', () => {
  assert.equal(scoreAttempt([100, 100], [100], { tolerance: 100 }).percent, 50);
});

test('averaging leaves out gaps with a correction in them', () => {
  const take = (intervals, corrected = intervals.map(() => false)) => ({ intervals, corrected });
  assert.deepEqual(averageTakes([take([100, 200]), take([130, 200]), take([100, 1500], [false, true])]), [110, 200]);
  assert.deepEqual(averageTakes([take([900], [true]), take([700], [true])]), [800]);
});

test('damaged saved data falls back to defaults', () => {
  for (const json of [null, '', '{', '5', '[]', '{"profile":{"intervals":["x"]}}', '{"settings":{"tolerance":9999},"history":[null,{}]}']) {
    assert.deepEqual(parseVault(json), { profile: null, settings: DEFAULT_SETTINGS, history: [] }, String(json));
  }
});

test('history keeps the newest five', () => {
  let history = [];
  for (let percent = 1; percent <= 7; percent++) history = addToHistory(history, { percent, time: percent });
  assert.deepEqual(history.map((item) => item.percent), [7, 6, 5, 4, 3]);
});

test('the same phrase with another salt has another hash', async () => {
  assert.equal(await hashPhrase('abc', 's1'), await hashPhrase('abc', 's1'));
  assert.notEqual(await hashPhrase('abc', 's1'), await hashPhrase('abc', 's2'));
});
