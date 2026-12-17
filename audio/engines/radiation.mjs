// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {biquad, clamp, section} from '../dsp.mjs';

// Broad radiation efficiency in dB vs Hz, on top of the driving point
// and air resonances in the patch. The string is a poor loudspeaker by
// itself. Its bridge and plates favor a different band on each body.
// These are ear-tuned curves. No recorded audio or impulse responses.
const curves = {
  violin: [[145,-39],[205,-31],[245,-21],[285,-8],[420,-2],[640,-4],[838,8],
    [1030,1],[1410,2],[1790,8],[2450,7],[3450,3],[4520,3],[6500,-5],[9300,-15],[16000,-33]],
  viola: [[110,-40],[155,-34],[205,-15],[247,-8],[310,-6],[405,1],[540,0],[790,6],
    [886,1],[1120,9],[1250,4],[1410,11],[1600,5],[1930,12],[2390,6],[3200,-3],[4800,-16],[7000,-25],[12500,-38]],
  cello: [[52,-40],[80,-27],[105,-19],[156,-12],[200,-2],[243,-5],[350,4],[490,1],
    [625,-2],[787,10],[966,7],[1150,1],[1370,0],[1650,9],[2090,6],[2820,-1],[3950,-11],[6200,-15],[10500,-30]],
  erhu: [[260,-24],[327,-17],[398,-1],[518,-4],[745,6],[925,4],[1150,-3],
    [1390,5],[1510,11],[1610,8],[1770,12],[1930,9],[2320,-7],[2850,2],[3530,-2],[4440,7],[6100,-4],[9200,-13],[13600,-32]],
  bass: [[38,-26],[49,-18],[65,-2],[104,2],[155,2],[245,-1],[315,-5],[458,-2],
    [645,-14],[1070,-14],[1740,-8],[4800,-20],[10300,-34]],

  // Average out the individual body modes across a desk. The larger
  // instruments give the lower register a rounder sound.
  section: [[50,-30],[70,-22],[110,-14],[145,-10],[210,-2],[295,-1],[451,1],[657,-3],
    [806,0],[1170,-1],[1460,-1],[1830,1],[2300,5],[2950,4],[3720,1],[4800,-3],[6650,-9],[8900,-16],[16000,-36]],

  // The mouthpiece and flare favor a band above the fundamental.
  // The longer tubes move that band down. A hand in the horn bell
  // reflects more of the high frequencies back into the bore.
  trumpet: [[155,-22],[265,-14],[420,-7],[730,0],[1150,6],[1510,7],
    [2200,2],[3060,-7],[4210,-15],[7300,-28],[12800,-44]],
  trombone: [[70,-19],[143,-10],[246,-5],[430,1],[770,6],[1040,5],
    [1650,-4],[2650,-15],[4330,-28],[10800,-48]],
  horn: [[85,-15],[154,-8],[260,-2],[495,3],[855,0],[1170,-7],
    [1670,-17],[2680,-29],[6100,-44]],
  tuba: [[34,-23],[67,-13],[126,-5],[229,2],[368,7],[490,5],
    [655,-5],[1020,-16],[2210,-27],[5500,-47]],

  // Radiation from the first open holes and bell, with the higher
  // modes progressively damped above the tone-hole cutoff.
  bassoon: [[55,-18],[132,-10],[232,-5],[446,6],[515,7],[720,-1],
    [1020,-5],[1470,-8],[2150,-16],[3300,-28],[7800,-44]],
  coranglais: [[125,-12],[250,-5],[455,1],[735,6],[1050,4],[1480,0],
    [2190,-2],[3010,-9],[4580,-24],[9300,-42]],
  oboe: [[200,-12],[373,-7],[645,0],[1060,5],[1480,8],[1760,7],
    [2180,0],[3250,-7],[4630,-21],[9800,-40]],
  clarinet: [[129,-6],[265,-2],[605,2],[950,3],[1470,0],
    [2170,-5],[3140,-11],[4830,-19],[10300,-38]],
  sax: [[90,-18],[156,-12],[240,-4],[355,2],[466,0],[625,3],
    [940,0],[1530,1],[2220,0],[3360,-1],[4590,0],[6270,-5],[9160,-17],[13800,-38]],
  altosax: [[110,-18],[170,-10],[246,-2],[406,3],[635,1],
    [940,1],[1580,-1],[2930,0],[4310,-3],[6530,-11],[9870,-24],[14600,-43]],
  baritone: [[55,-23],[92,-15],[151,-2],[243,2],[362,1],[660,2],
    [820,3],[1400,3],[2390,1],[3100,-2],[4100,-13],[7700,-36]],
  flute: [[220,-3],[430,0],[775,3],[1080,4],[1650,2],[2260,-1],
    [2950,-6],[4110,-17],[7350,-28],[11000,-41]],
  dizi: [[265,-2],[590,1],[1140,2],[2080,-1],[3350,-3],[4500,-6],
    [5550,-15],[7250,-24],[11400,-40]],
};

