// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';
import {keyBottom} from './piano-action.mjs';
import {strikePiano} from './piano-hammer.mjs';
import {pianoModes} from './piano-modes.mjs';

export const defaults = Object.freeze({
  body: 'grand', hammer: 1, felt: 0, sustain: 1, thump: .5, detune: 2.8, velAmp: .905, damp: .09
});

// The same case responds to every key. Below the ribs' transition the
// modes lie closer together. Mean loss is about 2% (Ege et al., ICA 2010).
function soundboard(upright, mix) {
  const noise = noiseSource(upright ? 8831 : 5599), modes = [];
  for (let f = upright ? 91 : 78; f < 4220; f += (f < 1090 ? 28 : f < 2450 ? 71 : 129) * (1 + .47 * noise())) {
    // Half the loss factor gives the relative half-width. Keep the
    // lowest resonances broad enough to avoid pulling pitches nearby.
    const loss = .011 + .003 * noise();
    const width = f * (loss + (.015 - loss) / (1 + (f / 340) ** 6));
    const level = mix * (.96 + .67 * noise()) * (f > 2450 ? .73 : f > 580 ? .92 : 1) * (f < 137 ? .55 : 1);
    modes.push({f, width, level, pan: .36 * noise(), offset: 1.56 * noise(), x: 0, y: 0});
  }
  return modes;
}

// In the short treble strings a point strike can nearly miss the
// fundamental. Approximate the spread of contact times across the felt
// with two Gaussian pulses. Their centre and width come from the force
// moments. A short pulse contributes more under a harder blow.
function spreadTreble(strike, p) {
  const blend = clamp((p.pitch - 75) / 10, 0, 1);
  const {force, rate, partials, position, impulse} = strike;
  let total = 0, first = 0, second = 0;
  for (let i = 0; i < force.length; i++) {
    total += force[i];
    first += force[i] * i;
    second += force[i] * i * i;
  }
  const center = first / total;
  const width = Math.sqrt(Math.max(0, second / total - center * center)) / rate;
  const edge = .017 + .076 * p.vel ** 1.6;
  for (const m of partials) {
    const t = (tau * m.f * width) ** 2;
    const gain = impulse * Math.sin(Math.PI * position * m.k) * p.hz * m.k / m.f
      * ((1 - edge) * Math.exp(-.46 * t) + edge * Math.exp(-.083 * t));
    const phase = Math.PI * (m.k % 2) - tau * m.f * (center + .5) / rate;
    const x = (1 - blend) * m.gain * Math.cos(m.phase) + blend * gain * Math.cos(phase);
    const y = (1 - blend) * m.gain * Math.sin(m.phase) + blend * gain * Math.sin(phase);
    m.gain = Math.hypot(x, y);
    m.phase = Math.atan2(y, x);
  }
}

// Radiation falls off in the bass. On the long wound strings the
// overtones carry much more of the sound than the fundamental does.
function radiation(f) {
  const peak = center => 1 / (1 + ((f / center - 1) * 5) ** 2);
  const tilt = (f / 330) ** .052 / Math.sqrt(1 + (91 / f) ** 7);
  return tilt * (.81 + 1.34 * peak(113) + .84 * peak(155) + .13 * peak(225)
    + .16 * peak(365) + .18 * peak(918) + .35 * peak(1610) + .84 * peak(3200));
}

