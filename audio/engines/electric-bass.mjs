// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, midiHz, noiseSource, section, sine, tau} from '../dsp.mjs';

// Smooth the corner of a triangular pluck across the area of contact.
// This is the ramp max(0, x) convolved with a raised cosine.
function lift(x, radius) {
  if (x <= -radius) return 0;
  if (x >= radius) return x;
  return (x + radius) ** 2 / (4 * radius) - radius * (1 + Math.cos(Math.PI * x / radius)) / (2 * Math.PI ** 2);
}

// A pair of oppositely travelling waves unrolled into one delay.
// Odd displacement starts the string at rest. An even step gives it
// velocity instead, as when the thumb strikes across the lower strings.
function pull(line, period, point, {width, edge, thumb, speed, span, travel}) {
  for (let i = 0; i < line.length; i++) {
    const x = (i * 2 - line.length) / period;
    const u = Math.abs(x), d = u - point;
    const corner = (1 - edge) * lift(d, width) + edge * lift(d, width * .22);
    const displacement = Math.sign(x) * (u - corner / (1 - point)) / point;
    // The pad rolls off the string. Its last contact falls slightly
    // across the original pluck point. The two excite different modes.
    const z = clamp(.5 + .5 * (d - travel) / span, 0, 1);
    const strike = speed * (1 - point - travel - z * z * (3 - 2 * z));
    line[i] = strike + displacement * (thumb ? .79 : 1);
  }
}

function voltage(line, mask, length, left, right, field) {
  const a = line[left & mask], b = line[(left + length) & mask];
  const c = line[(right - length) & mask], d = line[right & mask];
  // Approximate flux as quadratic in displacement. Multiplying the
  // velocity by its slope makes a nearer string drive the coil harder.
  return (b - a - (d - c)) * (1 + field * (a + b - c - d));
}

// As a sliding finger crosses the winding, the crossing rate and
// rubbing force both track its speed. Filter the moving component
// and surface noise through a fixed longitudinal resonance.
function slideContact(open, fret, from, rate, random) {
  const string = midiHz(open), turns = 1750 * Math.sqrt(string / 41);
  const ring = section(biquad('bandpass', Math.min(.38 * rate, 1530 * 2 ** (fret / 12)), rate, 1.2));
  let position = turns * string / midiHz(from), phase = 0;
  return frequency => {
    const next = turns * string / frequency, step = Math.abs(next - position);
    position = next;
    phase += step * (1 + .055 * random());
    const rub = sine(phase) * clamp((.46 - step) * 12, 0, 1);
    return .047 * Math.min(1, rate * step / 1800) * ring.run(.22 * rub + random());
  };
}

