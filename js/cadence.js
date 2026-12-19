/**
 * The cadence chart. Each gap between two keys gets a pair of bars: the saved
 * rhythm, and the rhythm being typed. Taller means a longer wait.
 */
const LONGEST = 400; // ms at full height, unless the saved rhythm is slower

const showSpace = (character) => (character === ' ' ? '␣' : character ?? '·');

export class CadenceChart {
  constructor(list) { this.list = list; }

  /**
   * @param {object} view
   * @param {number[]} view.expected saved gaps, or [] if there are none yet
   * @param {number[]} view.actual gaps typed so far
   * @param {string} view.text what has been typed
   * @param {number[]} [view.gapScores] 0 to 1 for each gap, if it can be judged
   */
  render({ expected, actual, text, gapScores = [] }) {
    const count = Math.max(expected.length, actual.length);
    const longest = Math.max(LONGEST, ...expected.map((gap) => gap * 1.5));
    while (this.list.children.length > count) this.list.lastChild.remove();
    while (this.list.children.length < count) this.list.append(createGap());

    [...this.list.children].forEach((item, i) => {
      const has = { expected: i < expected.length, actual: i < actual.length };
      const share = (gap) => Math.min(1, gap / longest);
      item.style.setProperty('--expected', has.expected ? share(expected[i]) : 0);
      item.style.setProperty('--actual', has.actual ? share(actual[i]) : 0);
      // Being out by less than the tolerance scores above a half.
      const isJudged = has.actual && gapScores[i] !== undefined;
      item.classList.toggle('match', isJudged && gapScores[i] >= 0.5);
      item.classList.toggle('mismatch', isJudged && gapScores[i] < 0.5);

      const [from, to] = [showSpace(text[i]), showSpace(text[i + 1])];
      item.querySelector('.keys').textContent = i + 1 < text.length ? `${from}${to}` : '··';
      const parts = [`Gap ${i + 1}`];
      if (has.expected) parts.push(`saved ${Math.round(expected[i])} ms`);
      if (has.actual) parts.push(`typed ${Math.round(actual[i])} ms`);
      if (isJudged) parts.push(`${Math.round(gapScores[i] * 100)}% match`);
      item.querySelector('.detail').textContent = parts.join(', ');
      item.title = parts.join(', ');
    });
  }

  /** Lights up the bars leading to a key while the rhythm is played back. */
  highlight(key) {
    [...this.list.children].forEach((item, i) => item.classList.toggle('beat', i === key - 1));
  }
}

function createGap() {
  const item = document.createElement('li');
  for (const name of ['bars', 'keys', 'detail']) {
    const part = document.createElement('span');
    part.className = name;
    if (name !== 'detail') part.setAttribute('aria-hidden', 'true');
    item.append(part);
  }
  for (const name of ['expected', 'actual']) {
    const bar = document.createElement('i');
    bar.className = name;
    item.firstChild.append(bar);
  }
  return item;
}
