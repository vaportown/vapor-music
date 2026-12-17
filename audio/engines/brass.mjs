// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {adsr, biquad, clamp, noiseSource, section, sine} from '../dsp.mjs';

// High modes grow faster with pressure than the fundamental, but
// arrive later in the attack (Luce and Clark, JASA, 1967). Start
// with the lip and bore cycle from contact.mjs. Use a different
// spectral envelope for each instrument at three pressure levels.
//
// Voicing parameters. Above the knee (Hz), dark and rise give the
// extra dB per octave at low and high pressure. Cap limits the boost.
// Short and held scale the attack. Dip sets its pitch offset in cents.
// Support is the fraction of level that builds over a long attack.
// Fade is in seconds. Movement scales the breath envelope. Colour
// and ripple control slow and fast pressure variation respectively.
const profiles = {
  trumpet: {knee: 1740, dark: -5, rise: .8, cap: 1.8, short: .72, held: 1.38, dip: 46,
    support: .29, fade: .42, movement: .235, colour: .17, ripple: .054},
  mute: {knee: 1790, dark: -2.5, rise: 10.3, cap: 23, short: .7, held: 1.02, dip: 32,
    support: .036, fade: .076, movement: .249, colour: .21, ripple: .061},
  horn: {knee: 625, dark: -5, rise: 8.2, cap: 16, short: 1.25, held: .82, dip: 11,
    support: .045, fade: .154, movement: .119, colour: .046, ripple: .018},
  trombone: {knee: 830, dark: -7.4, rise: 12.7, cap: 26, short: .84, held: 1.38, dip: 32,
    support: .49, fade: .395, movement: .29, colour: .104, ripple: .041},
  tuba: {knee: 360, dark: -7.4, rise: 16.6, cap: 22, short: .99, held: 1.02, dip: 29,
    support: .10, fade: .288, movement: .32, colour: .117, ripple: .083}
};

const profileFor = p => profiles[p.mute ? 'mute' : p.radiator] ?? profiles.trumpet;

// One band-limited cycle at low (-1), middle (0), or high (1) pressure.
export function lipTone(p, hz, pressure) {
  const profile = profileFor(p);
  const {knee, dark, rise, cap} = profile;
  const horn = profile === profiles.horn, mute = profile === profiles.mute;
  const slope = profile === profiles.trumpet ? 5.35 * clamp((hz - 435) / 169, 0, 1)
    : mute ? 2.85 * clamp((hz - 325) / 180, 0, 1) : 0;
  // Keep a core around the mute's cavity resonance as the player
  // blows harder. A high fingering moves the root out of this band.
  const cavity = mute && pressure > 0 ? 9.2 / (1 + (hz / 385) ** 6) : 0;
  const advance = p.radiator === 'trumpet' ? .15 : .21;
  return {
    // Preserve the full cycle for low notes with many partials. A
    // horn has a strong fundamental and a lower crest factor.
    compact: hz >= (mute ? 310 : profile === profiles.tuba ? 78 : 145),
    rms: horn ? .5 : .255,
    // As pressure rises the crest arrives earlier. Hold the root
    // fixed and keep adjacent tables within a quarter cycle.
    phase: h => pressure * Math.min(1.36, advance * (h - 1)),
    level(h, f) {
      const lift = Math.max(0, Math.log2(f / knee));
      const flare = pressure < 0 ? dark * lift : pressure > 0 ? Math.min(cap, rise * lift) : 0;
      const rim = pressure > 0 ? 0 : 4 * Math.max(0, lift - 1);
      const low = h === 2 ? (horn ? 1.75 : 2.8) : h === 3 ? -1.5 : 0;
      // Lip displacement contributes to the trombone's low register
      // even at high pressure (Boutin et al., JASA, 2015).
      const sweep = profile === profiles.trombone && pressure > 0 ? 5.7 / (1 + (f / 490) ** 4) : 0;
      const core = cavity ? cavity / (1 + (f / 1070) ** 4) : 0;
      return low + slope * Math.log2(h) + sweep + core + flare - rim;
    }
  };
}

