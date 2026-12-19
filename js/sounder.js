/** Plays a rhythm back as the clicks of a telegraph sounder. */
let context = null;

function click(at) {
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.type = 'square';
  tone.frequency.setValueAtTime(1900, at);
  tone.frequency.exponentialRampToValueAtTime(240, at + 0.018);
  volume.gain.setValueAtTime(0.16, at);
  volume.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
  tone.connect(volume).connect(context.destination);
  tone.start(at);
  tone.stop(at + 0.06);
}

let timers = [];

export function stop() {
  timers.forEach(clearTimeout);
  timers = [];
  context?.close();
  context = null;
}

/**
 * @param {number[]} intervals gaps in ms
 * @param {(keyIndex: number) => void} onBeat called as each key sounds
 * @param {() => void} onEnd
 */
export function play(intervals, onBeat, onEnd) {
  stop();
  context = new AudioContext();
  const start = context.currentTime + 0.1;
  let elapsed = 0;
  [0, ...intervals].forEach((gap, key) => {
    elapsed += gap;
    click(start + elapsed / 1000);
    timers.push(setTimeout(onBeat, 100 + elapsed, key));
  });
  timers.push(setTimeout(() => { stop(); onEnd(); }, 100 + elapsed + 250));
}