export function bassString(p, note, rate, t60, seed) {
  const {pitch, hz, vel} = note;
  const plucked = p.glide === 0 || note.glideFrom == null;
  // Choose the delay at the higher endpoint to bound the number of
  // ticks needed per sample at the start of a downward slide.
  const top = plucked ? hz : Math.max(hz, midiHz(note.glideFrom));
  // Above the bass register a preview rate may leave too few
  // samples for two pickup taps. Keep only the resolved root.
  if (top * 8 > rate) {
    const level = Math.min(.48, Math.sqrt(110 / hz));
    return {phase: 0, step: 1 / rate, max: .45 * rate, level, decay: 10 ** (-3 / (Math.min(t60, 1200 / hz) * rate))};
  }
  const random = noiseSource(Math.imul(seed, 0x9e3779b1));
  const low = plucked ? pitch : Math.min(pitch, Math.round(note.glideFrom));
  const open = low < 28 ? 23 : low < 33 ? 28 : low < 38 ? 33 : low < 43 ? 38 : 43;
  const fret = clamp(pitch - open, 0, 16);
  const finger = p.style === 'finger', slap = p.style === 'slap', fretless = p.style === 'fretless';
  const hard = clamp(p.hard + .54 * (vel - .7) + .045 * random(), .03, 1);
  // Run the guide on a pitch clock. During a slide the pickups and
  // frets keep their places on the same delay, without resetting phase.
  const period = clamp(Math.min(rate, 24000) / top, 8, 4096);
  const w = tau / period;
  // Winding loss per circuit falls as the number of circuits per
  // second rises. A damping hand also absorbs the upper partials.
  const cutoff = (slap ? 1640 : 3900) * Math.sqrt(hz / 55) * (.76 + .4 * hard) / (1 + 3 * (p.palm || 0));
  const pole = Math.exp(-tau * cutoff / (hz * period));
  // A shallow loss above the first few modes makes the tone round
  // off sooner than the fundamental, even on a long open string.
  const shelf = Math.exp(-3.6 * w), loss = .302 / hz;
  const phase = z => Math.atan2(z * Math.sin(w), 1 - z * Math.cos(w)) / w;
  const lag = phase(pole) + phase(shelf) - phase((1 - loss) * shelf / (1 - loss * shelf));
  const stiff = .028 * Math.sqrt(41 / midiHz(open)) * 2 ** (fret / 18);
  // Set dispersion independently of the fractional sample that
  // corrects the loop length. Both allpasses are exact at the root.
  const dispersion = Math.sqrt(1 + (stiff * period) ** 2);
  const n = Math.floor(period - lag - dispersion);
  const tune = d => Math.tan(.5 * w * d) / Math.tan(.5 * w);
  const delay = tune(dispersion), fraction = tune(period - n - lag - dispersion);
  const bend = (1 - delay) / (1 + delay), align = (1 - fraction) / (1 + fraction);
  const line = new Float32Array(1 << Math.ceil(Math.log2(n))), mask = line.length - 1;
  const point = clamp(p.pick * (1 + .155 * random()), .03, .5);
  const width = Math.min(point, (finger ? .173 : fretless ? .128 : slap ? .065 : .118) * (1.48 - 1.22 * hard));
  const thumb = slap && pitch < 38 && plucked;
  const speed = thumb ? .19 + .21 * vel : (finger ? .082 : fretless ? .032 : .117) * hard * (plucked ? 1 : .18);
  const span = thumb ? Math.min(point, .047 + width) : (finger ? .029 : .023) * (1.42 - hard);
  const travel = (finger ? .022 : .015) * random();
  pull(line.subarray(0, n), period, point, {width, edge: finger ? .052 : .14, thumb, speed, span, travel});
  const decay = 10 ** (-3 * (fret ? 1.12 : 1) / (hz * t60));
  // The early motion dies sooner than the sustained vibration.
  let extra = (slap || fretless ? .09 : fret ? .31 : .17) * vel;
  const fade = Math.exp(-1 / (.22 * hz * period));
  // Above the gap, scatter displacement between the waves at the
  // first fret or a soft spot on the fingerboard. Reflect at most
  // the excess so that the obstacle cannot supply energy.
  const reach = fretless ? .047 : .0561;
  const arm = Math.max(1, Math.round(.5 * (period * reach - (period - n))));
  const gap = (slap ? .286 : 2 * reach / point * (fretless ? .81 : 1.5)) * (1.54 - .85 * vel + .08 * random());
  const contact = plucked ? slap ? .685 : fretless ? .39 : .42 : 0;
  // A fixed magnetic pickup senses velocity over a narrow aperture.
  // Integration across its width gives two differences of displacement.
  const scale = period * 2 ** (fret / 12);
  const length = Math.max(1, Math.round((slap ? .011 : .013) * scale));
  // Leave one sample between the two edges on a short delay.
  const tap = position => clamp(Math.round(.5 * (n - length - position * scale)), 1, Math.floor(.5 * (n - length - 1)));
  const near = tap(p.sensor), bridge = p.bridge ? tap(p.bridge) : 0;
  const field = .076 * vel;
  const gain = .78 * period / (2 * tau * length) * Math.sqrt(point * (1 - point) / .16);
  // Extend the straight segment through the filter state. A zero
  // state would produce a click at the nut on every round trip.
  const slope = line[1] - line[0];
  let smooth = line[0] - slope / (1 - pole), slow = smooth - slope * shelf / (1 - shelf);
  let reflected = smooth + loss * (slow - smooth) - slope * delay, late = reflected - slope * fraction;
  // Scatter and filter in blocks. A power-of-two buffer lets the
  // pickup and obstacle share one moving index at every string length.
  const size = 512, block = new Float32Array(size + 3);
  let cursor = 0;
  function fill(start) {
    let x = smooth, y = reflected, z = slow, r = late, k = cursor;
    for (let i = start; i <= size + 2; i++) {
      if (contact) {
        const b = (k + arm) & mask, c = (k + n - arm) & mask;
        const excess = line[b] - line[c] - gap;
        if (excess > 0) {
          line[b] -= contact * excess;
          line[c] += contact * excess;
        }
      }
      const previous = x + loss * (z - x), before = y;
      x += (1 - pole) * (line[k] - x);
      z += (1 - shelf) * (x - z);
      y = bend * (x + loss * (z - x) - y) + previous;
      r = align * (y - r) + before;
      line[(k + n) & mask] = decay * r;
      let v = voltage(line, mask, length, k + near, k + n - near, field);
      if (bridge) v += .4 * (voltage(line, mask, length, k + bridge, k + n - bridge, field) - v);
      block[i] = v * gain * (1 + extra);
      extra *= fade;
      k = (k + 1) & mask;
    }
    smooth = x;
    slow = z;
    reflected = y;
    late = r;
    cursor = k;
  }
  fill(1);
  if (plucked) {
    // A fingertip or plectrum skims the winding once as it slips free.
    // Keep that contact short and outside the recirculating string.
    const sampleRate = period * hz;
    const release = Math.min(size, Math.ceil((.019 + .002 * random()) * sampleRate));
    const band = (finger || fretless ? 2130 : slap ? 3620 : 3170) * (1 + .13 * random());
    const scrape = section(biquad('bandpass', band, sampleRate, 1.41));
    const level = (finger ? .08 : fretless ? .18 : slap ? .168 : .129) * hard;
    for (let i = 0; i < release; i++) {
      const x = i / release, u = 1 - x, pressure = 9.48 * x * u * u * u;
      block[i + 1] += level * pressure * scrape.run(random());
    }
  }
  const step = period / rate;
  // Raising the string increases its tension. Approximate the pitch
  // excursion as proportional to energy in the initial displacement.
  const stretch = plucked ? (finger ? .0046 : fretless ? .002 : slap ? .0086 : .0074) * vel * vel : 0;
  const settle = Math.exp(-1 / (Math.min(.16, .08 * t60) * rate));
  const rub = plucked ? null : slideContact(open, fret, note.glideFrom, rate, random);
  const travelFrames = Math.ceil((p.glide ?? .07) * rate * (fretless ? 1.5 : 1));
  return {block, size, phase: 0, fill, stretch, settle, step, max: .45 * rate, rub, travelFrames};
}

