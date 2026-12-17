// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, noiseSource, section, tau} from '../dsp.mjs';

// Use the same recurrence for a partial and the decaying contact
// pulse. Keep both states in double precision to limit roundoff.
function addMode(out, start, end, value, last, a, b) {
  for (let i = start; i < end; i++) {
    out[i] += value;
    const next = a * value - b * last;
    last = value;
    value = next;
  }
}

// The initial force at the bridge is the slope of the two straight
// segments either side of the pick. The reflected pulse repeats each period.
// Their nth coefficient is sin(n π x) / n at pluck point x. Round
// the edge in proportion to the width of contact with the fingertip.
// Only the first circuit uses this calculation. Both polarizations
// circulate and disperse in the string's delay lines afterwards.
export function releaseForce(line, board, position, hard, hz, noise) {
  const n = line.length, length = Math.min(72, Math.floor(.48 * n));
  const bass = board.bridgeLoss ? clamp((206 - hz) / 83, 0, 1) : 0;
  const compliance = board.touch * (1.45 - .92 * hard + .09 * noise()) * (1 - .32 * bass);
  const corner = board.cutoff * (.23 + .98 * hard ** 2) / hz;
  const limit = board.wound ? 32 - 27 * clamp((177 - hz) / 48, 0, 1) : 32;
  const harmonics = clamp(corner, 2.5, limit);
  const point = Math.PI * position;
  const wound = clamp((238-hz)/86,0,1);
  const nail = board.edge * (.14 + 2.3 * hard**2) * (.9 + .22*noise())
    * (clamp(hz/291, .34, 2.45) + 1.42*wound);
  // A pick moving off to one side adds a velocity component in
  // quadrature with the displacement.
  const velocity = hard * (.29 + .39 * noise());
  const roll = board.bridgeLoss ? .098 * (.96 + .5 * noise()) * (.57 + hard) : 0;
  const finger = board.bridgeLoss ? board.thumb + (1.35 - board.thumb) * clamp((hz - 246) / 187, 0, 1) : 0;
  let sum = 0;
  line.fill(0);
  for (let h=1; h<=length; h++) {
    const edge = (1 + (h/harmonics)**4) ** -.5;
    // The pad pushes across a wider contact than the nail. The last
    // point of contact with the nail releases the high partials.
    const snap = nail * (board.wound ? 1 - .9*wound : 1) / (1 + (h*hz/(7050-4300*wound))**4);
    const contact = 1 + (h * compliance) ** 2, displacement = Math.sin(point * h);
    const gain = displacement / h * (board.bridgeLoss
      ? edge / contact ** 1.42 : snap + edge / Math.sqrt(contact));
    // As the pad rolls off the contact point it applies a moment.
    // The spatial derivative of sin(h x)/h is cos(h x).
    const shift = board.bridgeLoss ? roll * edge * Math.cos(point * h) / (1 + .12 * h * h) : 0;
    const impulse = board.bridgeLoss ? displacement * snap * finger * h * h / (115 + h * h * h) : 0;
    if (Math.abs(gain) + Math.abs(shift) + Math.abs(impulse) < .0001) continue;
    const step = tau*h/n, sin = Math.sin(step), cos = Math.cos(step);
    const offset = velocity * Math.min(2, h/harmonics);
    let a = gain, b = gain * offset + impulse + shift;
    sum += a*a + b*b;
    if (board.bridgeLoss) {
      addMode(line, 0, n, a, a * cos + b * sin, 2 * cos, 1);
      continue;
    }
    for (let j=0; j<n; j++) {
      line[j] += a;
      const previous = a;
      a = a*cos - b*sin;
      b = b*cos + previous*sin;
    }
  }
  const scale = .68 / Math.sqrt(Math.max(.01,sum));
  for (let i=0; i<n; i++) line[i] *= scale;
}

