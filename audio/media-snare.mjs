// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Learn a spectral template from accents in the recording. Yoshii,
// Goto, and Okuno describe template adaptation in drum recognition.
// https://staff.aist.go.jp/m.goto/PAPER/IEEETASLP200701yoshii.pdf
export const bands = 8;

// A typical snare in this recording needs several clear, similar accents.
// Return extra strikes only. The main detector has priority either side.
export function quietSnares({samples, frames, profile, anchors, known, rise, median, hop, size, rate}) {
  if (anchors.length < 8) return [];
  const burst = new Float64Array(frames.length);
  // Integrate 15 ms of positive spectral changes. A single frame depends
  // too much on where the strike landed within a hop.
  function change(i, k) {
    const at = i * bands + k;
    return profile[at] + (profile[at - bands] ?? 0) + (profile[at + bands] ?? 0);
  }
  for (let i = 0; i < frames.length; i++) {
    burst[i] = frames[i].head + (frames[i - 1]?.head ?? 0) + (frames[i + 1]?.head ?? 0);
  }
  function wires(i) {
    let high = -burst[i];
    for (let j = Math.max(0, i - 1); j <= Math.min(i + 1, frames.length - 1); j++)
      high += frames[j].flux[1] + frames[j].flux[2];
    return high;
  }
  const typical = median(anchors.map(i => burst[i]));
  const strong = anchors.filter(i => burst[i] > typical / 5 && wires(i) < burst[i]);
  // Pitched strings can match the head alone. Require ringing at
  // 25 to 50 ms, within 20 dB of the initial head. For darker snares
  // accept this energy in the 800 to 3200 Hz band if there is also
  // sustained noise above it. Scale for recordings with little treble
  // bandwidth above 3200 Hz.
  const bandwidth = Math.min(1, (rate / 2 - 3200) / 3200);
  function ringing(i) {
    const floor = .01 * rise(i, 0, 5, 3), high = rise(i, 5, 10, 2);
    if (high >= floor) return true;
    const mid = rise(i, 5, 10, 1) - rise(i, 5, 10, 3);
    return mid >= floor && high * 16 >= mid * bandwidth &&
      high * 8 >= rise(i, 0, 5, 2) && mid * 8 >= rise(i, 0, 5, 1) - rise(i, 0, 5, 3);
  }
  if (strong.length < 8 || strong.filter(ringing).length < strong.length / 2) return [];

  // Normalize each strike before taking the median in each band. Reject a
  // collection of unrelated sounds even if a few match the median shape.
  const shape = Array.from({length:bands}, (_, k) => median(strong.map(i => change(i, k) / burst[i])));
  const sum = shape.reduce((a, b) => a + b, 0);
  if (sum < .5) return [];
  function similarity(i) {
    let common = 0;
    for (let k = 0; k < bands; k++) common += Math.sqrt(change(i, k) * shape[k]);
    return Math.min(1, common / Math.sqrt(burst[i] * sum));
  }
  if (strong.filter(i => similarity(i) >= .95).length < .75 * strong.length) return [];

  const level = median(strong.map(i => burst[i]));
  const hits = [];
  let cursor = 0, last = -100;
  for (let i = 10; i < frames.length - 11; ++i) {
    // Look for local peaks 9 to 60 dB below the accents.
    const value = burst[i];
    if (value > level / 8 || value < level * 1e-6 || i - last < 10) continue;
    while (cursor < known.length && known[cursor] < i - 10) cursor++;
    if (cursor < known.length && known[cursor] <= i + 10) continue;
    let peak = true;
    for (let j = i - 4; j <= i + 4; ++j) if (burst[j] > value) peak = false;
    if (!peak || !ringing(i)) continue;

    // The same attack spreads over more overlapping frames with a longer
    // FFT. Scale flux by hops per window. Require a 3 dB rise and fall.
    const body = rise(i, 0, 5, 3);
    if (value * size < 2 * hop * body || body < 2 * rise(i, -10, -3, 3) || rise(i, 6, 11, 3) > body / 2) continue;
    const low = frames[i - 1].flux[0] + frames[i].flux[0] + frames[i + 1].flux[0];
    const wire = wires(i);
    if (low > value / 3 || wire < .01 * value || wire > value) continue;
    // Compare three frames of attack with eight frames of decay. Demand
    // triple the mean flux.
    let prior = 0;
    for (let j = i - 10; j < i - 2; ++j) prior += frames[j].head;
    if (value < prior * 9 / 8) continue;
    const score = similarity(i);
    if (score < .9) continue;
    hits.push({i, confidence:score ** 2});
    last = i;
  }
  return withoutEchoes(samples, hop, strong, hits);
}

// A regular delay can be intentional. Suppress a tap only if the same
// gain and sample delay also reproduce the noise of adjacent accents.
function withoutEchoes(samples, hop, strong, hits) {
  if (!hits.length) return hits;
  const delta = k => samples[k] - samples[k - 1];
  // Align the sharpest edges despite onset quantization.
  function edge(frame) {
    const end = Math.min(samples.length, (frame + 5) * hop);
    let best = Math.max(1, (frame - 1) * hop);
    for (let j = best + 1; j < end; j++)
      if (Math.abs(delta(j)) > Math.abs(delta(best))) best = j;
    return best;
  }
  // A sampled kit may replay the same sound. Compare 32 slope signs
  // across 20 ms. Any duplicate makes this evidence ambiguous.
  const counts = new Map();
  const accents = strong.map(frame => {
    const at = edge(frame);
    if (at + 4 * hop > samples.length) return {at};
    let shape = 0;
    for (let j = 0; j < 32; j++) shape = (shape << 1) | Number(delta(at + Math.floor(j * hop / 8)) > 0);
    counts.set(shape, (counts.get(shape) ?? 0) + 1);
    return {at, shape};
  });
  // Compare first differences so a ringing head alone cannot explain
  // the match. Allow -30 dB residual relative to the delayed signal.
  function match(a, b, gain) {
    if (b + 15 * hop > samples.length) return null;
    let xx = 0, xy = 0, yy = 0;
    for (let j = 0; j < 4 * hop; ++j) {
      const x = delta(a + j), y = delta(b + j);
      xx += x * x;
      xy += x * y;
      yy += y * y;
    }
    if (!xx || !yy) return null;
    gain ??= xy / xx;
    if (!(yy + gain * (gain * xx - 2 * xy) < .001 * yy)) return null;
    // The same sampled attack can lead to a different decay. Check the
    // waveform over the full 75 ms of a nominal drum note as well.
    let error = 0, power = 0;
    for (let j = 0; j < 15 * hop; j++) {
      const y = samples[b + j];
      error += (y - gain * samples[a + j]) ** 2;
      power += y * y;
    }
    return error < .001 * power ? gain : null;
  }
  let index = -1;
  return hits.filter(({i}) => {
    while (index + 1 < strong.length && strong[index + 1] < i) ++index;
    if (index < 0) return true;
    const source = accents[index].at, copy = edge(i), lag = copy - source;
    if (lag < 4 * hop) return true;
    const gain = match(source, copy);
    if (gain === null || Math.abs(gain) >= .5) return true;
    // Require eight consecutive examples, as many as the template.
    // Skipping one could mistake alternating dynamics for a fixed gain.
    const first = Math.max(0, Math.min(index - 3, strong.length - 8));
    for (let j = first; j < first + 8; j++) {
      const {at, shape} = accents[j];
      if (shape === undefined || counts.get(shape) > 1 || match(at, at + lag, gain) === null) return true;
    }
    return false;
  });
}