const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

// Shuffle intonation independently of the seating order. Center the
// players by energy so a louder principal keeps the written tuning.
function players(voices, detune, random) {
  // For an even head count, split the extra weight equally across
  // the center pair and let either member lead the attack.
  const left = Math.floor((voices - 1) / 2), right = voices - 1 - left;
  const leader = left !== right && random() > 0 ? right : left;
  const ranks = [];
  for (let i = 0; i < voices; i++) {
    const amount = voices === 1 ? 0 : 2 * i / (voices - 1) - 1;
    ranks.push(amount + .19 * random());
    const j = Math.floor((1 + random()) * .5 * ranks.length);
    [ranks[i], ranks[j]] = [ranks[j], ranks[i]];
  }
  const weight = .425;
  const share = i => (1 + (i === left ? weight : 0) + (i === right ? weight : 0)) / (voices + 2 * weight);
  const center = ranks.reduce((sum, v, i) => sum + share(i) * v, 0);
  const limit = Math.max(.01, ...ranks.map(v => Math.abs(v - center)));
  return ranks.map((offset, i) => ({
    position: voices === 1 ? 0 : 2 * i / (voices - 1) - 1,
    gain: Math.sqrt(share(i)),
    offset: detune * (offset - center) / limit,
    principal: i === leader
  }));
}

// For two normalized cycles with correlation r, a linear mix x has
// power 1 - 2(1 - r)x(1 - x). Restore the dip between the endpoints.
function crossfadeLoss(a, b) {
  let aa = 0, ab = 0, bb = 0;
  for (let i = 0; i < a.length - 1; i++) {
    aa += a[i] * a[i];
    bb += b[i] * b[i];
    ab += a[i] * b[i];
  }
  return 2 * (1 - clamp(ab / Math.sqrt(aa * bb || 1), 0, 1));
}

// Interpolate gain, pressure, and frequency over a short control
// interval. Keep phase continuous when the second table changes.
function renderBlock(left, right, start, end, main, other, gl, gr, phase, step, nextStep, level, nextLevel, edge, nextEdge) {
  const size = main.length - 1, mask = size - 1, n = end - start;
  const ds = (nextStep - step) / n;
  let sideGain = level * Math.abs(edge), mainGain = level - sideGain;
  const finish = nextLevel * Math.abs(nextEdge);
  const dc = (nextLevel - finish - mainGain) / n, dm = (finish - sideGain) / n;
  for (let j = start; j < end; j++) {
    const whole = phase | 0, k = whole & mask, f = phase - whole;
    const center = main[k] + (main[k + 1] - main[k]) * f;
    const side = other[k] + (other[k + 1] - other[k]) * f;
    const sample = center * mainGain + side * sideGain;
    if (right) {
      left[j] += gl * sample;
      right[j] += gr * sample;
    } else left[j] = sample;
    phase += step;
    step += ds;
    mainGain += dc;
    sideGain += dm;
  }
  return phase - size * Math.floor(phase / size);
}

