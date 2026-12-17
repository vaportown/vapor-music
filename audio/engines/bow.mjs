// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, biquad, clamp, midiHz, noiseSource, section, sine} from '../dsp.mjs';
import {tunedPitch} from '../acoustic-tuning.mjs';
import {resonate} from './radiation.mjs';

const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

const openKeys = {
  violin: [55, 62, 69, 76], viola: [48, 55, 62, 69], cello: [36, 43, 50, 57],
  bass: [28, 33, 38, 43], erhu: [62, 69],
};

// Assume the player uses the highest available string below the note.
// Among the free strings, let the best match to a low partial ring on
// through the release. A part's tuning also moves its open strings.
function sympatheticMode(p, root, rate) {
  const keys = openKeys[p.radiator];
  if (!keys || p.resonance === 0) return;
  const open = keys.map(key => midiHz(tunedPitch(p, key)));
  let played = open[0], best = 0, mode = 0;
  for (const f of open) if (f <= root * 1.001) played = f;
  for (const f of open) {
    if (f === played) continue;
    for (let k = 1; k <= 4; k++) {
      const hz = k * f, h = Math.round(hz / root);
      if (h < 1 || h > 5 || hz >= rate * .44) continue;
      const score = 1 - .04 * k - .06 * h - ((hz / (h * root) - 1) / .017) ** 2;
      if (score > best) { best = score; mode = hz; }
    }
  }
  if (mode) return biquad('peak', mode, rate, .16 * mode, 7 * best * (p.resonance ?? .5));
}