// Reflect 1 - gB, where B is a unit bandpass at the main top modes.
// For 0 <= g <= 1 the filter can only remove energy. Use its phase at
// the fundamental to subtract the extra delay from the string length.
export function bridgeFilter(p, note, rate, bright) {
  // On the high E string the fundamental already lies above the
  // two low top modes. Use the broad upper resonance for that load.
  const [, lower, upper,, treble] = p.body;
  if (!lower || !upper) return null;
  const hz = note.hz, high = note.pitch >= 64 && treble;
  const centre = high ? treble[0] : (lower[0] + upper[0]) * .5;
  const q = high ? 1.35 : 2.08;
  const w = tau * hz / rate, angle = tau * centre / rate;
  const [b,,, a1, a2] = biquad('bandpass', centre, rate, q);
  const g = 1 - Math.exp(-p.board.bridgeLoss * (p.resonance ?? .5) * 2 / Math.max(145, hz));
  const x = 2 * q * (Math.cos(w) - Math.cos(angle)) / (Math.sin(angle) * Math.sin(w));
  const phase = Math.atan2(g * x, 1 + x * x - g);

  // The wound strings lose more high frequencies per trip. Subtract
  // a fraction of a one-pole high pass and compensate its phase too.
  const k = Math.tan(Math.PI * Math.min(2860 / rate, .4)), u = Math.tan(w / 2) / k;
  const air = 1 - Math.exp(-41 * (1 - bright * bright) * Math.min(1, (121 / hz) ** 2) / hz);
  const delay = (phase + Math.atan2(air * u, 1 + (1 - air) * u * u)) / w;
  return {delay, b: b * g, a1, a2, slope: air / (1 + k), smoothing: 2 * k / (1 + k)};
}

// A plate that moves easily at the string frequency draws energy out
// of the string faster. Use the same peaks for radiation and decay,
// allowing for the much weaker air coupling of the lowest mode.
export function coupledDecay(p, hz) {
  let loss = 0;
  for (const [mode, , q, weight=0] of p.body) {
    const distance = hz/mode-mode/hz;
    loss += weight / (1 + (q * distance)**2);
  }
  return 1/(1 + loss * (p.resonance === undefined ? 1 : p.resonance*2));
}

// The jack falls in two steps. The damper lands on the string, then
// the key returns to its stop. Excite the case with a finite impulse
// and the noise of the guide, both independent of the plucked pitch.
function jack(note, rate, out, noise) {
  const off = Math.round(rate*note.dur);
  for (const [delay, centre, strength] of [[.011, 2130, .16], [.057, 430, .175]]) {
    const at = off + Math.round(rate * delay * (1 + .21 * noise()));
    const guide = section(biquad('bandpass',centre,rate,1.23));
    const count = Math.min(out.length - at, Math.round(rate * .027));
    for (let i=0; i<count; i++) {
      const t = i / rate, x = Math.min(t * 260, 1);
      const pulse = Math.sin(tau * x) * (1 - x);
      const fall = (1 - i/count)**2;
      out[at+i] += strength * (pulse + 1.47 * guide.run(noise()) * Math.sqrt(rate/44100) * fall);
    }
  }
}

// The lower octave can receive energy through the soundboard at its
// second partial, close to the fundamental of the plucked string.
// Drive its sympathetic mode from the bridge, including when the
// fingertip damps the played string. A small detuning lets the two
// pitches beat. A frequency ratio of two keeps the same pedal tuning.
function sympathetic(note, rate, force, out, mix) {
  if (note.pitch < 35 || note.hz > rate * .4) return;
  const hz = note.hz + Math.min(1.28,note.hz * .0018);
  const w = tau*hz/rate;
  const seconds = clamp(.33 * Math.sqrt(260 / hz), .122, .44);
  // A unit-peak bandpass, with a pole radius of exp(-1/(rate*seconds)).
  const [b,,,a1,a2] = biquad('bandpass',hz,rate,.5 * rate * seconds * Math.sin(w));
  const amp = b * mix * .32;
  let s1 = 0, s2 = 0;
  for (let i=0; i<out.length; i++) {
    const x = amp * force[i], y = x + s1;
    s1 = s2 - a1*y;
    s2 = -x - a2*y;
    out[i] += y;
  }
}

// A brief impulse in a string mode. The response starts at zero,
// decays at the same rate across sample rates, and skips frequencies
// the output cannot reproduce. No table or extra delay line per note.
function contactMode(out, start, rate, hz, seconds, gain) {
  if (hz >= rate * .45 || start < 0 || start >= out.length) return;
  const w = tau * hz / rate, pole = Math.exp(-1 / (rate * seconds));
  const a = 2 * pole * Math.cos(w), b = pole * pole;
  const end = Math.min(out.length, start + Math.ceil(7 * seconds * rate));
  addMode(out, start + 1, end, gain * pole * Math.sin(w), 0, a, b);
}

