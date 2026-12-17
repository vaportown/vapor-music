// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {fft} from '../audio/analyze.mjs';
import {lanes} from '../track/catalog.mjs';
import {bands, quietSnares} from './media-snare.mjs';

// The CLI needs to catch interrupts during analysis. In a browser this
// also lets a worker see a cancel message before it starts the next batch.
async function yieldTurn(signal) {
  signal?.throwIfAborted();
  if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
  else await new Promise(resolve => (globalThis.setImmediate ?? setTimeout)(resolve, 0));
  signal?.throwIfAborted();
}

// Each sliding median replaces one known element of a sorted window.
// Keep equal values together and move only the intervening elements.
function replace(sorted, first, size, old, value) {
  if (old === value) return;
  const last = first + size - 1;
  let i = first;
  while (i < last && sorted[i] < old) ++i;
  while (i < last && sorted[i + 1] < value) {
    sorted[i] = sorted[i + 1];
    ++i;
  }
  while (i > first && sorted[i - 1] > value) {
    sorted[i] = sorted[i - 1];
    --i;
  }
  sorted[i] = value;
}

// Share a mask between channels to keep panning intact. Each frame needs a
// neighborhood of spectra, so the working set stays fixed as a song grows.
export async function separate({rate, left, right}, signal) {
  const n = 2 ** Math.round(Math.log2(rate * .046)), hop = n / 4;
  const count = Math.ceil(left.length / hop) + 3, bins = n / 2 + 1;
  const width = Math.min(17, count), history = new Float64Array(bins * width), band = new Float64Array(17);
  const window = Float64Array.from({length: n}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));
  const channels = right ? [left, right] : [left];
  const harmonic = channels.map(() => new Float32Array(left.length));
  const frames = Array.from({length: width}, () => ({
    energy: new Float64Array(bins),
    spectra: channels.map(() => ({re: new Float64Array(n), im: new Float64Array(n)})),
  }));
  function analyze(frame) {
    const {energy, spectra} = frames[frame % width], offset = (frame - 3) * hop;
    for (let ch = 0; ch < channels.length; ch++) {
      const {re, im} = spectra[ch];
      im.fill(0);
      for (let i = 0; i < n; i++) re[i] = window[i] * (channels[ch][i + offset] ?? 0);
      fft(re, im);
    }
    for (let i = 0; i < bins; i++) {
      let power = 0;
      for (const {re, im} of spectra) power += re[i] ** 2 + im[i] ** 2;
      replace(history, i * width, width, energy[i], power);
      energy[i] = power;
    }
  }
  let next = 0;
  for (let f = 0; f < count; f++) {
    if (!(f % 64)) await yieldTurn(signal);
    const end = Math.min(count, Math.max(width, f + 9));
    while (next < end) analyze(next++);
    const {energy, spectra} = frames[f % width];
    // Sustained partials persist across frames. Attacks spread across bins.
    // Reflect the real spectrum at DC and Nyquist. Shifting a whole
    // neighborhood away from DC can turn a low kick into a held tone.
    band.fill(0);
    for (let j = -8; j <= 8; j++) replace(band, 0, 17, 0, energy[Math.abs(j)]);
    for (let k = 0; k < bins; k++) {
      if (k) replace(band, 0, 17, energy[Math.abs(k - 9)], energy[k + 8 < bins ? k + 8 : n - k - 8]);
      const h = history[k * width + (width >> 1)];
      const mask = h / (h + band[8] + 1e-30);
      for (let ch = 0; ch < channels.length; ch++) {
        const {re, im} = spectra[ch];
        re[k] *= mask;
        im[k] *= -mask;
        if (k > 0 && k < n / 2) {
          re[n - k] = re[k];
          im[n - k] = -im[k];
        }
      }
    }
    // Inverse via conjugation. Four overlapping squared Hann windows sum to 1.5.
    const offset = (f - 3) * hop;
    for (let ch = 0; ch < channels.length; ch++) {
      const {re, im} = spectra[ch];
      fft(re, im);
      for (let i = Math.max(0, -offset); i < Math.min(n, left.length - offset); i++)
        harmonic[ch][i + offset] += re[i] * window[i] / (1.5 * n);
    }
  }
  const stereo = ([a, b = a]) => ({left: a, right: b, rate});
  const percussive = channels.map((channel, ch) => channel.map((value, i) => value - harmonic[ch][i]));
  return {harmonic: stereo(harmonic), percussive: stereo(percussive)};
}

export function downmix({left, right}) {
  if (!right) return left;
  let l = 0, r = 0, both = 0;
  const mono = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++) {
    mono[i] = .5 * (left[i] + right[i]);
    both += mono[i] ** 2;
    l += left[i] ** 2;
    r += right[i] ** 2;
  }
  // A polarity-inverted channel can cancel a whole part in the sum.
  return both < .025 * (l + r) ? (l >= r ? left : right) : mono;
}

