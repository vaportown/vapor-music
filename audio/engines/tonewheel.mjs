// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, biquad, clamp, delayLine, midiHz, noiseSource, section, sine, tau} from '../dsp.mjs';

// Hammond, US 1,956,350, rotor chart. A 20 Hz drive gives the wheels
// twelve speeds. The teeth double each octave.
const gear = [85/104, 71/82, 67/73, 70/72, 69/67, 84/77, 74/64, 98/80, 96/74, 88/64, 67/46, 108/70];
const wheel = Array.from({length: 91}, (_, i) => {
  // The last seven wheels use 192 teeth on the shafts for F through B.
  const teeth = i < 84 ? 2 ** (1 + Math.floor(i / 12)) : 192;
  const hz = 20 * gear[i % 12 + (i < 84 ? 0 : 5)] * teeth;
  return {hz, phase: noiseSource(Math.imul(i + 1, 0x9e3779b9))()};
});
const bars = [.5, 1.5, 1, 2, 3, 4, 5, 6, 8];
const offset = bars.map(ratio => Math.round(12 * Math.log2(ratio)));

// Table III in the B-3/C-3 service manual. The lowest twelve wheels
// belong to the pedals. An upper partial beyond wheel 91 repeats below.
function pickup(key, bar) {
  let pitch = key + offset[bar];
  if (key >= 36 && key <= 96) {
    if (pitch < 36) pitch += 12;
    while (pitch > 114) pitch -= 12;
  }
  return wheel[pitch - 24] ?? {hz: midiHz(pitch), phase: .17 * pitch};
}

function contact(out, rate, start, bounce, hz, phase, gain, accent, slide) {
  // The switches connect to turning wheels. The phase at contact
  // includes the time the key took to reach its busbar.
  const step = tau * hz / rate, stop = Math.min(out.length, start + bounce);
  const limit = Math.min(out.length, Math.max(stop, slide?.length ?? 0, accent ? Math.ceil(.29 * rate) : 0));
  const delay = slide ? slide.at(-1) - (slide.length - 1) / rate : 0;
  let i = start;
  const perSample = Math.exp(-1 / (rate * .038));
  let extra = accent;
  for (; i < limit; i++) {
    // Two short interruptions as the spring settles on the busbar.
    const t = (i - start) / bounce;
    const closed = t < .19 || (t > .37 && t < .69) || t > .78;
    const seconds = slide?.[i] ?? i / rate + delay;
    if (closed) out[i] += (gain + extra) * sine(phase + hz * seconds);
    extra *= perSample;
  }
  if (i >= out.length) return;
  // A constant-speed wheel follows a sinusoidal recurrence. It needs
  // two samples of history and one coefficient for the rest of the note.
  const angle = tau * (phase + hz * delay) + i * step, c = 2 * Math.cos(step);
  let prev = gain * Math.sin(angle - step), x = gain * Math.sin(angle);
  for (; i < out.length; i++) {
    out[i] += x;
    const next = c * x - prev;
    prev = x;
    x = next;
  }
}

export function tonewheel(p, note, rate, left, right, voices) {
  const {hz, dur} = note, vel = clamp(note.vel, 0, 1);
  const from = note.glideFrom == null ? hz : midiHz(note.glideFrom);
  if (!left.length || !(vel > 0 && hz > 0 && from > 0) || !Number.isFinite(rate / Math.min(hz, from))) return;
  if (Math.max(hz, from) > rate * .44) return;
  const key = note.pitch ?? Math.round(69 + 12 * Math.log2(hz / 440));
  if (!Number.isFinite(key)) return;
  const tune = hz / midiHz(key), random = noiseSource(note.seed);
  // Integrate the glide once. The whole registration follows the same slide.
  const glide = .07 / 3;
  const slide = hz === from ? null : Float64Array.from({length: Math.min(left.length, Math.ceil(rate * .3))},
    (_, i) => i / rate + (from / hz - 1) * glide * (1 - Math.exp(-i / (rate * glide))));
  // Moro, McPherson, and Sandler (2017). A fast press shortens the
  // spread of the contacts and lengthens the early bounce of each spring.
  const spread = .0011 + .007 * (1 - vel);
  const top = rate * .44 / (Math.max(1, from / hz) * 2 ** (p.vib / 1200));
  const rank = right ? new Float32Array(left.length) : left;
  for (let v = 0; v < voices; v++) {
    const position = right ? 2 * v / (voices - 1) - 1 : 0;
    const ratio = tune * 2 ** ((position * p.detune) / 1200);
    if (right) rank.fill(0);
    for (let j = 0; j < bars.length; j++) {
      const gain = p.drawbars[bars[j]];
      if (!gain) continue;
      const tone = pickup(key, j), frequency = tone.hz * ratio;
      if (!(frequency > 0 && frequency <= top)) continue;
      const first = Math.round(rate * spread * (1 - j / 8) * (1 + .07 * random()));
      const bounce = Math.max(1, Math.round(rate * (.00036 + .002 * vel) * (1 + .42 * random())));
      // A short percussion envelope fed by the third harmonic contact.
      const accent = j === 4 && !slide ? gain * (1.1 + 1.1 * vel) : 0;
      contact(rank, rate, first, bounce, frequency, tone.phase + (right ? .5 : .12) * random(), gain, accent, slide);
    }
    if (right) {
      const pan = (1 + p.spread * position) * Math.PI / 4;
      const l = Math.cos(pan), r = Math.sin(pan);
      for (let i = 0; i < left.length; i++) {
        left[i] += l * rank[i];
        right[i] += r * rank[i];
      }
    }
  }
  const env = adsr(p.env, dur), scale = .608 * (1 - p.velAmp + p.velAmp * vel) / Math.sqrt(voices);
  // Scan the summed signal through a delay line. The derivative of
  // the delay sets the pitch swing, so the depth stays in cents.
  const motion = random(), depth = p.vibRate > 0 ? rate * (2 ** (p.vib / 1200) - 1) / (tau * p.vibRate) : 0;
  const end = Math.max(1, Math.round(rate * .008));
  for (const out of right ? [left, right] : [left]) {
    const scan = depth > 0 ? delayLine(2 * depth) : null;
    const bright = section(biquad('lowpass', Math.min(5350, rate * .4), rate, .69));
    const air = p.breath ? section(biquad('bandpass', p.breathHz, rate, 1.1)) : null;
    for (let i = 0; i < out.length; i++) {
      const time = i / rate;
      let y = out[i];
      if (scan) {
        scan.write(y);
        y = scan.read(depth * (1 + clamp((time - p.vibDelay) / .35, 0, 1) * sine(time * p.vibRate + motion)));
      }
      const level = env(time) * scale * Math.min(1, (out.length - 1 - i) / end);
      const x = level * (bright.run(y) + (air ? p.breath * air.run(random()) : 0));
      // Only the tallest peaks drive the preamplifier into compression.
      const a = Math.abs(x);
      out[i] = a <= .8 ? x : Math.sign(x) * (1 - .04 / (a - .6));
    }
  }
}