// Narrower modes stay at fixed frequencies during vibrato and glides.
// Each one turns a change in string pitch into different amplitude and
// phase motion in the nearby partials. [frequency Hz, Q, peak gain dB].
const modes = {
  violin: [[277,16,3.2],[457,20,4.7],[546,22,5.8],[716,15,-4.2]],
  viola: [[229,16,4],[356,23,4.2],[443,29,5],[713,22,-4.1]],
  cello: [[98,12,5],[176,17,4.3],[245,18,3],[313,11,-3]],
  erhu: [[492,12,2],[719,15,4],[875,21,5],[1190,18,-4],[1590,22,6]],
  bass: [[69,10,4],[126,13,4],[243,14,-5]],
};

// Higher, lighter strings excite more of the bridge hill. Change the
// source slope in dB per octave across the playable register.
export function bowTilt(body, hz) {
  switch (body) {
    case 'violin': return clamp(4.15 * Math.log2(371 / hz), -4.4, 2.65);
    case 'viola': return clamp(4.2 * Math.log2(218 / hz), -3.8, 2.25);
    case 'cello': return clamp(5 * Math.log2(187 / hz), -4.2, 2.3);
    case 'bass': return .5;
    case 'erhu': return clamp(3 * Math.log2(414 / hz), -.7, 1.2);
    case 'section': return clamp(1.4 * Math.log2(362 / hz), -.5, 1.3);
    default: return 0;
  }
}

export function radiation(body, hz) {
  const curve = curves[body];
  if (!curve) return 0;
  if (hz <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [upper, end] = curve[i];
    if (hz <= upper) {
      const [lower, start] = curve[i-1];
      return start + (end-start) * Math.log2(hz/lower) / Math.log2(upper/lower);
    }
  }
  return curve.at(-1)[1];
}

// Above the individual low modes, reflected waves meet at a single
// four-way junction. Each return is the negated incident wave plus
// twice the average. This preserves energy before the boundary loss.
// Unequal paths give densely spaced peaks and gaps that the upper
// partials travel through during a slide or vibrato.
const pathScale = {violin: 1.08, viola: 1.17, cello: 1.52, bass: 1.89, erhu: .81};
function scatter(data, rate, scale, amount) {
  const delay = ms => Math.max(1, Math.round(rate * .001 * scale * ms));
  const i = delay(2.84), j = delay(4.17), k = delay(5.39), l = delay(6.94);
  // One write position serves all four paths. The longest determines
  // the size of each ring, while the four taps keep their own lengths.
  const size = 1 << Math.ceil(Math.log2(l)), mask = size - 1;
  const a = new Float32Array(size), b = new Float32Array(size);
  const c = new Float32Array(size), d = new Float32Array(size);
  const low = 1 - Math.exp(-2 * Math.PI * 920 / (rate * scale));
  const wet = .48 * Math.min(1.22, 2 * amount);
  let slow = 0;
  for (let n = 0; n < data.length; n++) {
    const x = data[n];
    slow += low * (x - slow);
    const drive = x - slow;
    const u = a[(n - i) & mask], v = b[(n - j) & mask], w = c[(n - k) & mask], z = d[(n - l) & mask];
    const write = n & mask;
    const sum = .5 * (u + v + w + z);
    a[write] = drive + .55 * (sum - u);
    b[write] = -drive + .55 * (sum - v);
    c[write] = -drive + .55 * (sum - w);
    d[write] = drive + .55 * (sum - z);
    data[n] = x + wet * (u + v - w - z - .39 * drive);
  }
}

export function resonate(data, rate, body, amount = .5) {
  if (!amount) return;
  for (const [hz, q, gain] of modes[body] ?? []) {
    if (hz < rate*.45) section(biquad('peak', hz, rate, q, gain * amount * 2)).block(data);
  }
  // Let the membrane and cavity modes carry more of the erhu's tone.
  if (pathScale[body]) scatter(data, rate, pathScale[body], body === 'erhu' ? amount * .63 : amount);
}
