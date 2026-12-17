// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, biquad, clamp, noiseSource, section, sine} from '../dsp.mjs';

// A key opens the valve before either tongue speaks. A short impact
// excites the button and the case on both the down and return strokes.
function button(left, right, rate, start, frequency, decay, gain) {
  const end = Math.min(left.length, start + Math.ceil(7 * rate * decay));
  const phase = 2 * Math.PI * Math.min(.4, frequency / rate);
  const loss = Math.exp(-1 / (rate * decay)), a = 2 * loss * Math.cos(phase), b = loss * loss;
  let x = 0, y = -gain * Math.sin(phase);
  for (let i = start; i < end; i++) {
    left[i] += x;
    if (right) right[i] += x;
    const next = a * x - b * y;
    y = x;
    x = next;
  }
}

function air(p, note, rate, left, right, gain, slur, block) {
  const harp = p.reed === 'harp';
  const random = noiseSource(note.seed ^ 0x9e3779b9);
  if (!harp && p.chiff) {
    for (let stop = 0; stop < 2; stop++) {
      const start = stop ? Math.round(note.dur * rate) : 0;
      const frequency = p.breathHz * (1 + .16 * random()) * (stop ? .83 : 1);
      const strike = gain * p.chiff * (stop ? .18 : slur ? .04 : .32);
      button(left, right, rate, start, .37 * frequency, .0025, strike);
      button(left, right, rate, start, frequency, .0014, strike * .72);
    }
  }
  if (!p.breath && !(harp && p.chiff)) return;
  const hiss = section(biquad('bandpass', p.breathHz, rate, 1.2));
  const envelope = adsr(p.env, note.dur);
  const length = p.breath ? left.length : Math.min(left.length, Math.ceil(rate * .16));
  const chiff = harp ? p.chiff * (slur ? .12 : 1) : 0;
  let level = 0;
  for (let i = 0; i < length; i += block) {
    const end = Math.min(length, i + block), t = end / rate;
    const onset = chiff * Math.exp(-t / .022 - Math.max(0, t - note.dur) / .01);
    const next = end === length ? 0 : gain * (onset + p.breath * envelope(t));
    const delta = (next - level) / (end - i);
    for (let j = i; j < end; j++) {
      const sample = hiss.run(random()) * level;
      left[j] += sample;
      if (right) right[j] += sample;
      level += delta;
    }
  }
}