// A bow takes several periods to establish its stroke. As the corner
// passes the bow, a smaller wave reflects along the short section of
// string. Move that return with the contact point so the upper partials
// can change independently of the finger vibrato.
export function bowStroke(p, note, rate, dark, light, left, right, voices, slideFrom) {
  const size = dark.length - 1;
  const random = noiseSource(note.seed), rosin = noiseSource(note.seed ^ 0x9e3779b9);
  const noise = p.breath || p.chiff ? new Float32Array(left.length) : null;
  const block = Math.max(1, Math.round(rate * .004));
  const strength = 1 - p.velAmp + p.velAmp * note.vel, scale = strength / Math.sqrt(voices);
  const glide = p.glide ?? .07, slur = slideFrom != null;
  const from = slideFrom ?? note.hz;
  const slide = 1200 * Math.log2(from / note.hz);
  const settle = clamp(5 / from, .012, .052);
  const erhu = p.radiator === 'erhu', group = p.radiator === 'section';
  const low = p.radiator === 'cello' || p.radiator === 'bass';
  // The rosin filter passes a fixed bandwidth. Compensate the noise
  // level as the renderer changes sample rate.
  const noiseGain = strength * Math.sqrt(rate / 24000);
  const stagger = Math.min(.25 * note.dur, group ? .013 : .009);
  for (let v = 0; v < voices; v++) {
    const position = voices > 1 ? 2 * v / (voices - 1) - 1 : 0;
    const angle = (1 + p.spread * position) * Math.PI / 4;
    const gl = right ? Math.cos(angle) : 1, gr = Math.sin(angle);
    // One shared bed of bow hair keeps the noise floor independent
    // of the number of players.
    const capture = noise && v === 0;
    // Alternate flat and sharp players across the stereo field.
    const desk = v % 2 ? voices - 1 - (v >> 1) : v >> 1;
    const cents = voices > 1 ? (2 * desk / (voices - 1) - 1) * p.detune + random() * 2 : 0;
    const start = voices > 1 ? Math.floor(stagger * rate * (1 + random())) : 0;
    const length = Math.max(.001, note.dur - start / rate);
    const long = ease((length - .18) / .86);
    const accent = slur || group ? 0 : long * clamp((note.vel - .7) * 3 + (low ? .26 : 0), 0, .68);
    const bowTime = group ? .63 + .5 * long : .48 + long * (low ? .7 : 1);
    const attack = (p.env.a ?? .005) * bowTime * (1 - .68 * (note.vel - .7) + .19 * random())
      * (slur ? .31 : 1 - .62 * accent);
    const envelope = adsr({...p.env, a: attack}, length);
    const rateVib = p.vibRate * (1 + .09 * random());
    const delay = p.vibDelay * (.65 + .4 * long + .3 * random());
    const strokeRate = .49 + .15 * random(), offset = random(), turn = random();
    const turnAt = .46 + .15 * random();
    const pressure = (p.pressure ?? .53) + p.velBright * (note.vel - .65) + .065 * random();
    const point = .13 + .027 * random();
    const scoop = (erhu ? 30 : 15) * (.85 + .67 * random());
    const tremRate = p.tremRate * (1 + (p.trem ? .08 * random() : 0));
    const travel = (.14 + .13 * note.vel) * (1 + .15 * offset);
    let reversal = turn, distance = 0, weight = 0;
    let phase = (random() + 1) * size / 2, vibratoPhase = random(), wander = 0;
    let step = from * size / rate, gain = 0, colour = 0, hair = 0, lag = point * size, echo = 0;
    for (let i = start; i < left.length; i += block) {
      const end = Math.min(i + block, left.length), n = end - i, t = (end - start) / rate;
      wander += .14 * (random() - wander);
      // Separate quick fluctuations at the string from slower changes
      // in the weight carried by the player's arm.
      weight += .022 * (wander - weight);
      const motion = clamp(.72 * sine(offset + t * strokeRate) + 3.7 * weight, -1.3, 1.3);
      const u = Math.min(1, t / length);
      const arch = sine(.5 * (u + (.5 - turnAt) * 4 * u * (1 - u)));
      const taper = ease((t - length) / .04);
      const level = envelope(t);
      const shape = group ? .74 + .46 * arch : (.82 - .26 * long + (.34 + .27 * long) * arch)
        * (1 - .39 * long * ease((u - .68) / .32));
      let speed = shape * (1 + (group ? .16 : .24 - .09 * long) * motion);
      // In tremolo each player slows the bow through a turn and catches
      // the string again as the bow accelerates the other way.
      let impulse = 0, slip = 0, change = 0;
      if (p.trem) {
        reversal += tremRate * (1 + .047 * motion + .034 * wander) * n / rate;
        const turnSpeed = sine(reversal);
        speed *= (1 - p.trem * (.5 + .5 * turnSpeed)) * (1 + p.trem * Math.exp(-t / .14));
        slip = p.trem * 6 * turnSpeed;
        impulse = p.trem * (-.08 + .78 * sine(reversal - .34));
      } else {
        // Track the fraction of bow used. Stagger changes across a
        // desk and ease the pressure through the end of each stroke.
        distance += travel * speed * n / rate;
        if (distance > .98) {
          const nearEnd = Math.abs(distance - Math.round(distance));
          change = ease(1 - nearEnd / .014) * ease((length - t) / .16);
        }
        const push = accent * Math.exp(-t / .14);
        speed *= (1 + 1.25 * push) * (1 - .51 * change);
        impulse = .82 * push - .24 * change;
      }
      vibratoPhase += rateVib * (1 + .066 * motion + .024 * wander) * n / rate;
      const depth = p.vib * ease((t - delay) / (.14 + .15 * long)) * (.69 + .32 * arch + .16 * motion);
      const finger = sine(vibratoPhase);
      const approach = slur ? slide * ease(1 - Math.min(length, t) / glide) : -scoop * Math.exp(-t / .027);
      const jitter = (4 + (slur ? 0 : 32 * Math.exp(-t / settle))) * wander + slip;
      const pitch = cents + p.drift * jitter + depth * finger + approach;
      const nextStep = note.hz * 2 ** (pitch / 1200) * size / rate;
      // A change of bow direction gives a short scrape as the bow
      // grips. Keep a little of it at a finger change under one bow.
      const catchUp = (slur ? .13 : 1) * Math.exp(-t / (settle + .013));
      const bite = (catchUp + .43 * change) * (1 - taper);
      const drive = pressure + .16 * motion + .22 * (arch - .62) + .15 * wander + p.swell * level + impulse;
      const nextColour = clamp(drive + .34 * bite, 0, 1) * (.44 + .56 * level) * (1 - taper);
      const nextGain = level * scale * speed;
      const friction = p.breath * level * (.5 + .38 * nextColour + 2 * Math.max(0, impulse));
      const nextHair = noiseGain * (p.chiff * (1 + .7 * note.vel) * bite + friction * (1 - taper));
      const nextLag = group ? 0 : size * (point + .036 * sine(turn + .57 * t + .08 * motion) - .027 * (drive - .5));
      const nextEcho = nextColour * (.13 + (low ? .13 : .22) * motion + .14 * wander + .48 * bite);
      const ds = (nextStep - step) / n, dg = (nextGain - gain) / n, dc = (nextColour - colour) / n;
      const dl = (nextLag - lag) / n, de = (nextEcho - echo) / n, dh = (nextHair - hair) / n;
      for (let j = i; j < end; j++) {
        const k = phase | 0, f = phase - k;
        const soft = dark[k] + f * (dark[k + 1] - dark[k]);
        const firm = light[k] + f * (light[k + 1] - light[k]);
        let tone = soft + (firm - soft) * colour;
        // In the section, the players themselves provide the beating.
        if (!group) {
          const reflected = phase < lag ? phase + size - lag : phase - lag;
          const m = reflected | 0;
          const ripple = light[m] + (reflected - m) * (light[m + 1] - light[m]);
          tone += echo * (ripple - firm);
          lag += dl;
          echo += de;
        }
        const x = gain * tone;
        left[j] += x * gl;
        if (right) right[j] += x * gr;
        if (capture) {
          noise[j] = rosin() * hair * (.78 + .38 * Math.abs(firm));
          hair += dh;
        }
        phase += step;
        if (phase >= size) phase -= size;
        step += ds;
        gain += dg;
        colour += dc;
      }
    }
  }
  if (noise) {
    // The friction noise travels down the string too. Let the first
    // few reflections reinforce the played pitch until the bow settles.
    const period = Math.round(rate / from);
    const contact = Math.min(noise.length, Math.ceil(rate * .11));
    if (!slur) for (let i = period; i < contact; i++) noise[i] += .8 * (1 - i / contact) * noise[i - period];
    section(biquad('lowpass', .83 * p.breathHz, rate, 1.12)).block(noise);
    for (let i = 0; i < noise.length; i++) {
      left[i] += noise[i];
      if (right) right[i] += noise[i];
    }
  }
  resonate(left, rate, p.radiator, p.resonance);
  if (right) resonate(right, rate, p.radiator, p.resonance);
  const ringing = sympatheticMode(p, note.hz, rate);
  if (ringing) {
    section(ringing).block(left);
    if (right) section(ringing).block(right);
  }
  // A very short release can leave the air resonance ringing past the
  // end of the buffer. Dampen the last part of the reserved tail.
  const fade = Math.min(left.length, Math.round(rate * .022));
  for (let j = 0; j < fade; j++) {
    const i = left.length - 1 - j, factor = ease(j / fade);
    left[i] *= factor;
    if (right) right[i] *= factor;
  }
}
