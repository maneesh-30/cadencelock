import test from 'node:test';
import assert from 'node:assert/strict';
import { averageTakes, getIntervals, PASS_MARK, scoreAttempt, scoreGap } from '../js/rhythm.js';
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