export function brass(p, note, rate, left, right, voices, soft, main, loud, from) {
  const random = noiseSource(note.seed);
  const block = Math.max(1, Math.round(rate * .004)), size = main.length - 1;
  const hz = note.hz, glide = p.glide ?? .07;
  const slide = from ? 1200 * Math.log2(from / hz) : 0;
  const profile = profileFor(p);
  const tuba = profile === profiles.tuba, bone = profile === profiles.trombone;
  // Near the cavity resonance a tongued mute can enter sharp, dip
  // below the written pitch, and then settle. Leave slides alone.
  const cavity = profile === profiles.mute && !from ? clamp((405 - hz) / 120, 0, 1) : 0;
  const strength = 1 - p.velAmp + p.velAmp * note.vel;
  // Center the middle cycle on a mezzo forte note at stock pressure.
  const pressure = (p.pressure ?? .53) - .53 + p.velBright * (note.vel - .74);
  const stretch = Math.min(.019, .010 + .32 / hz);
  const attackAir = Math.ceil(rate * .08);
  const softLoss = crossfadeLoss(main, soft), loudLoss = crossfadeLoss(main, loud);
  const airFrames = p.breath ? left.length : Math.min(left.length, attackAir);
  const air = p.breath || p.chiff ? new Float32Array(airFrames) : null;
  for (const {position, gain, offset, principal} of players(voices, p.detune, random)) {
    const pan = Math.PI / 4 * (1 + p.spread * position);
    const gl = right ? Math.cos(pan) : 1, gr = Math.sin(pan);
    const start = principal ? 0 : Math.floor(rate * Math.min(note.dur * .19, stretch * (.95 + .77 * random())));
    const held = note.dur - start / rate;
    const long = ease((held - .2) / .48);
    const shortAttack = profile.short * clamp(held * 7, .44, 1);
    const attackScale = shortAttack + long * (profile.held - shortAttack);
    const attack = Math.max(.0001, (p.env.a ?? .005) * attackScale * (from ? .31 : 1)
      * (1 - .34 * (note.vel - .71) + .13 * random()));
    const envelope = adsr({...p.env, a: attack}, held);
    // Sum separate tongues at their own seats. Only the principal
    // carries the continuous air channel.
    const nAir = air ? Math.min(air.length, left.length - start, principal ? Infinity : attackAir) : 0;
    let turbulence = (note.seed ^ Math.round(0x9e3779b9 + position * 14973)) || 1;
    const pulse = p.vibRate * (1 + .086 * random());
    const delay = p.vibDelay * (1 + .34 * random());
    const swell = .37 + .14 * random(), phaseA = random(), phaseB = random();
    const drive = pressure + (voices > 1 ? .052 : .031) * random() - (tuba ? .14 * (1 - long) : 0);
    const releasePitch = 1.6 + 1.8 * random() + 6 * cavity;
    // Let quiet notes quiver a little more. The same pressure
    // motion shapes level, spectrum, and pitch.
    const light = clamp(-drive / .39, 0, 1);
    const flutter = 1 + light * (tuba || bone ? .98 : .42);
    const relaxation = (.49 + .51 * long) * (.81 + .16 * random());
    const dip = profile.dip * (1 + .51 * random()) * (.77 + .23 * long);
    const support = from ? 0 : long * profile.support;
    const launch = profile === profiles.trumpet && !from ? long : 0;
    const bite = .052 + .13 * (note.vel - .74);
    let phase = (1 + random()) * .5 * size, vibrato = random(), wander = 0, puff = 0;
    let step = (from ?? hz) * size / rate, level = 0, edge = 0, airLevel = 0;
    for (let i = start; i < left.length; i += block) {
      const end = Math.min(i + block, left.length), n = end - i, t = (end - start) / rate;
      const shape = Math.min(1, t / held);
      const arch = sine(.5 * shape);
      const fade = relaxation * ease(1 + (t - held) / Math.min(profile.fade, (.56 - .24 * long) * held));
      const slow = sine(phaseA + t * swell) + .34 * sine(phaseB + t * 1.7);
      const airMotion = random();
      wander += .08 * (airMotion - wander);
      puff += .36 * (airMotion - puff);
      vibrato += pulse * (1 + .045 * slow) * n / rate;
      const vib = p.vib * (1 + .24 * light) * ease((t - delay) / .32) * ((bone ? .73 : .91) + .12 * slow);
      const vibratoAir = Math.min(1, vib / 10) * sine(vibrato + .16);
      // A quick tongue leaves little time for a broad change in
      // pressure. Keep its accent distinct from a long breath.
      const breath = long * (arch - .64) + (.16 + .22 * long) * slow + .16 * vibratoAir;
      const sustain = envelope(t);
      const tongue = from ? 0 : ease(t / (attack + .012)) * Math.exp(-Math.max(0, t - attack - .018) / .047);
      const rise = from ? 1 : ease(t / (.012 + (bone ? 1.18 : .68) * attack));
      const onset = from ? 0 : Math.exp(-t / .023) * sine(31 * t);
      const build = 1 - support * Math.exp(-t / (bone ? .19 : .126));
      const accent = launch * (1.17 * (1 - ease(t / Math.min(.102, attack))) + bite * tongue);
      const force = (1 + accent + profile.movement * breath + .157 * tongue * (1 - long)
        + (tuba ? .23 : .099) * onset) * (1 - .64 * fade) * build;
      const trem = p.trem ? 1 - p.trem * (.5 + .5 * sine(p.tremRate * t + phaseA)) : 1;

      // Pressure moves the upper modes after the low note starts. A
      // tongue can briefly open the top even on a very short accent.
      const aperture = drive + flutter * (profile.ripple * puff + profile.colour * (breath + .19 * vibratoAir + .27 * wander))
        + .053 * tongue * (1 - long) + .067 * onset + p.swell * (sustain - .93)
        - .27 * fade - .29 * (1 - rise) - (bone ? .30 : .094) * (1 - build);
      let nextEdge = clamp(aperture / (aperture < 0 ? .44 : .226), -1, 1);
      if (nextEdge > 0) nextEdge *= .59 + .41 * nextEdge;
      // Land on the center table when the control crosses it. Each
      // four-millisecond interval interpolates exactly two tables.
      if (edge * nextEdge < 0) nextEdge = 0;
      const other = edge + nextEdge < 0 ? soft : loud;
      const amount = Math.abs(nextEdge), lost = other === soft ? softLoss : loudLoss;
      const nextLevel = sustain * strength * gain * force * trem / Math.sqrt(1 - lost * amount * (1 - amount));
      const relax = Math.min(Math.abs(offset), 8) * Math.sign(offset) * .24 * arch * long;
      const drift = flutter * (tuba ? 6.4 : 3.6) * wander + .61 * breath + releasePitch * fade;
      let cents = offset - relax + p.drift * drift + vib * sine(vibrato);
      if (from) cents += slide * ease(1 - t / glide);
      else cents += -dip * Math.exp(-t / .041) + .31 * dip * ease(t / .07) * Math.exp(-t / .13);
      if (cavity) cents += cavity * 2.75 * dip * Math.exp(-t / .034) * sine(.25 + 8.1 * t);
      const nextStep = hz * 2 ** (cents / 1200) * size / rate;
      if (i - start < nAir) {
        const noise = p.chiff * (from ? .10 : 1) * Math.exp(-t / .022 - Math.max(0, t - held) / .009)
          * ease((.073 - t) / .016);
        const nextAir = (noise * gain + (principal ? p.breath * sustain * force : 0)) * strength;
        const da = (nextAir - airLevel) / n, stop = Math.min(end - start, nAir);
        // A separate xorshift stream keeps breath edits from moving
        // the vibrato or the other players' attacks.
        for (let j = i - start; j < stop; j++) {
          turbulence ^= turbulence << 13;
          turbulence ^= turbulence >>> 17;
          turbulence ^= turbulence << 5;
          air[j] = ((turbulence >>> 0) * (1 / 2147483648) - 1) * airLevel;
          airLevel += da;
        }
      }
      phase = renderBlock(left, right, i, end, main, other, gl, gr, phase, step, nextStep, level, nextLevel, edge, nextEdge);
      step = nextStep;
      level = nextLevel;
      edge = nextEdge;
    }
    if (air) {
      section(biquad('bandpass', p.breathHz, rate, 1.2)).block(air, nAir);
      if (2 * hz < .44 * rate) section(biquad('peak', 2 * hz, rate, 6, 10)).block(air, nAir);
      for (let j = 0; j < nAir; j++) {
        left[j + start] += gl * air[j];
        if (right) right[j + start] += gr * air[j];
      }
    }
  }
}