// A sinusoid switched on at the bridge drives each nearby mode. Split
// the response into a forced component at the string frequency and a
// cancelling transient at the board frequency. This makes the board
// ring up and decay without convolving a long impulse for every note.
function bridge(partials, poles, p, noise) {
  const {pitch, vel, hz} = p;
  const treble = clamp((pitch - 53) / 24, 0, 1);
  const corner = (1260 + 1040 * treble + 960 * vel ** 1.16) * (1 - .22 * p.felt)
    * (1 - (.34 - .11 * vel) * clamp((58 - pitch) / 12, 0, 1)) * (.72 + .28 * p.hammer);
  const root = 1 + .30 * treble + 2.46 * clamp((pitch - 84) / 8, 0, 1);
  let power = 0;
  for (const m of partials) {
    const f = m.f;
    // The longitudinal drive needs the motion before board radiation.
    m.stringGain = m.gain;
    m.stringPhase = m.phase;
    const body = m.k === 1 ? root : 1;
    const gain = body * m.gain * radiation(f) * (1 + .12 * noise()) / Math.sqrt(1 + ((f - hz) / corner) ** 4);
    const phase = m.phase + .36 * noise();
    const x = gain * Math.cos(phase), y = gain * Math.sin(phase);
    let real = x, imag = y, pan = 0, offset = 0, coupling = 1, quadrature = 0;
    for (const pole of poles) {
      const z = (f - pole.f) / pole.width;
      if (Math.abs(z) > 13) continue;
      const w = pole.level / (1 + z * z);
      const u = w * (x + z * y), v = w * (y - z * x);
      real += u;
      imag += v;
      pole.x -= u;
      pole.y -= v;
      pan += w * pole.pan;
      offset += w * pole.offset;
      coupling += w;
      quadrature -= z * w;
    }
    m.gain = Math.hypot(real, imag);
    m.phase = Math.atan2(imag, real);
    m.pan = pan / coupling;
    m.offset = clamp(offset / coupling + 1.28 * noise(), -1.32, 1.32);
    m.coupling = coupling;
    m.quadrature = quadrature / coupling;
    power += m.gain * m.gain;
  }
  return p.level / Math.max(Math.sqrt(power), .0003);
}

// Reduce a unison to a coupled pair. In mean and difference coordinates
// the bridge damps the mean at 2a and shifts it by 2b radians/second.
// Mistuning couples the two coordinates by i*delta. The two poles split
// by twice sqrt((a + ib)^2 - delta^2), written here as 2(x + iy).
// See Weinreich, The coupled motion of piano strings.
function coupledPair(add, m, gain, fast, slow, cents, pan, unequal) {
  const {f, phase, offset, quadrature} = m;
  const sign = quadrature < 0 ? -1 : 1;
  const a = .5 / fast - .5 / slow;
  const b = a * sign * (.71 + Math.min(1.8, Math.abs(quadrature) * 1.81));
  const delta = Math.PI * f * (2 ** (sign * cents / 1200) - 1);
  const u = a * a - b * b - delta * delta;
  const length = Math.hypot(u, 2 * a * b);
  const y = sign * Math.sqrt((length - u) / 2);
  const x = a * b / y;

  // A unit strike excites the mean and an unequal strike also drives
  // the difference. The complex weights sum to one at contact. Tune
  // the faster pole to f and leave the slower pole free to beat.
  const h = b - delta * unequal;
  const c = .5 + (a * x + h * y) / (2 * length);
  const s = (h * x - a * y) / (2 * length);
  const main = gain * Math.hypot(c, s);
  const secondary = gain * Math.hypot(1 - c, s);
  add(f, main, phase + Math.atan2(s, c), 1 / (1 / slow + a + x), pan, offset);
  if (secondary > .00022) {
    add(f + y / Math.PI, secondary, phase + Math.atan2(-s, 1 - c),
      1 / (1 / slow + a - x), pan * .63 + .10, offset * .66);
  }
}