// YIN's cumulative mean normalized difference. Compute all lag products
// with one zero-padded autocorrelation, accounting for shorter overlaps.
function detector(rate, low, high, bass = false) {
  const shortest = Math.floor(rate / high), longest = Math.ceil(rate / low);
  const width = Math.ceil(Math.max(longest * 2.7, rate * .04)), size = 2 ** Math.ceil(Math.log2(2 * width));
  const re = new Float64Array(size), im = new Float64Array(size);
  const power = new Float64Array(width + 1), values = new Float64Array(longest + 2);
  // A high note can have a period between two samples. Evaluate the
  // half-sample differences before the threshold test, or an exact
  // two-cycle lag can win and put that note an octave too low.
  const diffs = new Float64Array(longest + 2);
  // Keep enough neighbors for strong second partials near Nyquist
  // (for example A-sharp 6 in an 8 kHz recording).
  const radius = 24;
  const half = Float64Array.from({length: radius}, (_, i) => {
    const x = i + .5;
    return Math.sin(Math.PI * x) / (Math.PI * x) * (.5 + .5 * Math.cos(Math.PI * x / radius));
  });
  const sum = 2 * half.reduce((a, b) => a + b);
  function between(i) {
    let v = 0;
    for (let j = 0; j < half.length; j++)
      v += half[j] * (diffs[Math.abs(i - j)] + diffs[i + j + 1]);
    return v / sum;
  }
  const buffer = new Float64Array(width);
  return (samples, center) => {
    const start = center - (width >> 1);
    const count = Math.min(samples.length - start, width), first = Math.max(0, -start);
    if (count - first < 4) return;
    let mean = 0;
    for (let i = first; i < count; i++) mean += samples[start + i];
    mean /= count - first;
    for (let i = 0; i < width; i++) {
      buffer[i] = i < first || i >= count ? 0 : samples[start + i] - mean;
      power[i + 1] = power[i] + buffer[i] ** 2;
    }
    const level = Math.sqrt(power[width] / width);
    if (level < 1e-5) return;
    re.set(buffer);
    re.fill(0, width);
    im.fill(0);
    fft(re, im);
    for (let i = 0; i < size; ++i) re[i] = re[i] ** 2 + im[i] ** 2;
    im.fill(0);
    fft(re, im);
    let total = 0;
    values[0] = 1;
    for (let lag = 1; lag < values.length; lag++) {
      const energy = power[width - lag] + power[width] - power[lag];
      const diff = Math.max(0, energy - 2 * re[lag] / size) / (width - lag);
      total += diff;
      diffs[lag] = diff;
      values[lag] = total > 0 ? diff * lag / total : 1;
    }
    let period = 0, minimum = 1;
    for (let i = shortest; i <= longest; i++) {
      const value = values[i];
      if (!(value <= values[i - 1] && value < values[i + 1])) continue;
      // Refine the minimum on the unnormalized difference curve.
      // At longer periods, one whole sample gives enough resolution.
      let x = diffs[i - 1], y = diffs[i], z = diffs[i + 1], off = 0, resolution = 1;
      if (i < 20) {
        const left = between(i - 1), right = between(i);
        resolution = .5;
        if (left < y && left < right) { z = y; y = left; off = -.5; }
        else if (right < y) { x = y; y = right; off = .5; }
        else { x = left; z = right; }
      }
      const curve = x + z - 2 * y;
      const delta = curve > 0 ? Math.max(-.5, Math.min(.5, .5 * (x - z) / curve)) : 0;
      const cost = diffs[i] > 0 ? Math.max(0, value * (y - .25 * delta * (x - z)) / diffs[i]) : 0;
      if (cost < minimum) {
        minimum = cost;
        period = i + off + resolution * delta;
        if (cost < .1) break;
      }
    }
    if (!period || minimum > (bass ? .35 : .28)) return;
    const hz = rate / period;
    if (hz < low * .99 || hz > high * 1.01) return;
    const point = {midi: 69 + 12 * Math.log2(hz / 440), level, confidence: 1 - minimum};
    if (bass) {
      // Reserve a weak period for a short attack only if it also beats
      // the octave below. Two similar costs can mean a loud second partial.
      const twice = Math.round(2 * period), halfLag = Math.round(period / 2);
      if (minimum > .28) {
        if (twice <= longest && values[twice] < minimum + .12) return;
        point.weak = true;
      }
      if (halfLag >= shortest && values[halfLag] <= Math.min(.35, minimum + .12))
        point.octave = 1 - values[halfLag];
    }
    return point;
  };
}

