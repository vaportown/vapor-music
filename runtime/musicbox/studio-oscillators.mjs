// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {rate} from './modal.mjs';
import {ribbonLoopFrames} from './studio-patches.mjs';

const tau = Math.PI * 2;
const size = 4096;
const wave = Float32Array.from({length: size + 1}, (_, i) => Math.sin(tau * i / size));
function sine(phase) {
  const position = (phase - Math.floor(phase)) * size;
  const i = position | 0;
  return wave[i] + (wave[i + 1] - wave[i]) * (position - i);
}
function blep(phase, step) {
  if (phase < step) return -((1 - phase / step) ** 2);
  if (phase > 1 - step) return ((phase - 1) / step + 1) ** 2;
  return 0;
}
function saw(phase, step) {
  return 2 * phase - 1 - blep(phase, step);
}
function pulse(phase, step, width) {
  const second = phase - width + (phase < width ? 1 : 0);
  return (phase < width ? 1 : -1) + blep(phase, step) - blep(second, step) + 1 - 2 * width;
}
function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Three or four overlapping Hann-windowed, individually detuned grains.
// Each grain has a voiced fundamental and a quiet FM sideband. Their lengths
// and onsets stay independent of pitch so even a held chord keeps changing.
function cloud(f, firm) {
  const random = randomGenerator(87231 + Math.round(f * 17));
  const grains = [];
  let countdown = 0;
  return () => {
    if (--countdown <= 0) {
      const draw = random(), ratio = draw < 0.65 ? 1 : draw < 0.87 ? 2 : 1.5;
      const length = rate * (0.071 + random() * 0.078);
      grains.push({
        phase: random(), step: f / rate * ratio * (0.993 + random() * 0.014),
        time: 0, length, level: (ratio === 1 ? 0.9 : 0.46) * (0.68 + 0.32 * random()),
        index: (firm ? 0.21 : 0.13) * random()
      });
      countdown = Math.round(rate * (0.021 + random() * 0.019));
    }
    let sample = 0;
    for (let i = grains.length - 1; i >= 0; i--) {
      const g = grains[i], envelope = 0.5 - 0.5 * sine(0.25 + g.time / g.length);
      sample += g.level * envelope * sine(g.phase + g.index * sine(g.phase * 2));
      g.phase += g.step;
      if (++g.time >= g.length) grains.splice(i, 1);
    }
    return sample;
  };
}

// A pluck displaces a string at one point. Its harmonic amplitudes depend on
// that position and its two beating polarizations shed high partials first.
// A neighbouring course and the board bloom a little after the finger leaves.
function celestialHarp(f, count, firm) {
  const out = new Float32Array(count), position = firm ? .18 : .235;
  function partial(hz, gain, decay, delay = 0, bloom = 0) {
    if (hz > rate * .42) return;
    const w = tau * hz / rate, r = Math.exp(-1 / (decay * rate));
    const a = 2 * r * Math.cos(w), b = r * r, start = Math.round(delay * rate);
    const end = Math.min(count, start + Math.ceil(6.2 * decay * rate));
    let now = gain * Math.sin(w), last = 0;
    const rise = Math.max(1, Math.round(bloom * rate));
    for (let i = start; i < end; i++) {
      out[i] += now * Math.min(1, (i - start) / rise);
      const next = a * now - b * last;
      last = now; now = next;
    }
  }
  for (let k = 1; k <= 12; k++) {
    const hz = k * f * Math.sqrt(1 + .000027 * (k * k - 1));
    const touch = Math.sin(Math.PI * position * k) / (Math.sin(Math.PI * position) * k ** 1.75);
    const warm = 1 / (1 + (hz / (firm ? 5100 : 3900)) ** 2);
    const decay = 1.21 / (1 + .16 * (k - 1) ** 1.27 + .23 * f / 800);
    partial(hz, .83 * touch * warm, decay);
    if (k <= 5) partial(hz * 1.00105, .20 * touch * warm, decay * 1.26, .004);
  }
  partial(2 * f, .104, 1.03, .021, .065);
  partial(3 * f * .9991, .053, .83, .029, .093);
  const attack = Math.round((firm ? .006 : .011) * rate);
  for (let i = 0; i < Math.min(count, attack); i++) out[i] *= .5 - .5 * Math.cos(Math.PI * i / attack);
  return out;
}