function strings(add, partials, scale, p, noise, hand) {
  const {pitch, early, late, singing} = p;
  const wound = clamp((52 - pitch) / 15, 0, 1);
  const unequal = .075 + .055 * hand();
  for (const m of partials) {
    const {k, f, phase, offset} = m;
    const gain = m.gain * scale;
    if (gain < .000022) continue;

    // Give each partial a stable bridge response on repeated strikes.
    // Stronger coupling to the board shortens the initial decay.
    const n = noiseSource((pitch * 77767 + k * 17777 + 99111) ^ 687878);
    const q = (1.27 + .30 * n()) / (.59 + .37 * m.coupling + .031 * (k - 1) ** 1.09 + .078 * (f / 2000) ** 1.5);
    const pan = m.pan + .17 * n();
    const horizontal = .103 + .036 * n() - .006 * singing;
    const cents = p.detune * (.76 + .30 * n()) * (1 - .27 * singing / k);
    const slow = late * Math.min(1.18, Math.sqrt(q)) / (1 + (f / 4200) ** 1.35 + .15 * singing);
    const bloom = (k === 1 ? .66 : .04) * singing;
    const fast = Math.min(.82 * slow, early * q * (1 + bloom - .1 * wound));
    m.fast = fast;
    const vertical = gain * (1 - horizontal);
    if (pitch >= 32 && cents && gain > .0011 && k <= 16) {
      coupledPair(add, m, vertical, fast, slow, cents, pan, unequal);
    } else {
      add(f, vertical, phase, fast, pan, offset);
    }
    if (k === 1) {
      // A short opposing transient lets the fundamental build up.
      const close = .51 * singing + (.69 - .48 * p.topOctave) * clamp((pitch - 89) / 8, 0, 1);
      if (close > .015) add(f, gain * close, phase + Math.PI, .018, pan, offset);
    }
    // The horizontal polarization loses energy more slowly. With
    // detuning off, its phase follows the main partial through decay.
    if (horizontal * gain > .00027) {
      if (!cents) {
        add(f, gain * horizontal, phase, slow, pan, offset);
        continue;
      }
      const direction = m.quadrature < 0 ? 1 : -1;
      const drift = cents * (.44 + .22 * n()) * (pitch < 32 ? .33 : 1);
      add(f * 2 ** (direction * drift / 1200), gain * horizontal,
        phase + 1.35 * n(), slow, .15 * n() - .62 * pan, -offset + .72 * n());
    }
  }
  if (pitch < 67) axial(add, partials, p);
  if (pitch > 59 && p.body !== 'upright') duplex(add, partials, p, noise);
}

// Short string segments on either side of the speaking length add
// brilliance. The two frequency bands are voicing choices. The tuning
// scatter follows Öberg and Askenfelt, JASA 2012, doi 10.1121/1.3664049.
function duplex(add, modes, p, noise) {
  const mix = p.mix * clamp((p.pitch - 59) / 7, 0, 1) * clamp((89 - p.pitch) / 13, 0, 1);
  const drive = p.level * mix * (.0095 + .066 * p.vel ** 1.76) * (.71 + .29 * p.hammer);
  for (const center of [2700, 3630]) {
    const k = Math.max(2, Math.round(center / p.hz));
    const m = modes[k - 1];
    if (!m) continue;
    const cents = 48 + 65 * noise();
    const v = drive * (center > 3000 ? .82 : 1);
    const f = m.f * 2 ** (cents / 1200);
    const decay = .155 + .039 * noise();
    add(f, v, m.phase + 1.45 * noise(), decay, m.pan + .12, m.offset);
    add(f * 2 ** ((26 + 15 * noise()) / 1200), v * .77, m.phase + 1.25 * noise(), decay * 1.28, m.pan - .12, -m.offset);
  }
}

// Varying tension drives the lowest two longitudinal modes, following
// Bank, Zambon, and Fontana, IEEE TASLP 2010. Keep the spatially uniform
// term at twice each partial frequency and the strongest sum frequencies.
function axial(add, modes, p) {
  const low = clamp((67 - p.pitch) / 21, 0, 1);
  const loud = p.level * low * (.035 + .32 * p.vel ** 1.44);
  let energy = 0;
  for (const m of modes) energy += m.stringGain ** 2;
  const scale = loud / Math.max(energy, 1e-12);
  for (const m of modes) {
    const level = m.stringGain * m.stringGain * scale * .71;
    if (level > .00055 && m.fast) add(2 * m.f, level, m.stringPhase * 2 - Math.PI / 2, m.fast * .5, m.pan, .7 * m.offset);
  }

  // Transverse modes j and j+k drive longitudinal mode k. Evaluate
  // its forced response at the sum frequency and start its free ring
  // with the opposite displacement and velocity. Limit the gain near
  // coincidence because this one-way model omits feedback to the string.
  const line = 1 / (.081 * p.sustain) / tau;
  const ratio = 14.1 + 2.8 * clamp((p.pitch - 31) / 28, 0, 1);
  for (let k = 1; k <= 2; k++) {
    const natural = p.hz * k * ratio;
    if (natural > 5700) break;
    let u = 0, v = 0;
    for (let j = 0; j < 21 && j + k < modes.length; j++) {
      const a = modes[j], b = modes[j + k];
      const f = a.f + b.f;
      if (f < .54 * natural || !a.fast || !b.fast) continue;
      const decay = 1 / a.fast + 1 / b.fast;
      const damping = line - decay / tau;
      const x = natural * natural - f * f + damping * damping;
      const y = 2 * damping * f;
      const gain = scale * a.stringGain * b.stringGain / (1 + (natural / 1300) ** 2);
      const t = gain / Math.max(.022 * natural * natural, Math.hypot(x, y));
      const phase = a.stringPhase + b.stringPhase - Math.PI / 2 - Math.atan2(y, x);
      const forced = t * natural * natural;
      const real = forced * Math.cos(phase), imag = forced * Math.sin(phase);
      u -= (real * f + damping * imag) / natural;
      v -= imag;
      const sum = t * f * f;
      if (sum > .00030) add(f, sum, phase, 1 / decay, a.pan, a.offset + .22);
    }
    const free = Math.hypot(u, v);
    if (free > .00030) add(natural, free, Math.atan2(v, u), 1 / (line * tau), k * .13 - .2, .44);
  }
}

