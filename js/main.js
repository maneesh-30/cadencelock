/** Connects the two forms, the chart and the saved data. */
import { averageTakes, isDistinct, PASS_MARK, scoreAttempt } from './rhythm.js';
import { Recorder } from './recorder.js';
import { CadenceChart } from './cadence.js';
import { play, stop } from './sounder.js';
import { addToHistory, createSalt, hashPhrase, load, save } from './vault.js';

const TAKES_NEEDED = 3;
const SHORTEST_PHRASE = 5;

const $ = (id) => document.getElementById(id);
const vault = load();
const chart = new CadenceChart($('chart'));

let takes = []; // clean repetitions so far, while enrolling
let phrase = ''; // set by the first repetition, forgotten once saved
let lastAttempt = null; // { actual, text, isPhraseRight }

/* ---------- Enrolling ---------- */

const enrolment = new Recorder($('enrol-input'), {
  onChange() {
    tell('enrol', '');
    showEnrolmentChart();
  },
  onBlocked: () => tell('enrol', 'Pasting is blocked. The rhythm has to come from your hands.', true),
});

$('enrol-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { text, take } = enrolment;
  if (text.length < SHORTEST_PHRASE) {
    tell('enrol', `Use at least ${SHORTEST_PHRASE} characters, so there is a rhythm to learn.`, true);
    return;
  }
  if (takes.length && text !== phrase) {
    tell('enrol', 'That does not match the first time you typed it. Try this one again.', true);
    enrolment.clear();
    showEnrolmentChart();
    return;
  }

  phrase = text;
  takes.push(take);
  enrolment.clear();
  if (takes.length < TAKES_NEEDED) {
    tell('enrol', `Got it. Type the same passphrase again, ${TAKES_NEEDED - takes.length} more to go.`);
    renderSteps();
    showEnrolmentChart();
    return;
  }

  const salt = createSalt();
  vault.profile = {
    salt,
    hash: await hashPhrase(phrase, salt),
    intervals: averageTakes(takes),
    isDistinct: isDistinct(takes),
  };
  vault.history = [];
  const isSaved = save(vault);
  startEnrolment();
  renderAll();
  $('unlock-input').focus();
  tell('unlock', isSaved
    ? 'Your rhythm is saved. Now type the passphrase the way you just did.'
    : 'Your rhythm works for now, but this browser will not save it for next time.');
});

function startEnrolment() {
  takes = [];
  phrase = '';
  enrolment.clear();
  tell('enrol', '');
  renderSteps();
}

$('restart').addEventListener('click', () => {
  startEnrolment();
  showEnrolmentChart();
  $('enrol-input').focus();
});

$('forget').addEventListener('click', () => {
  vault.profile = null;
  vault.history = [];
  save(vault);
  startEnrolment();
  renderAll();
  $('enrol-input').focus();
});