// Reduce the search cost for high-rate inputs with a windowed sinc low-pass.
function decimate(samples, factor) {
  if (factor === 1) return samples;
  const span = factor * 6, fc = .42 / factor;
  const weights = Float64Array.from({length: 2 * span + 1}, (_, i) => {
    const x = i - span;
    return x ? .5 * (1 + Math.cos(Math.PI * x / span)) * Math.sin(2 * Math.PI * fc * x) / (Math.PI * x) : 2 * fc;
  });
  const result = new Float32Array(Math.ceil(samples.length / factor));
  for (let i = 0; i < result.length; ++i) {
    const start = i * factor - span;
    const end = Math.min(samples.length - start, weights.length);
    let y = 0;
    for (let j = Math.max(0, -start); j < end; j++) y += weights[j] * samples[start + j];
    result[i] = y;
  }
  return result;
}

// The pitch window spans about ten hops. A staccato note can ring
// for less than that. Keep a weak period only on an isolated burst
// with a stable pitch and a low enough crossing rate for a bass line.
function resolveBass(rows, envelope, samples, hop, rate, peak) {
  for (let i = 0; i < rows.length;) {
    if (!rows[i]) { ++i; continue; }
    const first = rows[i], start = i;
    let weak = 0, strength = 0, stable = true;
    while (rows[i]) {
      const row = rows[i++];
      if (row.weak) ++weak;
      if (Math.abs(row.midi - first.midi) > .25) stable = false;
      strength = Math.max(strength, row.level);
    }
    if (!weak) continue;
    const count = i - start;
    if (stable && count >= 5 && count <= 10 && count - weak < 5 &&
        Math.min(envelope[start - 1] ?? 0, envelope[start - 2] ?? 0) < .1 * strength &&
        Math.min(envelope[i] ?? 0, envelope[i + 1] ?? 0) < .1 * strength) {
      const cycles = (count - 1) * hop * 440 * 2 ** ((first.midi - 69) / 12) / rate;
      // Admit up to three oscillations per period for strong overtones.
      let crossings = 0;
      for (let n = start * hop + 1; n <= (i - 1) * hop; ++n)
        if ((samples[n] < 0) !== (samples[n - 1] < 0)) ++crossings;
      if (cycles >= 2 && crossings <= 6 * cycles) {
        peak = Math.max(peak, strength);
        continue;
      }
    }
    for (let j = start; j < i; j++) {
      if (rows[j].weak) rows[j] = undefined;
    }
  }
  // A subharmonic can win the search during the attack. Only follow
  // an octave at the release if it fits every frame and the release
  // is too brief to be a separate note.
  for (let i = 0; i < rows.length; ++i) {
    const point = rows[i];
    if (!point?.octave || rows[i - 1]) continue;
    let j = i;
    while (j < i + 10 && rows[j]?.octave && Math.abs(rows[j].midi - point.midi) < .4) ++j;
    if (j - i < 5) continue;
    let k = j;
    while (k < j + 4 && rows[k] && Math.abs(rows[k].midi - point.midi - 12) < .4) ++k;
    if (k - j < 3 || rows[k] || (envelope[k] ?? 0) > point.level * .2) continue;
    for (let n = i; n < j; n++) {
      rows[n].midi += 12;
      rows[n].confidence = rows[n].octave;
    }
  }
  return peak;
}