function cabinet(add, poles, scale, p, noise) {
  const {vel, mix, level} = p;
  const tap = level * .113 * p.thump * mix * (1 - .58 * clamp((p.pitch - 56) / 14, 0, 1));
  // At the short treble end, the low case knock is conspicuous
  // under the much higher string tone.
  const top = clamp((p.pitch - 75) / 9, 0, 1);
  const knockHz = clamp(.56 * p.hz, 440, 1240);
  const high = clamp((p.pitch - 84) / 10, 0, 1);
  const lowGain = 1 - .5 * high + 2.47 * p.topOctave;
  const bodyGain = (4.3 - 2 * high + 1.6 * p.topOctave) * top;
  for (const pole of poles) {
    const body = bodyGain / (1 + ((pole.f / knockHz - 1) * (1.74 + .6 * high)) ** 4);
    const low = lowGain / (1 + (pole.f / 720) ** 2);
    const bright = 2.4 * p.topOctave / (1 + ((pole.f - 2180) / 1070) ** 2);
    const knock = tap * (low + body + bright);
    const x = pole.x * scale + knock * noise(), y = pole.y * scale + knock * noise();
    const gain = Math.hypot(x, y);
    if (gain > .0005) add(pole.f, gain, Math.atan2(y, x), 1 / (tau * pole.width), pole.pan, pole.offset);
  }
  // Short resonances from the undamped treble strings.
  const gain = level * .01 * (.19 + vel ** 1.66 + .23 * top + .5 * p.topOctave) * (.7 + .3 * p.hammer) * mix;
  if (gain > .00023) for (let i = 0; i < 12; i++) {
    add(1500 * 2 ** (i / 9) * (1 + .02 * noise()), gain, Math.PI * noise(),
      .084 + .04 * noise(), .38 * noise(), 1.26 * noise());
  }
}

function action(left, right, p, strike, rate, hand) {
  const {level, vel, pitch} = p, {force, peak} = strike;
  const noise = noiseSource(p.seed), ratio = strike.rate / rate;
  const key = section(biquad('bandpass', 125 + 170 * vel, rate, 1.1));
  const click = section(biquad('bandpass', 1240 + 1010 * vel, rate, .72));
  const felt = section(biquad('highpass', 185 + 65 * hand(), rate, .68));
  const wood = section(biquad('bandpass', 700 + 175 * hand() + 320 * vel, rate, 2.75));
  const volume = level * (.20 + .088 * vel) * Math.sqrt(p.thump / .5) * clamp((110 - pitch) / 50, .55, 1.04);
  const friction = .117 * level * p.thump * Math.sqrt(rate / 44100);
  const span = Math.min(left.length, Math.round(rate * .045));
  for (let i = 0; i < span; i++) {
    // The case hears the pressure pulse even before the strings ring up.
    let impact = 0;
    if (i * ratio < force.length) {
      const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
      for (let j = a; j < b && j < force.length; j++) impact += force[j];
      impact /= peak * (b - a);
    }
    const knock = volume * (.88 * felt.run(impact) + 1.34 * wood.run(impact));
    const sample = noise();
    const scrape = key.run(sample) * 1.27 + click.run(sample) * .64 * vel;
    const x = scrape * Math.min(1, i * 1440 / rate) * (1 - i / span) ** 2 * friction;
    left[i] += x + knock;
    right[i] += x + .95 * knock;
  }
}

