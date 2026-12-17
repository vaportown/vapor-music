// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {tau} from '../dsp.mjs';
import {defaults} from './piano.mjs';

// Cumulative time under the felt. A key release subtracts its reading
// here from the current one. This works mid-note after a seek and lets
// the pedal catch a decaying string without exciting the hammer again.
function indexAt(rows, field, value) {
  let a = 0, b = rows.length;
  while (a + 1 < b) {
    const i = (a + b) >>> 1;
    if (rows[i][field] <= value) a = i;
    else b = i;
  }
  return a;
}

const contactAt = (row, frame) => row.contact + (frame - row.frame) * row.weight;

export function pianoPedal(moves = [], rate) {
  const rows = [{frame:0, contact:0, weight:1, depth:0}];
  for (const {t, depth} of moves) {
    const frame = Math.round(t * rate);
    const contact = contactAt(rows.at(-1), frame);
    rows.push({frame, contact, weight:(1 - depth / 9) ** 2, depth});
  }
  const body = moves.length ? register(rows, rate) : null;
  return {
    body,
    plan(e, patch) {
      if (e.ring || e.pitch >= 90) return null;
      const start = Math.round(e.t * rate), lift = Math.round((e.t + e.d) * rate);
      const i = indexAt(rows, 'frame', lift);
      const decay = (patch.damp ?? defaults.damp) * rate;
      const first = contactAt(rows[i], lift);
      const last = first + 9 * decay;
      const release = rows[indexAt(rows, 'contact', last)];
      const end = release.frame + Math.ceil((last - release.contact) / release.weight);
      // Cache the freely ringing tone in half-second lengths. Neither
      // the individual key release nor the movement of the pedal belongs
      // in that buffer. Each voice damps its own copy while mixing.
      const duration = Math.ceil(((end - start) / rate + .014) * 2) / 2;
      return {first, lift, decay, end, duration};
    },
    mix(voice, L, R, from, n, position, gl, gr) {
      const {lift, first, decay, end} = voice.damper;
      const {L: a, R: b} = voice.pcm;
      let at = voice.at;
      const stop = Math.min(n, end - position, from + a.length - at);
      let i = from;
      for (; i < stop && position + i < lift; i++, at++) {
        L[i] += a[at] * gl; R[i] += b[at] * gr;
      }
      while (i < stop) {
        const k = indexAt(rows, 'frame', position + i);
        const row = rows[k];
        const until = Math.min(stop, (rows[k + 1]?.frame ?? end) - position);
        let gain = Math.exp((first - contactAt(row, position + i)) / decay);
        const loss = Math.exp(-row.weight / decay);
        for (; i < until; i++, at++) {
          gain *= loss;
          L[i] += a[at] * gl * gain; R[i] += b[at] * gr * gain;
        }
      }
      voice.at = at;
      return at >= a.length || position + n >= end;
    }
  };
}

// With the dampers lifted, the bridge also excites the other strings.
// A bank of parallel resonators shares that signal (Bank, DAFx 2008).
// Keep the strongest response in the middle register. The return has
// little treble, so filter and step the bank at a lower rate.
function register(rows, rate) {
  const stride = Math.max(1, Math.floor(rate / 9000)), hz = rate / stride;
  const count = 52;
  const vector = () => new Float64Array(count);
  const cos = vector(), sin = vector(), drive = vector(), pan = vector();
  const real = vector(), imag = vector();
  for (let i = 0; i < count; i++) {
    const pitch = 36 + i;
    const w = tau * 440 * 2 ** ((pitch - 69 + .032 * Math.sin(19 * i)) / 12) / hz;
    const response = Math.exp(-(((pitch - 60) / 18) ** 2));
    const radius = Math.exp(-1 / (hz * (.18 + .22 * response)));
    cos[i] = radius * Math.cos(w);
    sin[i] = radius * Math.sin(w);
    drive[i] = (1 - radius) * (.063 + .37 * response);
    pan[i] = .29 * Math.sin(23 * i) + .14 * (pitch - 60) / 24;
  }
  let force = 0, previous = 0, sum = 0, l = 0, r = 0, dl = 0, dr = 0;
  let next = 0, pending = false;
  return {
    get pending() { return pending; },
    process(L, R, n, frame) {
      for (let i = 0; i < n; i++) {
        const tick = frame + i;
        while (rows[next + 1]?.frame <= tick) next++;
        const row = rows[next];
        // Two moving averages before decimation, linear interpolation
        // on return. A sample before pedal down cannot start a string.
        force += (L[i] + R[i]) * row.depth;
        sum += force;
        if ((tick + 1) % stride === 0) {
          const x = (previous + sum) / (18 * stride * stride);
          previous = force * stride - sum;
          force = sum = 0;
          const damp = Math.exp(-row.weight / (hz * .051));
          let a = 0, b = 0, peak = 0;
          for (let j = 0; j < count; j++) {
            const u = real[j], v = imag[j];
            const y = (cos[j] * u - sin[j] * v) * damp + drive[j] * x;
            const z = (sin[j] * u + cos[j] * v) * damp;
            real[j] = y; imag[j] = z;
            a += y * (1 - pan[j]); b += y * (1 + pan[j]);
            peak = Math.max(peak, Math.abs(y), Math.abs(z));
          }
          pending = peak > 1e-9;
          dl = (a - l) / stride; dr = (b - r) / stride;
        }
        l += dl; r += dr;
        L[i] += l; R[i] += r;
      }
    }
  };
}