export async function melody(audio, kind, signal) {
  const factor = Math.max(1, Math.floor(audio.rate / 10000)), rate = audio.rate / factor;
  const samples = decimate(downmix(audio), factor);
  // Keep the top of the search above a high B's vibrato. Crossing
  // the cutoff for several frames would split one sustained attack.
  const detect = kind === 'bass' ? detector(rate, 28, 440, true) : detector(rate, 48, 2150);
  const rows = [], notes = [];
  let peak = 0;
  const hop = Math.round(rate * .01);
  const envelope = new Float32Array(Math.ceil(samples.length / hop));
  for (let t = 0; t < samples.length; t += hop) {
    if (!(rows.length % 64)) await yieldTurn(signal);
    const point = detect(samples, t);
    // Use a short envelope to place attacks. The longer pitch window alone
    // would place a bass note several frames before its first sounding sample.
    let power = 0;
    const from = Math.max(0, t - (hop >> 1)), to = Math.min(samples.length, t + (hop >> 1));
    for (let i = from; i < to; ++i) power += samples[i] ** 2;
    envelope[rows.length] = Math.sqrt(power / (to - from));
    rows.push(point && power > (to - from) * point.level ** 2 * .06 ? point : undefined);
    if (point && !point.weak && point.level > peak) peak = point.level;
  }
  if (kind === 'bass') peak = resolveBass(rows, envelope, samples, hop, rate, peak);
  // A short bend can leave fewer than five frames on the final pitch.
  // Require an isolated run of at most 200 ms, rapid motion in one
  // direction for the first 50 ms, then a level pitch and a release.
  function resolveBend(i) {
    for (let k = 1; k <= 4; k++) if (rows[i - k]) return;
    const first = rows[i].midi;
    if (!rows[i + 2] || Math.abs(rows[i + 2].midi - first) < .65) return;
    // Two short notes can look like one bend. A stable first period
    // loses confidence as the pitch window crosses the boundary.
    if (rows[i + 2].confidence < rows[i].confidence) return;
    const direction = Math.sign(rows[i + 2].midi - first);
    let j = i, extreme = first;
    while (j < i + 20 && rows[j + 1]) {
      const prior = rows[j].midi, next = rows[j + 1].midi;
      ++j;
      const step = (next - prior) * direction;
      if (Math.abs(step) > 1.6 || j <= i + 5 && step < .02) return;
      if ((next - extreme) * direction > 0) extreme = next;
      if ((extreme - next) * direction > .6) return;
    }
    if (j - i < 5 || rows[j + 1] || Math.abs(extreme - first) < 1) return;
    if (Math.abs(rows[j - 3].midi - extreme) > .35 || (envelope[j + 1] ?? 0) > .5 * rows[j].level) return;
    // Confirm the pitch with two overlapping periods. Time rising
    // crossings against rising crossings and falling against falling.
    // Extra crossings from overtones must also agree with YIN.
    const end = Math.min(samples.length - 1, j * hop + (hop >> 1));
    const begin = Math.max(1, Math.max(i, j - 8) * hop);
    let near = 0, far = 0, candidate;
    for (let n = end; n >= begin; n--) {
      const x = samples[n - 1], y = samples[n];
      if ((x < 0) === (y < 0)) continue;
      const at = n - y / (y - x);
      if (far) {
        const value = 69 + 12 * Math.log2(rate / (far - at) / 440);
        if (candidate !== undefined && Math.abs(candidate - value) < .35 && Math.round(candidate) === Math.round(value)) {
          const center = (candidate + value) / 2;
          if (Math.abs(center - extreme) > .6 || direction * (center - first) < .8) return;
          for (let k = i; k <= j; k++) rows[k].midi = center;
          return;
        }
        candidate = value;
      }
      far = near;
      near = at;
    }
  }
  // Compare the waveform with itself one target period later.
  // Silence and runs shorter than two cycles give no answer.
  function periodicity(pitch, first, end) {
    const period = Math.round(rate / (440 * 2 ** ((pitch - 69) / 12)));
    if (end - first < 2 * period) return;
    let cross = 0, power = 0;
    for (let n = first + period; n < end; ++n) {
      const a = samples[n], b = samples[n - period];
      cross += a * b;
      power += a * a + b * b;
    }
    if (power > 0) return 2 * cross / power;
  }
  // A bent bass attack can precede a stable period by more than 100 ms.
  // Limit both searches to 160 ms and stop at a rest or a pitch jump.
  const search = 16;
  function attack(start, last, strength, pitch, previous) {
    const estimated = Math.max(0, (start - .5) * hop / rate);
    const lower = Math.max(start - search, previous ? Math.floor(previous.end * rate / hop) : 0);
    const sustained = kind === 'bass' && previous && last - start >= search &&
      previous.end - previous.start >= search * hop / rate;
    let quiet = start - 1;
    while (quiet >= lower && envelope[quiet] > .08 * strength) quiet--;
    if (quiet < lower && lower > 0) {
      if (!previous) return estimated;
      if (estimated - previous.end > .08) {
        // A new pluck can rise over a ringing tail before its period
        // stabilizes. Require a sharp rise sustained past one frame.
        if (kind === 'bass') {
          for (let j = lower + 2; j <= start; ++j) {
            const tail = Math.max(envelope[j - 1], envelope[j - 2]);
            if (envelope[j] > Math.max(3 * tail, .8 * strength) &&
                envelope[j + 1] > Math.max(1.5 * tail, .45 * strength)) return (j - .5) * hop / rate;
          }
          // Split a continuous sound if the new period emerges
          // across the gap. A noisy rest may stay loud throughout.
          if (sustained) {
            for (let j = lower; j <= start; ++j) if (envelope[j] < .25 * strength) return estimated;
            const mid = Math.round((lower + start) * hop / 2);
            if (periodicity(pitch, mid, start * hop) > .5 &&
                periodicity(pitch, lower * hop, mid) < .5) return mid / rate;
          }
        }
        return estimated;
      }
      // Without a rest, split a short gap between periodic frames. Across
      // a semitone, the old pitch can mask the start of the transition.
      let boundary = (estimated + previous.end) / 2;
      if (Math.abs(pitch - previous.pitch) === 1) {
        const earliest = start - 5;
        let j = start - 1;
        while (j >= earliest && rows[j] && Math.abs(rows[j].midi - pitch) < .8) j--;
        // If the earliest frame agrees with a sustained
        // first note, wait for the nearest semitone to change.
        if (sustained && j < earliest &&
            Math.abs(rows[earliest].midi - previous.pitch - previous.cents / 100) < .2) {
          while (j < start - 1 && Math.abs(rows[j + 1].midi - pitch) > .5) ++j;
        }
        if (j < start - 2) boundary = Math.max(previous.start + .04, (j + .5) * hop / rate);
      }
      return boundary;
    }
    // Near the noise floor, a scrape can start well before the note.
    // Keep a soft attack if the waveform already carries its period.
    if (kind === 'bass' && quiet > lower && start - quiet > 5 &&
        Math.min(envelope[quiet - 1], envelope[quiet]) > .04 * strength) {
      let rise = quiet + 1;
      while (rise < start && !rows[rise] &&
          (envelope[rise] < .25 * strength || envelope[rise + 1] < .25 * strength)) ++rise;
      if (periodicity(pitch, (quiet + 1) * hop, rise * hop) < .1) quiet = rise - 1;
    }
    // Locate the rise within the hop after a quiet frame.
    let sample = Math.max(0, quiet * hop);
    while (sample < start * hop && Math.abs(samples[sample]) < .1 * strength) sample++;
    return Math.max(sample / rate, previous?.end ?? 0);
  }
  // Five successive frames within 20 cents of a semitone identify the
  // target of a short bend. A gap or a leap preserves a separate attack.
  function settled(start) {
    const first = rows[start].midi;
    let center = Math.round(first), stable = 0;
    for (let j = start; j < start + search && rows[j]; j++) {
      const value = rows[j].midi, nearest = Math.round(value);
      if (Math.abs(value - first) > 2.5 || (j > start && Math.abs(value - rows[j - 1].midi) > .6)) break;
      if (nearest !== center) { center = nearest; stable = 0; }
      if (Math.abs(value - center) > .2) stable = 0;
      else if (++stable >= 5) return center;
    }
    return Math.round(first);
  }
  for (let i = 0; i < rows.length;) {
    const first = rows[i];
    if (!first || first.level < peak * .025) { ++i; continue; }
    if (kind === 'bass') resolveBend(i);
    const previous = notes.at(-1), start = i, target = settled(i);
    // A trill can already have returned to the previous pitch by the end
    // of the search. Preserve a neighboring note when the two touch.
    const pitch = previous?.pitch === target && previous.end >= (i - 1) * hop / rate
      ? Math.round(first.midi) : target;
    let hits = 0, last = i, strength = 0, confidence = 0, average = 0;
    while (i < rows.length && i - last <= 3) {
      const point = rows[i];
      if (point && point.level >= peak * .012 && Math.abs(point.midi - pitch) < .76) {
        if (hits >= 5 && point.level > 2.1 * (rows[i - 2]?.level ?? 0) && point.level > .3 * strength) {
          // A trough within one low cycle can fail the envelope test.
          // Bridge one audible frame only if both sides remain periodic.
          const trough = kind === 'bass' && !rows[i - 2] && envelope[i - 2] > .08 * strength &&
            rows[i - 3]?.confidence > .95 && rows[i - 1]?.confidence > .95 &&
            Math.abs(point.midi - rows[i - 3].midi) < .25;
          if (!trough) break;
        }
        strength = Math.max(strength, point.level);
        last = i;
        confidence += point.confidence;
        average += point.midi;
        ++hits;
      }
      ++i;
    }
    i = last + 1;
    if (hits < 5) continue;
    // A sustained tone can remain periodic well into a room or instrument
    // tail. Look back for a steep fall over four hops, stopping at the
    // last strong frame so an earlier swell cannot shorten the note.
    let release = last;
    for (let j = last; j >= start + 6; j--) {
      const level = rows[j]?.level, prior = rows[j - 4]?.level;
      if (level >= strength * .5) break;
      if (prior >= strength * .2 && level < prior * .4) release = j - 2;
    }
    const onset = attack(start, last, strength, pitch, previous);
    if (previous) previous.end = Math.min(previous.end, onset);
    notes.push({
      pitch, start: onset,
      end: Math.min(audio.left.length / audio.rate, (release + .5) * hop / rate),
      confidence: confidence / (last - start + 1), velocity: Math.max(1, Math.round(120 * Math.sqrt(strength / peak))),
      cents: Math.round(100 * (average / hits - pitch)),
    });
  }
  return notes;
}