const sustainTime = (sustain, hz) => sustain * (.83 + 2.21 / (1 + (hz / 315) ** 1.29));
const frames = (late, rate, stop = Infinity) => Math.max(32, Math.ceil(Math.min(late * 6.6, stop) * rate));

export function maxFrames(patch, note, rate) {
  // The longest free decay is at the low end, including alternate tunings.
  return frames(sustainTime(patch.sustain ?? defaults.sustain, 0), rate);
}

export function render(patch, note, rate) {
  const {hz, pitch, seed} = note;
  const p = {...defaults, ...patch, hz, pitch, seed, vel: clamp(note.vel, 0, 1)};
  p.level = .304 * (1 - p.velAmp + p.velAmp * clamp(note.vel, 0, 1.25) ** 1.11);
  p.mix = 2 * (p.resonance ?? .5);
  // Above C7 the short strings lose energy quickly and more of the
  // attack comes from the case. The upright already has a stronger
  // knock and a shorter sustain, so it needs less compensation.
  p.topOctave = clamp((pitch - 96) / 12, 0, 1) ** .8 * (p.body === 'upright' ? .61 : 1);
  p.early = p.sustain * (1 - .48 * p.topOctave) * (.093 + 1.77 / (1 + (hz / 121) ** 2.12));
  p.late = sustainTime(p.sustain, hz);
  // Ease the attack and let the upper midrange sing through the
  // transition from the wound strings to the undamped treble.
  p.singing = 1 / (1 + ((pitch - 71) / 9.5) ** 4);
  // A shared ringing buffer ends at its cache boundary. The mixer
  // handles individual key and pedal releases on the source clock.
  const damped = !note.free && !note.ring && pitch < 90;
  const count = frames(p.late, rate, note.free ? note.dur : damped ? note.dur + p.damp * 7 + .02 : Infinity);

  const noise = noiseSource(8309 + pitch * 601), hand = noiseSource(note.seed + 839);
  const strike = strikePiano(p, hand);
  if (pitch > 75) spreadTreble(strike, p);
  const poles = soundboard(p.body === 'upright', p.mix);
  const scale = bridge(strike.partials, poles, p, noise)
    * (1 - .23 * clamp((pitch - 76) / 12, 0, 1)) * 2 ** (-1.49 * p.topOctave);
  const {add, finish} = pianoModes(count, rate);
  strings(add, strike.partials, scale, p, noise, hand);
  cabinet(add, poles, scale, p, noise);

  const [left, right] = finish();
  const rise = .003 + .9 * strike.force.length / strike.rate + .0016 * (1 - p.vel) + .0008 * hand()
    + .0043 * p.singing + .0036 * p.topOctave;
  const attack = Math.max(1, Math.round(rise * rate));
  for (let i = 0; i < Math.min(count, attack); i++) {
    left[i] *= i / attack;
    right[i] *= i / attack;
  }
  if (p.thump) action(left, right, p, strike, rate, hand);
  if (p.action) keyBottom(left, right, p, rate);
  const span = .184 * rate;
  for (let i = 0; i < Math.min(count, span); i++) {
    const gain = 1 + (1 - i / span) ** 3 * (.054 + p.vel * .048 - .19 * p.singing);
    left[i] *= gain;
    right[i] *= gain;
  }
  if (damped) {
    const damp = Math.exp(-1 / (rate * p.damp));
    let gain = 1;
    for (let i = Math.max(0, Math.round(note.dur * rate)); i < count; i++) {
      gain *= damp;
      left[i] *= gain;
      right[i] *= gain;
    }
  }
  const fade = Math.min(count, Math.ceil(rate * .014));
  for (let i = 0; i < fade; i++) {
    left[count - i - 1] *= i / fade;
    right[count - i - 1] *= i / fade;
  }
  return [left, right];
}