// Infer the lowest fret in standard tuning. Motion along the string
// scales with its speaking length, independently of pitch bends.
const openStrings = [64, 59, 55, 50, 45, 40];
function touch(p, note, rate, out, hard, noise) {
  const open = openStrings.find(pitch => pitch <= note.pitch) ?? note.pitch;
  const axis = p.board.axial * 2 ** ((note.pitch - open) / 12) * (1 + .035 * noise());
  const strength = p.board.scrape * (.25 + hard * hard) * (.131 + .035 * noise());
  const off = Math.round(rate * note.dur);
  const motion = !note.ring && off >= rate * .015 && off < out.length ? out[off] : 0;
  contactMode(out, Math.round(rate * (.006 + .002 * noise())), rate, axis,
    .034 + .005 * noise(), strength * clamp(note.hz / 300, .7, 2));

  // The thumb leaves the short side of the divided string vibrating.
  // Keep the same random draw for a ringing note so a gate edit
  // cannot change the scrape at the start of the stroke.
  const stop = motion * (.35 + .12 * noise()) * Math.min(1, .08 / p.damp);
  const side = note.hz < 195 ? p.pick : 1 - p.pick;
  if (stop) contactMode(out, off, rate, note.hz / side, .009, stop);
}

// The first few resonances are driven in parallel by bridge force.
// Each has its own phase and decay. The direct path stands for the
// overlapping high modes. Filter the finite pick scrape through the
// same body once, outside the loop, so it cannot turn into a tone.
export function soundboard(p, note, rate, out, slur) {
  const board=p.board, mix=p.resonance === undefined ? 1 : p.resonance*2;
  const noise=noiseSource(note.seed+142);
  const hard=clamp(p.hard + p.velHard*(note.vel-.7),.04,1);
  if (!slur) {
    if (board.bridgeLoss) touch(p, note, rate, out, hard, noise);
    const centre = board.contact * (1 + hard*.54 + .11*noise());
    const color = section(biquad('bandpass',centre,rate,1.18));
    const duration = Math.min(out.length,Math.ceil(rate*(.023 - .008*hard + .004*noise())));
    const energy = board.scrape * (.18+1.5*hard**2) * clamp(note.hz/320,.58,p.harp ? 2.35 : 1.4)
      * Math.sqrt(rate/44100);
    const finger = section(biquad('bandpass',Math.min(rate*.39,6950 + 790*noise()),rate,2.28));
    const edge = clamp((note.hz-280)/300,0,1) * board.treble * (.55+hard) * (.9+.22*noise());
    for (let i=0;i<duration;i++) {
      const x = i/duration;
      const motion=noise();
      const pressure = board.bridgeLoss ? 4.7 * x : 1;
      out[i] += energy * (pressure*color.run(motion)*(1-x)**2
        + edge*finger.run(motion)*(1-x)*Math.sin(Math.PI*x));
    }
  }
  if (p.quill && !note.ring) jack(note,rate,out,noise);
  if (p.harp) section(biquad('highpass',189,rate,.85)).block(out);
  section(biquad('highpass',board.air,rate,.62)).block(out);
  if (!mix || board.membrane) return;
  const force = out.slice();
  const base = 1 + (board.direct-1)*Math.min(1,mix);
  for (let i=0;i<out.length;i++) out[i] *= base;
  if (p.harp) sympathetic(note,rate,force,out,mix);
  for (const [frequency,level,q] of p.body) {
    if (frequency>=rate*.47) continue;
    // A low string near the cavity mode also loads it. Broaden the
    // peak there so the air cannot pull the bass out of tune. Keep
    // the energy of the short response near its original level.
    let load = 1;
    if (board.bridgeLoss && frequency === p.body[0][0]) {
      const detune = frequency / note.hz - note.hz / frequency;
      load = 1 / (1 + .066 * q / (1 + 2.25 * detune * detune));
    }
    const [b,,,a1,a2]=biquad('bandpass',frequency,rate,q*load);
    const amp=b*level*mix*Math.sqrt(load);
    let s1=0,s2=0;
    for (let i=0;i<out.length;i++) {
      const f=amp*force[i], y=f+s1;
      s1=s2-a1*y;
      s2=-f-a2*y;
      out[i]+=y;
    }
  }
}
