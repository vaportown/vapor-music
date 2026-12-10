// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Three independent glottal sources, each radiating through a moving vocal tract.
import {rate} from './modal.mjs';
export const vowels = ['oo', 'oh', 'ah', 'eh', 'ee'];
// Formant frequencies in Hz, followed by relative radiation levels. The first
// two resonances carry most of the vowel identity. The upper cluster gives the
// singers presence at a low level in the mix.
export const tracts = {
  oo: [
    [335, 835, 2220, 2850, 3410],
    [1, 0.62, 0.22, 0.19, 0.1]
  ],
  oh: [
    [455, 915, 2390, 2910, 3440],
    [1, 0.72, 0.24, 0.19, 0.1]
  ],
  ah: [
    [755, 1190, 2510, 3030, 3510],
    [1, 0.78, 0.42, 0.24, 0.13]
  ],
  eh: [
    [525, 1770, 2530, 3060, 3520],
    [1, 0.76, 0.37, 0.21, 0.12]
  ],
  ee: [
    [300, 2140, 2830, 3210, 3590],
    [1, 0.78, 0.43, 0.24, 0.12]
  ]
};
export const choirRelease = 0.34;
export function vowelMotion(phase) {
  const u = Math.max(0, Math.min(1, (phase - 0.18) / 0.62));
  return u * u * (3 - 2 * u);
}
export function choir(f, gesture = '', gate = 1.2, firm = false) {
  const [from, to = from] = gesture.split('/');
  const a = tracts[from] ?? tracts.oo,
    b = tracts[to] ?? a;
  const out = new Float32Array(Math.ceil(rate * (gate + choirRelease + 0.02)));
  const tau = 2 * Math.PI,
    block = 64;
  for (let singer = 0; singer < 3; singer++) {
    const lengthScale = [0.957, 1.012, 1.056][singer],
      detune = [-0.0019, 0.0002, 0.0022][singer];
    const open = (firm ? 0.56 : 0.61) + singer * 0.019,
      close = 0.19 - singer * 0.013;
    const y1 = new Float64Array(5),
      y2 = new Float64Array(5),
      pole = new Float64Array(5),
      square = new Float64Array(5),
      step = new Float64Array(5),
      gain = new Float64Array(5),
      deltaGain = new Float64Array(5);
    const radii = [67, 89, 133, 178, 212].map((hz) => Math.exp((-Math.PI * hz) / rate));
    let phase = 0.14 + singer * 0.23,
      previous = 0,
      noise = 0,
      random = (0x83261 + (singer + 1) * 19937 + Math.round(f)) >>> 0;
    const start = Math.round(singer * 0.014 * rate),
      lift = gate - 0.014 * singer;
    for (let i = start; i < out.length; i += block) {
      const time = (i - start) / rate;
      const fade = Math.min(1, time / (0.14 + singer * 0.025));
      const pitch =
        f *
        (1 +
          detune +
          0.00085 * Math.sin(time * 2 + singer * 1.4) +
          0.0033 * fade * Math.sin(time * (4.6 + singer * 0.26) * tau + singer * 2.1));
      const get = (t, k) => {
        const blend = vowelMotion(t / gate);
        let hz = a[0][k] * (b[0][k] / a[0][k]) ** blend * lengthScale;
        if (k === 0) hz = Math.max(hz, pitch * 1.04);
        const angle = (hz * tau) / rate,
          r = radii[k];
        return [
          2 * r * Math.cos(angle),
          2 * (1 - r) * Math.sin(angle) * (a[1][k] + (b[1][k] - a[1][k]) * blend)
        ];
      };
      for (let k = 0; k < 5; k++) {
        const [p, g] = get(time, k),
          [next, amp] = get(time + block / rate, k);
        pole[k] = p;
        step[k] = (next - p) / block;
        square[k] = radii[k] * radii[k];
        gain[k] = g;
        deltaGain[k] = (amp - g) / block;
      }
      const end = Math.min(i + block, out.length);
      for (let j = i; j < end; j++) {
        phase += pitch / rate;
        if (phase >= 1) phase--;
        const flow =
          phase < open
            ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / open)
            : phase < open + close
              ? Math.cos((0.5 * Math.PI * (phase - open)) / close)
              : 0;
        random = (Math.imul(1664525, random) + 1013904223) >>> 0;
        const hiss = random / 2147483648 - 1,
          air = hiss - noise;
        noise += 0.18 * air;
        const source = ((flow - previous) * rate) / f + air * (0.04 + 0.09 * flow);
        previous = flow;
        let lip = 0;
        for (let k = 0; k < 5; k++) {
          const v = pole[k] * y1[k] - square[k] * y2[k] + source * gain[k];
          y2[k] = y1[k];
          y1[k] = v;
          pole[k] += step[k];
          gain[k] += deltaGain[k];
          lip += v;
        }
        const t = (j - start) / rate,
          rise = Math.min(1, t / (0.12 + singer * 0.025)),
          fall = Math.max(0, 1 - Math.max(0, t - lift) / choirRelease);
        out[j] += lip * rise * fall * fall * (0.32 + singer * 0.012);
      }
    }
  }
  return out;
}