export async function drums(audio, signal) {
  const samples = downmix(audio), {rate} = audio;
  const n = 2 ** Math.round(Math.log2(rate * .028)), hop = Math.round(rate / 200);
  const re = new Float64Array(n), im = new Float64Array(n), prev = new Float64Array(n / 2);
  const window = Float64Array.from({length: n}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));
  // Keep the upper half of the treble band available at lower sample rates.
  const upper = Math.min(6400, (3200 + rate / 2) / 2);
  const halfWindow = Math.ceil(n / (2 * hop));
  const frames = [], hits = [], peaks = [0, 0, 0];
  const profile = new Float64Array(Math.ceil(samples.length / hop) * bands);
  for (let i = 0; i < samples.length; i += hop) {
    if (!(frames.length % 64)) await yieldTurn(signal);
    for (let j = 0; j < n; j++) re[j] = (samples[i + j - n / 2] ?? 0) * window[j];
    im.fill(0);
    fft(re, im);
    // Additional power bands isolate a snare head (145 to 800 Hz) and
    // the upper frequencies of a cymbal.
    const flux = [0, 0, 0], power = [0, 0, 0, 0, 0];
    let head = 0;
    for (let k = 1; k < n / 2; k++) {
      const f = rate * k / n, band = f < 145 ? 0 : f < 3200 ? 1 : 2;
      const magnitude = Math.sqrt(re[k] ** 2 + im[k] ** 2) / n;
      const change = Math.max(0, magnitude - prev[k]) ** 2;
      flux[band] += change;
      prev[k] = magnitude;
      power[band] += magnitude ** 2;
      if (band === 1 && f < 800) {
        power[3] += magnitude ** 2;
        head += change;
        // Group nearby FFT bins in 80 Hz bands up to 800 Hz.
        profile[frames.length * bands + Math.max(0, Math.floor(f / 80) - 2)] += change;
      }
      if (f >= upper) power[4] += magnitude ** 2;
    }
    for (let j = 0; j < 3; j++) peaks[j] = Math.max(peaks[j], flux[j]);
    frames.push({flux, power, head});
  }
  // Classify the attack and its following body together. A swept kick can
  // begin above the snare band, and its decay can overlap several hats.
  function rise(frame, from, to, band) {
    let total = 0;
    for (let j = frame + from; j < frame + to; j++) total += frames[j]?.power[band] ?? 0;
    return total / (to - from);
  }
  // Measure up to 40 ms after the beater click to catch the low pulse.
  function attack(frame, band) {
    let peak = 0;
    const end = frame + (band === 0 ? 8 : 5);
    for (let j = frame - 1; j <= end; j++) peak = Math.max(peak, frames[j]?.flux[band] ?? 0);
    return peak;
  }
  const velocity = (strength, band) => Math.max(1, Math.round(120 * (strength / (peaks[band] + 1e-12)) ** .25));
  const last = [-100, -100, -100], previous = [];
  const energy = ([low, mid, high]) => low + mid + high;
  // The low band spans few bins and needs more averaging. The treble
  // decays quickly, so a short lookback preserves quieter subdivisions.
  const lookback = [12, 6, 4], weight = [6, 1, .75];
  // A hit at the cut can ring into both noise estimates. Discount the
  // tail when power falls by about half a dB from the first 15 to 40 ms.
  const opening = from => energy([0, 1, 2].map(band => rise(0, from, from + 6, band)));
  const startup = opening(3) > 1.125 * Math.min(opening(10), opening(18)) ? .5 : 4;
  const novelty = frames.map(({flux, power}, i) => {
    // Padding a fading note at the cut can mimic a strike in another band.
    if (i && i * hop + n / 2 > samples.length && energy(power) < energy(frames[i - 1].power)) return 0;
    return Math.max(...flux.map((value, band) => {
      // At the start, estimate the floor from two later windows so an
      // accent in one of them cannot mask a quiet first strike.
      // A little full-band power keeps a nearly silent band from
      // moving the detected onset into the tail of a cymbal.
      const floor = i < 6
        ? startup * Math.min(rise(i, 10, 16, band), rise(i, 18, 24, band)) + 1e-7 * energy(power)
        : weight[band] * rise(i, -lookback[band], -1, band);
      return value / (.001 * peaks[band] + floor + 1e-12);
    }));
  });
  const attacks = [], hats = [], brightness = [], snares = [], cymbals = [];
  for (let i = 0; i < frames.length; i++) {
    if (novelty[i] < .4) continue;
    let local = 0;
    for (let j = Math.max(0, i - 6); j <= Math.min(frames.length - 1, i + 6); j++)
      if (j !== i) local = Math.max(local, novelty[j]);
    if (novelty[i] < local) continue;
    const thump = attack(i, 0);
    const power = [0, 1, 2, 3, 4].map(band => {
      const prior = rise(i, band === 2 || band === 4 ? -4 : -8, -1, band);
      const body = rise(i, band === 0 ? 3 : 0, band === 0 ? 11 : 5, band);
      const level = Math.max(0, body - 1.6 * prior);
      if (band !== 0) return level;
      // Look for a second attack under a ringing kick. A tail alone
      // can carry low frequencies across several hat strikes.
      if (thump < Math.max(.001 * peaks[0], prior * .03)) return 0;
      return thump > .125 * peaks[0] ? Math.max(level, Math.min(body, thump)) : level;
    });
    const [low, mid, high, skin, top] = power;
    const kick = low > 2e-10 && low > Math.max(mid, high) * .12;
    // A bright snare may retain little head resonance after separation.
    // Look for the head and wires ringing together after the attack.
    const priorHigh = rise(i, -8, -1, 2);
    const tail = Math.max(0, rise(i, 5, 10, 2) - priorHigh);
    const head = rise(i, 5, 10, 3) - rise(i, -8, -1, 3);
    const bright = top > high * .6, sustained = tail > high * .5;
    const wires = tail > Math.max(high * .15, mid * .02) && mid > high * 2;
    const resonant = skin > top * .3;
    const snare = mid > 2e-10 && skin > Math.max(high * .125, peaks[1] * .002) &&
      (resonant || sustained && skin > top * .15) && (skin > high || head > skin * .1) &&
      (!kick || wires && (!bright || sustained && skin > low * .5));
    // A hat outlasts the beater click. Over a snare, look for a separate
    // burst of high frequencies that fades before the wires.
    const ring = rise(i, halfWindow, halfWindow + 3, 2) - priorHigh;
    const burst = resonant && top > Math.max(rise(i, 6, 12, 4) * 1.5, high * .3);
    const hat = high > 2e-10 && high > mid * .04 &&
      (!kick || tail > high * .05 || ring > high * .1 && (bright || high > mid * .2)) &&
      (!snare || burst || high > tail * 2);
    // Separation can lose the head of a quiet snare, particularly under
    // a ringing kick. Measure the 800–3200 Hz wire noise independently
    // of the head, against hats and stronger snares in this recording.
    if (!kick && !snare && !hat) continue;
    const hit = {i, thump, power, kick, snare, hat};
    attacks.push(hit);
    if (kick || high <= 2e-10 || snare && skin <= high) continue;
    const noise = (a, b) => rise(i, a, b, 1) - rise(i, a, b, 3);
    const floor = noise(-8, -1), start = noise(0, 5);
    const ratio = Math.max(0, start - 1.6 * floor) / high;
    if (snare) snares.push(ratio);
    else {
      hats.push(ratio);
      brightness.push(top / high);
      // The wires ring past the first 25 ms, then fade by 50–80 ms.
      if (start > 8 * floor && noise(5, 10) > start / 3 && noise(10, 16) < start / 3 &&
          tail > high * .15 && tail < high)
        hit.ratio = ratio;
    }
  }
  const median = values => values.sort((a, b) => a - b)[values.length >> 1];
  const snareRatio = median(snares), hatRatio = median(hats), hatTop = median(brightness);
  // A muffled kit or a narrow treble band can leave even ordinary hats
  // stronger below 3200 Hz. Such hats are poor references for the wires.
  const distinct = snares.length >= 2 && hats.length >= 4 && hatRatio < 1;
  for (const [j, hit] of attacks.entries()) {
    const {i, thump, power, kick, snare, hat, ratio} = hit;
    const [low, mid, high, , top] = power;
    // Require the wires to resemble the accented snare and stand out
    // by at least 6 dB over a usual hat. Reserve nearby attacks for
    // confidently detected notes, even if they come a few frames later.
    const ghost = distinct && ratio !== undefined &&
      ratio > Math.max(.25, hatRatio * 4, snareRatio / 3) && ratio < snareRatio * 3 &&
      top / high < hatTop * 2 / 3 && (attacks[j + 1]?.i ?? Infinity) >= i + 10;
    const active = [kick, snare || ghost, hat];
    for (let band = 0; band < 3; band++) {
      if (!active[band] || i - last[band] < 10) continue;
      const lane = ['k', 's', 'h'][band], start = i * hop / rate;
      if (previous[band]) previous[band].end = Math.min(previous[band].end, start);
      const strength = band === 0 ? thump : attack(i, band);
      hits.push({
        pitch: lanes[lane].gm, lane, start, end: Math.min(audio.left.length / rate, start + .075),
        confidence: ghost && band === 1 ? ratio / (1 + ratio) : power[band] / (low + mid + high),
        velocity: velocity(strength, band),
      });
      if (band === 2) cymbals.push({note: hits.at(-1), i, snare: snare || ghost, mid, high,
        space: (attacks[j + 1]?.i ?? frames.length) - i});
      previous[band] = hits.at(-1);
      last[band] = i;
    }
  }
  // Preserve louder hits, including the snare wires detected under a hat.
  const anchors = attacks.filter(a => a.snare && !a.kick && a.power[1] > a.power[2]).map(a => a.i);
  const known = hits.filter(h => h.lane === 's').map(h => Math.round(h.start * rate / hop));
  const soft = quietSnares({samples, frames, profile, anchors, known, rise, median, hop, size: n, rate});
  if (soft.length) {
    for (const {i, confidence} of soft) {
      const start = i * hop / rate;
      // Follow the head alone. A simultaneous hat can dominate the
      // upper part of the snare band and reverse two stroke levels.
      let peak = 0;
      for (let j = i - 1; j <= i + 5; ++j) peak = Math.max(peak, frames[j].head);
      hits.push({pitch: lanes.s.gm, lane: 's', start, end: Math.min(audio.left.length / rate, start + .075),
        velocity: velocity(peak, 1), confidence});
    }
    hits.sort((a, b) => a.start - b.start);
    let pending;
    for (const h of hits) if (h.lane === 's') {
      if (pending) pending.end = Math.min(pending.end, h.start);
      pending = h;
    }
  }
  // A long ring can also be a ride. Learn the tone of short hats
  // first, then listen for the plates to come together.
  const closed = [], ringing = [];
  for (const [j, cymbal] of cymbals.entries()) {
    const {note, i, snare, mid, high, space} = cymbal;
    if (snare || space <= 20) continue;
    const start = rise(i, 0, 5, 2), prior = rise(i, -8, -1, 2);
    if (prior >= .15 * start) continue;
    const air = rise(i, 0, 5, 4) / start;
    const late = rise(i, 15, 20, 2), tail = Math.min(rise(i, 10, 15, 2), late) - prior;
    if (tail < .04 * start) closed.push(air);
    // Measure how much energy remains 50 ms after the initial burst.
    // An amplitude decay time under 100 ms fits a shorter stroke.
    const body = rise(i, 5, 10, 2), fade = (late - prior) / (body - prior);
    // A beater can mask the treble of a simultaneous hat for the first 25 ms.
    const brightAttack = mid < high;
    if ((brightAttack || rise(i, 5, 10, 1) < body) && tail > .1 * start && tail < start &&
        fade > Math.exp(-1) && fade < 1 && Math.abs(air - rise(i, 15, 20, 4) / late) < .2)
      ringing.push({note, i, air, start, fade, brightAttack, next: cymbals[j + 1]?.i ?? frames.length});
  }
  if (closed.length < 3) return hits;
  const closedAir = median(closed);
  for (const {note, i, air, start, fade, brightAttack, next} of ringing) {
    if (Math.abs(air - closedAir) >= .2) continue;
    // Without a second strike, distinguish a muted ride by its 800 to
    // 3200 Hz resonance. Allow at most 3 dB more than a typical hat.
    const wire = rise(i, 5, 15, 1) - rise(i, 5, 15, 3);
    const similar = hatRatio < 1 && wire <= 2 * hatRatio * rise(i, 5, 15, 2);
    // A soft closing stroke can be hidden by the ring. Compare power
    // 25 ms before and 110 ms after that stroke. Require at least 6 dB
    // more loss than the earlier decay predicts over these 135 ms.
    const limit = Math.min(i + 90, next + 3, frames.length - 25 - halfWindow);
    let contact;
    for (let j = i + 20; j <= limit; j++) {
      const before = rise(j, -8, -1, 2), earlier = rise(j, -18, -11, 2);
      if (before <= .025 * start || before >= earlier) continue;
      const flux = frames[j].flux[2];
      // Center the seven-frame treble peak search on this strike.
      if (brightAttack && flux >= attack(j - 2, 2) && flux > .25 * before &&
          rise(j, 20, 25, 2) < before * .25 * fade ** 2.7) {
        contact = j;
        break;
      }
      // A soft pedal closure may have no strike. Require two consecutive
      // 50 ms drops at least 6 dB steeper than the preceding ring.
      if (!similar || contact || j + 19 + halfWindow > next || before <= earlier * Math.exp(-1)) continue;
      const muted = rise(j, 2, 9, 2), after = rise(j, 12, 19, 2);
      if (muted < before * .25 * fade && after > 0 && after < muted * .25 * fade) contact = j;
    }
    if (contact) {
      note.lane = 'o';
      note.pitch = lanes.o.gm;
      note.end = Math.min(next, contact) * hop / rate;
    }
  }
  return hits;
}