function renderSteps() {
  [...$('steps').children].forEach((step, i) => {
    step.classList.toggle('done', i < takes.length);
    if (i === takes.length) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  $('enrol-button').textContent = `Record ${takes.length + 1} of ${TAKES_NEEDED}`;
  $('restart').hidden = takes.length === 0;
}

function showEnrolmentChart() {
  chart.render({
    expected: takes.length ? averageTakes(takes) : [],
    actual: enrolment.take.intervals,
    text: enrolment.text || phrase,
  });
  $('chart-empty').hidden = $('chart').children.length > 0;
}

/* ---------- Unlocking ---------- */

const attempt = new Recorder($('unlock-input'), {
  onChange() {
    if (lastAttempt) clearVerdict();
    tell('unlock', '');
    showAttemptChart(attempt.take.intervals, attempt.text);
  },
  onBlocked: () => tell('unlock', 'Pasting is blocked. The rhythm has to come from your hands.', true),
});

$('unlock-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const { profile, settings } = vault;
  const { text, take } = attempt;
  if (!profile || !text) return;
  attempt.clear();
  const isPhraseRight = await hashPhrase(text, profile.salt) === profile.hash;
  lastAttempt = { actual: take.intervals, text, isPhraseRight };
  const { percent, isMatch } = judge();
  vault.history = addToHistory(vault.history, {
    time: Date.now(), percent, isMatch, isPhraseRight, isNormalised: settings.isNormalised,
  });
  save(vault);
  renderVerdict();
  renderHistory();
});

/** The wrong words score nothing, however good the rhythm. */
function judge() {
  const { intervals, isDistinct: needsPattern } = vault.profile;
  const result = scoreAttempt(intervals, lastAttempt.actual, { ...vault.settings, needsPattern });
  return lastAttempt.isPhraseRight ? result : { ...result, percent: 0, isMatch: false };
}

function showAttemptChart(actual, text) {
  const expected = vault.profile?.intervals ?? [];
  // While typing, only the gaps so far can be compared. Normalising needs the
  // whole phrase, so until then the bars show plain milliseconds.
  const isComplete = actual.length === expected.length;
  const { gapScores, compared } = scoreAttempt(expected.slice(0, actual.length), actual, {
    tolerance: vault.settings.tolerance,
    isNormalised: vault.settings.isNormalised && isComplete,
  });
  chart.render({ expected, actual: compared, text, gapScores });
  $('chart-empty').hidden = $('chart').children.length > 0;
}

function renderVerdict() {
  const { percent, isMatch, hasPattern } = judge();
  const { actual, text, isPhraseRight } = lastAttempt;
  showAttemptChart(actual, text);
  $('verdict').hidden = false;
  $('verdict').className = isMatch ? 'unlocked' : 'denied';
  $('verdict-word').textContent = isMatch ? 'Unlocked' : 'Denied';
  $('verdict-score').textContent = `${Math.floor(percent)}% similar`;
  let reason = `Needs ${PASS_MARK}% or more.`;
  if (percent >= PASS_MARK && !hasPattern) reason = 'Close in time, but the long and short gaps are not where yours are.';
  if (!isPhraseRight) reason = 'The passphrase is wrong, so the rhythm was not compared.';
  $('verdict-reason').textContent = reason;
  $('play-attempt').hidden = false;
}

function clearVerdict() {
  lastAttempt = null;
  $('verdict').hidden = true;
  $('play-attempt').hidden = true;
}

/* ---------- Settings: the last attempt is judged again as they change ---------- */

$('tolerance').addEventListener('input', () => {
  vault.settings.tolerance = $('tolerance').valueAsNumber;
  settingsChanged();
});
$('modes').addEventListener('change', () => {
  vault.settings.isNormalised = $('mode-normalised').checked;
  settingsChanged();
});

function settingsChanged() {
  save(vault);
  renderSettings();
  if (lastAttempt) renderVerdict();
  else if (attempt.text) showAttemptChart(attempt.take.intervals, attempt.text);
}

function renderSettings() {
  const { tolerance, isNormalised } = vault.settings;
  $('tolerance').value = tolerance;
  $('tolerance-value').textContent = `${tolerance} ms`;
  $('tolerance-hint').textContent = `A gap that is ${tolerance} ms out scores 50%. One that is ${tolerance * 2} ms out scores 0%.`;
  $('mode-normalised').checked = isNormalised;
  $('mode-strict').checked = !isNormalised;
}

/* ---------- Playing a rhythm ---------- */

function playRhythm(intervals) {
  play(intervals, (key) => chart.highlight(key), () => chart.highlight(-1));
}
$('play-saved').addEventListener('click', () => playRhythm(vault.profile.intervals));
$('play-attempt').addEventListener('click', () => playRhythm(lastAttempt.actual));
addEventListener('pagehide', stop);

/* ---------- The rest of the page ---------- */

function tell(form, text, isProblem = false) {
  $(`${form}-message`).textContent = text;
  $(`${form}-message`).classList.toggle('problem', isProblem);
}

function renderHistory() {
  $('history').replaceChildren(...vault.history.map((item) => {
    const row = document.createElement('tr');
    const mode = item.isNormalised ? 'Normalised' : 'Strict';
    const result = item.isMatch ? 'Unlocked' : 'Denied';
    const cells = [
      new Date(item.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      `${Math.floor(item.percent)}%`,
      item.isPhraseRight ? result : `${result}, wrong words`,
      mode,
    ];
    for (const text of cells) row.append(Object.assign(document.createElement('td'), { textContent: text }));
    row.className = item.isMatch ? 'unlocked' : 'denied';
    return row;
  }));
  $('history-table').hidden = vault.history.length === 0;
  $('history-empty').hidden = vault.history.length > 0;
}

function renderAll() {
  const hasProfile = Boolean(vault.profile);
  $('enrol-form').hidden = hasProfile;
  $('enrolled').hidden = !hasProfile;
  $('enrolled-length').textContent = hasProfile ? vault.profile.intervals.length + 1 : '';
  $('even-note').hidden = !hasProfile || vault.profile.isDistinct;
  $('unlock-fields').disabled = !hasProfile;
  $('play-saved').hidden = !hasProfile;
  attempt.clear();
  clearVerdict();
  tell('unlock', hasProfile ? '' : 'Record your rhythm first.');
  renderSettings();
  renderHistory();
  showAttemptChart([], '');
}

startEnrolment();
renderAll();
if (!crypto.subtle) tell('enrol', 'Open this page over https or on localhost. The browser needs that to protect the passphrase.', true);