export function sampleBass(guide, frequency) {
  let phase = guide.phase;
  const block = guide.block;
  if (!block) {
    guide.phase += guide.step * Math.min(guide.max, frequency);
    guide.level *= guide.decay;
    return guide.level * sine(phase);
  }
  // Carry the three neighbours across each block for a cubic read.
  while (phase >= guide.size) {
    phase -= guide.size;
    block[0] = block[guide.size];
    block[1] = block[guide.size + 1];
    block[2] = block[guide.size + 2];
    guide.fill(3);
  }
  const i = phase | 0, t = phase - i;
  const a = block[i], b = block[i + 1], c = block[i + 2], d = block[i + 3];
  const output = b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  guide.phase = phase + guide.step * Math.min(guide.max, frequency * (1 + guide.stretch));
  guide.stretch *= guide.settle;
  if (!guide.rub) return output;
  const sliding = output + guide.rub(frequency);
  if (--guide.travelFrames <= 0) guide.rub = null;
  return sliding;
}

export function playBass(out, p, note, rate, t60, slide, off) {
  const clock = bassString(p, note, rate, t60, note.seed);
  const duration = (p.glide ?? .07) * rate;
  const frets = Math.round(Math.abs(12 * slide));
  const stop = 10 ** (-3 / (rate * Math.max(.02, p.damp)));
  const mute = 1 - Math.exp(-tau * (125 + note.hz * 2.4) / rate);
  const rise = 1 / (.004 * rate);
  let pressure = 1, stopped = 0;
  for (let i = 0; i < out.length; i++) {
    let hz = note.hz;
    if (slide && i < duration) {
      const x = 1 - i / duration, position = x * x * (3 - 2 * x);
      // Dwell a little at each fret without jumping the string phase.
      const u = frets * position;
      const travel = frets ? position - (8 * sine(u) - sine(2 * u)) / (6 * tau * frets) : position;
      hz *= 2 ** (slide * travel);
    }
    let value = sampleBass(clock, hz);
    if (i >= off) {
      // The damping finger takes the top off the last vibration.
      pressure *= 1 - (1 - stop) * Math.min(1, (i - off) * rise);
      stopped += mute * (value - stopped);
      value += (1 - pressure) * (stopped - value);
    }
    out[i] = value * pressure;
  }
  return out;
}