export function freeReeds(p, note, rate, left, right, voices, lower, upper, from) {
  const random = noiseSource(note.seed), block = Math.max(1, Math.round(.004 * rate));
  const size = lower[0].length - 1;
  const harp = p.reed === 'harp', paired = p.reed === 'octave';
  const gain = (1 - p.velAmp + note.vel * p.velAmp) * .5;
  const length = note.dur;
  const slide = from ? 1200 * Math.log2(from / note.hz) : 0;
  const pressure = clamp((p.pressure ?? .54) + p.velBright * (note.vel - .65) + .036 * random(), .02, 1);
  const pace = .69 + .18 * random(), start = random(), turn = random();
  const register = Math.log2(note.hz / 261.63);
  // Ramos, Riera, and Calcagno (NIME 2023) use a sine of squared
  // time for the rise and a faster envelope for the octave reed.
  // A heavier tongue needs more time to speak. Finger the short
  // notes against moving bellows and open into the longer strokes.
  const mass = clamp(2 ** (-.53 * register), .54, 2.4);
  const touch = paired ? clamp(.27 + 1.9 * length, .36, 1.3) : clamp(.57 + .96 * length, .61, 1.13);
  const attack = Math.max(.0001, (p.env.a ?? .005) * mass * touch
    * (1.29 - .53 * pressure) * (from ? .35 : 1));
  const high = clamp(register, 0, 1);
  // The high octave reeds need a larger share of bellows pressure.
  const threshold = .085 + .31 * high;
  // Count both ranks when budgeting headroom for a bellows accent.
  const scale = gain / Math.sqrt(voices * (upper ? 2 : 1));
  const arch = Math.min(1, 1.26 * length);
  // In a bend the two harmonica reeds can trade roles (Bahnson
  // et al., 1998). Use one sounding pitch for the pair.
  const scoop = harp ? 36 + 20 * random() : 8;
  for (let voice = 0; voice < voices; voice++) {
    const position = voices === 1 ? 0 : 2 * voice / (voices - 1) - 1;
    const angle = (1 + p.spread * position) * Math.PI / 4;
    const gl = right ? Math.cos(angle) : 1, gr = Math.sin(angle);
    const cents = position * p.detune + (voices > 1 ? random() * .7 : 0);
    const vibrato = p.vibRate * (1 + .08 * random()), onset = p.vibDelay * (1 + .26 * random());
    const initial = random();
    for (let rank = 0; rank <= (upper ? 1 : 0); rank++) {
      const [dark, light] = rank ? upper : lower;
      const hz = note.hz * (1 + rank);
      const tuning = cents + (rank ? 1.8 + 1.4 * random() : 0);
      const pull = harp ? -21 : clamp(7 * Math.log2(hz / 750), -20, 5);
      const rise = attack * (1 + .09 * random()) * (rank ? .73 : 1);
      const release = (p.env.r ?? .2) * (rank ? .61 : .74);
      const envelope = adsr({...p.env, a: rise, r: release}, length);
      const stop = Math.min(left.length, Math.ceil((length + 1.7 * release) * rate));
      let phase = (random() + 1) * size / 2, step = (from ?? note.hz) * (rank + 1) * size / rate;
      let level = 0, colour = 0, wander = 0, opening = 0;
      for (let i = 0; i < stop; i += block) {
        const end = Math.min(stop, i + block), n = end - i, t = end / rate;
        const u = Math.min(1, t / length);
        const v = clamp(Math.min(t, length) / rise, 1e-6, 1);
        const pulse = sine(start + pace * t) + .37 * sine(turn + 1.97 * t);
        const shape = arch * (sine(.5 * u) - .55);
        const vibratoDepth = clamp((t - onset) / .3, 0, 1);
        const vibratoCycle = p.vib || harp ? sine(initial + vibrato * t) : 0;
        const movement = harp ? .29 * shape + .087 * pulse + .114 * vibratoDepth * vibratoCycle
          : (paired ? .265 : .17) * shape + .082 * pulse;
        const accent = (from ? .025 : paired ? .22 : .112) * Math.exp(-t / .076);
        const drive = clamp(pressure + movement + accent + p.swell * (shape + .55), 0, 1);
        const body = end === stop ? 0 : envelope(t) * (v < 1 ? sine(.25 * v * v) / v : 1);
        let strength = 1;
        if (rank) {
          // The upper tongue can remain silent at soft pressure. Once
          // moving it keeps sounding below the starting threshold.
          const gate = clamp((drive * Math.min(1, .25 + 1.35 * body) - threshold * (1 - .32 * opening)) * 3.8, 0, 1);
          opening += .42 * (gate - opening);
          strength = opening * (.65 + .33 * drive + .15 * high);
        }
        const tremolo = p.trem ? 1 - p.trem * (.5 + .5 * sine(p.tremRate * t + turn)) : 1;
        const nextLevel = body * scale * strength * tremolo * (1 + 1.25 * (movement + accent));
        const nextColour = drive * (.22 + .78 * body);
        wander += .08 * (random() - wander);
        const bend = tuning + 2.6 * p.drift * wander + pull * (drive - .57) + p.vib * vibratoDepth * vibratoCycle;
        const rest = from ? Math.max(0, 1 - t / (p.glide ?? .07)) : 0;
        const approach = from ? slide * rest * rest * (3 - 2 * rest) : -scoop * Math.exp(-t / (harp ? .052 : .036));
        const nextStep = hz * 2 ** ((bend + approach) / 1200) * size / rate;
        const ds = (nextStep - step) / n, dl = (nextLevel - level) / n, dc = (nextColour - colour) / n;
        for (let j = i; j < end; j++) {
          const k = phase | 0, f = phase - k;
          const lo = dark[k] + (dark[k + 1] - dark[k]) * f;
          const hi = light[k] + (light[k + 1] - light[k]) * f;
          const sample = (lo + colour * (hi - lo)) * level;
          left[j] += sample * gl;
          if (right) right[j] += sample * gr;
          phase += step;
          if (phase >= size) phase -= size;
          step += ds;
          level += dl;
          colour += dc;
        }
      }
    }
  }
  air(p, note, rate, left, right, gain, from, block);
}