// Control-rate spectral and amplitude envelopes, followed by audio-rate
// oscillators. The same sampled attack and sustained waveform can be keyed
// off at different exact times by the transport.
export function studioOscillator(f, id, seconds, firm) {
  const count = Math.max(1, Math.ceil(seconds * rate));
  if (id === 'celestial-harp') return celestialHarp(f, count, firm);
  const output = new Float32Array(count);
  const step = f / rate, random = randomGenerator(81291 + Math.round(f * 139));
  let phase = 0, second = 0.27, octave = 0.09, air = 0;
  let amp = 0, color = 0, width = 0.47, cutoff = 0.1, band = 0, low = 0;
  let secondaryStep = step, highStep = step * 2, damping = 1.35;
  const detune = (cents) => step * 2 ** (cents / 1200);
  const lowpass = (input) => {
    // Trapezoidal state-variable lowpass, stable under cutoff sweeps.
    const a = 1 / (1 + cutoff * (cutoff + damping));
    const v1 = a * (band + cutoff * (input - low)), v2 = low + cutoff * v1;
    band = 2 * v1 - band;
    low = 2 * v2 - low;
    return v2;
  };
  const grain = id === 'grain-cloud' ? cloud(f, firm) : null;
  let controls, oscillator;
  switch (id) {
    case 'contour-bass-loop':
    case 'contour-bass':
      // The unmodulated fundamental shares the filter's key tracking but
      // remains outside its resonant sweep. No detuning in the bass octave.
      damping = 1.22;
      controls = t => [(1 - Math.exp(-t / .008)) * (.72 + .28 * Math.exp(-t / .19)), 0, .36,
        Math.min(2800, 130 + 1.58 * f + (firm ? 1230 : 685) * (1 - Math.exp(-t / .008)) * Math.exp(-t / .117))];
      oscillator = () => .66 * sine(phase) + lowpass(-.43 * saw(phase, step) + .21 * pulse(phase, step, width));
      break;
    case 'chorus-poly-loop':
    case 'chorus-poly':
      secondaryStep = detune(3.4);
      damping = 1.47;
      controls = t => [(1 - Math.exp(-t / .027)) * (.65 + .35 * Math.exp(-t / .25)), 0,
        .417 + .050 * sine(t * .23), Math.min(3500, 660 + 1.65 * f +
          (firm ? 1170 : 720) * (1 - Math.exp(-t / .034)) * Math.exp(-t / .25))];
      oscillator = () => .22 * sine(phase) + lowpass(-.43 * saw(phase, step) + .37 * pulse(second, secondaryStep, width));
      break;
    case 'fm-bell-keys': {
      // Coupled carriers give a tine and a fork with separate attacks. The
      // bell's inharmonic sideband disappears quickly and tracks Nyquist.
      secondaryStep = step * 2.006;
      highStep = step * 3.515;
      const fork = secondaryStep < .44 ? .21 : 0, bell = highStep < .43 ? .57 : 0;
      controls = t => [(1 - Math.exp(-t / .0048)) * (.83 * Math.exp(-t / .77) + .17 * Math.exp(-t / 1.61)),
        Math.min(1, .052 / step) * (.037 + (firm ? .44 : .22) * Math.exp(-t / .185))];
      oscillator = () => .78 * sine(phase + color * sine(2 * phase + .088 * sine(3 * phase))) +
        fork * sine(second + .41 * color * sine(octave)) + bell * color * sine(octave);
      break;
    }
    case 'sine-sub':
      controls = (t) => [1 - Math.exp(-t / 0.009), 0.017 + (firm ? 0.13 : 0.066) * Math.exp(-t / 0.058)];
      oscillator = () => sine(phase) + color * sine(2 * phase);
      break;
    case 'muted-synth-bass':
      // The finger's upper harmonics damp rapidly, while the low string
      // remains supported until the actual written key-off.
      controls = t => [(1 - Math.exp(-t / .019)) * (.77 + .23 * Math.exp(-t / .19)),
        .10 + (firm ? .46 : .31) * Math.exp(-t / .085)];
      oscillator = () => sine(phase) + (2 * step < .45 ? (.17 + .54 * color) * sine(2 * phase) : 0)
        + (3 * step < .45 ? (.078 + .38 * color) * sine(3 * phase) : 0)
        + (5 * step < .45 ? color * .29 * sine(5 * phase) : 0);
      break;
    case 'rubber-bass':
      damping = 0.72;
      controls = (t) => [
        (1 - Math.exp(-t / 0.003)) * (0.78 + 0.22 * Math.exp(-t / 0.12)),
        0, 0.37, 240 + Math.min(f * 2, 350) + (firm ? 1950 : 1150) * Math.exp(-t / 0.095)
      ];
      oscillator = () => 0.28 * sine(phase) + 0.72 * lowpass(0.7 * saw(phase, step) + 0.3 * pulse(phase, step, width));
      break;
    case 'pulse-lead':
      controls = (t) => [1 - Math.exp(-t / 0.008), 0, 0.32 + 0.055 * sine(t * 1.8), firm ? 4100 : 3000];
      oscillator = () => lowpass(pulse(phase, step, width)) * 0.8 + sine(phase) * 0.28;
      break;
    case 'sync-lead':
      controls = (t) => [
        1 - Math.exp(-t / 0.008),
        Math.min(0.38 / step, 1.36 + (firm ? 3.0 : 2.25) * Math.exp(-t / 0.16) + 0.085 * sine(t * 1.9))
      ];
      oscillator = () => 0.37 * sine(phase) + 0.74 * (sine(phase * color) - 0.5 * sine(color) * blep(phase, step));
      break;
    case 'fm-keys':
      secondaryStep = detune(2.2);
      controls = (t) => [
        (1 - Math.exp(-t / 0.0035)) * (0.24 + 0.76 * Math.exp(-t / 1.12)),
        Math.min(0.033 / step, 0.07 + (firm ? 0.52 : 0.27) * Math.exp(-t / 0.23))
      ];
      oscillator = () => 0.78 * sine(phase + color * sine(phase * 2)) + 0.22 * sine(second);
      break;
    case 'drawbar-keys':
      controls = (t) => [1 - Math.exp(-t / 0.004), (firm ? 0.27 : 0.16) * Math.exp(-t / 0.072)];
      oscillator = () => sine(phase) + 0.63 * sine(phase * 2) + (0.32 + color) * sine(phase * 3)
        + (step * 4 < 0.45 ? 0.17 * sine(phase * 4) : 0);
      break;
    case 'glass-pluck':
      secondaryStep = step * 2.704;
      highStep = step * 4.027;
      controls = (t) => [
        (1 - Math.exp(-t / 0.002)) * Math.exp(-t / 0.27),
        Math.min(0.03 / step, (firm ? 0.36 : 0.23) * Math.exp(-t / 0.12))
      ];
      oscillator = () => sine(phase + color * sine(second)) + color * 0.65 * sine(octave);
      break;
    case 'pulse-pluck': {
      // Fourier series of a narrow pulse. Taper its top partials before
      // filtering so the keyboard's last octave keeps a warm pitched body.
      const duty = firm ? .29 : .32, harmonics = [1];
      for (let k = 2; k <= 8 && k * f < 7900; k++) {
        const taper = Math.min(1, (7900 - k * f) / 2300);
        harmonics.push(taper * sine(k * duty / 2) / (k * sine(duty / 2)));
      }
      damping = 1.42;
      controls = (t) => {
        const open = (1 - Math.exp(-t / .017)) * Math.exp(-t / .076);
        return [(1 - Math.exp(-t / .012)) * (.77 * Math.exp(-t / .105) + .23 * Math.exp(-t / .30)),
          0, .5, Math.min(7300, f * (1.16 + (firm ? 5.4 : 4.4) * open))];
      };
      oscillator = () => {
        let pulseWave = 0;
        for (let k = 1; k <= harmonics.length; k++) pulseWave += harmonics[k - 1] * sine(k * phase + .25);
        return lowpass(pulseWave);
      };
      break;
    }
    case 'sine-pluck': {
      // A rounded sine opens briefly into a quiet octave, then falls back to
      // a single pitch. The smoothly keyed envelope carries the articulation.
      const octaveLevel = Math.max(0, Math.min(1, (7600 - 2 * f) / 2100)) * (firm ? .25 : .18);
      const thirdLevel = Math.max(0, Math.min(1, (7100 - 3 * f) / 2000)) * (firm ? .073 : .055);
      controls = (t) => [(1 - Math.exp(-t / .017)) * Math.exp(-t / .20),
        (1 - Math.exp(-t / .014)) * Math.exp(-t / .071)];
      oscillator = () => sine(phase) + color * (octaveLevel * sine(2 * phase) + thirdLevel * sine(3 * phase));
      break;
    }
    case 'pwm-strings':
      secondaryStep = detune(-5.5);
      highStep = detune(4.3);
      controls = (t) => [
        1 - Math.exp(-t / 0.071), 0.48 + 0.13 * sine(t * 0.61 + 0.36),
        0.39 + 0.13 * sine(t * 0.73), (firm ? 3450 : 2600) + 260 * sine(t * 0.34)
      ];
      oscillator = () => lowpass(0.47 * pulse(phase, step, width) + 0.32 * pulse(second, secondaryStep, color)
        + 0.21 * saw(octave, highStep));
      break;
    case 'air-pad':
      secondaryStep = detune(3);
      highStep = detune(-3.2) * 2;
      controls = (t) => [1 - Math.exp(-t / 0.12), 0.15 + 0.072 * sine(t * 0.42), 0.5, 2110 + 510 * sine(t * 0.27)];
      oscillator = () => {
        const noise = random() * 2 - 1;
        air += 0.07 * (noise - air);
        return 0.76 * sine(phase) + (0.13 + color * 0.5) * sine(second) + color * sine(octave)
          + (firm ? 0.10 : 0.074) * (lowpass(noise) - air);
      };
      break;
    case 'grain-cloud':
      controls = (t) => [1 - Math.exp(-t / 0.046), 0];
      oscillator = grain;
      break;
    case 'glide-synth-loop':
    case 'glide-synth':
      // A round ribbon-controller voice. The close pulse and low triangle
      // keep the moving pitch legible without the edge of a hard-sync lead.
      secondaryStep = detune(-2.3);
      damping = 1.48;
      controls = t => [(1 - Math.exp(-t / .019)) * (.76 + .24 * Math.exp(-t / .21)),
        .22 + .035 * sine(t * .43), .50, Math.min(2850, 620 + 1.95 * f + 560 * Math.exp(-t / .16))];
      oscillator = () => .51 * sine(phase) + lowpass(.23 * pulse(second, secondaryStep, color)
        + .24 * (1 - 4 * Math.abs(phase - .5)) + .035 * sine(2 * phase));
      break;
    case 'poly-brass':
      secondaryStep = detune(3.6);
      damping = 0.93;
      controls = (t) => [
        (1 - Math.exp(-t / 0.016)) * (0.58 + 0.42 * Math.exp(-t / 0.18)), 0, 0.47,
        530 + (1 - Math.exp(-t / 0.022)) * ((firm ? 2700 : 1850) * Math.exp(-t / 0.15) + 520)
      ];
      oscillator = () => lowpass(0.39 * saw(phase, step) + 0.44 * saw(second, secondaryStep)
        + 0.17 * pulse(phase, step, width));
      break;
    default:
      throw new RangeError('Unknown studio oscillator ' + id);
  }
  for (let start = 0; start < count; start += 32) {
    const block = Math.min(32, count - start);
    const [nextAmp, nextColor, nextWidth = width, hz] = controls((start + block) / rate);
    const ampStep = (nextAmp - amp) / block, colorStep = (nextColor - color) / block;
    const widthStep = (nextWidth - width) / block;
    const cutoffStep = hz === undefined ? 0 : (Math.tan(Math.PI * hz / rate) - cutoff) / block;
    for (let i = start; i < start + block; i++) {
      amp += ampStep;
      color += colorStep;
      width += widthStep;
      cutoff += cutoffStep;
      output[i] = oscillator() * amp;
      phase += step;
      second += secondaryStep;
      octave += highStep;
      if (phase >= 1) phase -= 1;
      if (second >= 1) second -= 1;
      if (octave >= 1) octave -= 1;
    }
  }
  if (id === 'glide-synth-loop' || id === 'contour-bass-loop' || id === 'chorus-poly-loop') {
    const [start, end] = ribbonLoopFrames(f);
    const cross = Math.round(.12 * rate);
    for (let i = 0; i < cross; i++) {
      const blend = .5 - .5 * Math.cos(Math.PI * (i + 1) / cross);
      const before = end - cross + i, after = start - cross + i;
      output[before] += blend * (output[after] - output[before]);
    }
  }
  return output;
}
