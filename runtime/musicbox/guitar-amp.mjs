// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// An original stereo reverse-gated room. Early reflections rise toward a
// hard gate and a short, damped tail. The excitation always plays forwards.
export function reverseRoom(ctx) {
  const rate = ctx.sampleRate, duration = .48;
  const impulse = ctx.createBuffer(2, Math.ceil(rate * duration), rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let seed = 184759 + channel * 2971;
    const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    // Sparse, filtered reflections cost one small convolution per active
    // guitar part. A common envelope keeps the stereo image centred.
    const interval = rate / 1700, apex = .236 + channel * .016;
    for (let i = rate * .016; i + interval < data.length; i += interval) {
      const pos = Math.floor(i + random() * interval), t = pos / rate;
      const envelope = t < apex ? (t / apex) ** 1.65 : Math.exp(-(t - apex) / .044);
      data[pos] = (random() < .5 ? -1 : 1) * (.6 + .4 * random()) * envelope;
    }
    let low = 0, dc = 0, energy = 0;
    const lp = 1 - Math.exp(-2 * Math.PI * 3150 / rate), hp = 1 - Math.exp(-2 * Math.PI * 210 / rate);
    for (let i = 0; i < data.length; i++) {
      low += lp * (data[i] - low);
      dc += hp * (low - dc);
      data[i] = low - dc;
      energy += data[i] ** 2;
    }
    const scale = .59 / Math.sqrt(energy);
    for (let i = 0; i < data.length; i++) data[i] *= scale;
  }
  return impulse;
}

function transfer(input, driven) {
  if (!driven) return .42 * Math.tanh(2.6 * input);
  // The asymmetric first transistor and harder second clipping stage
  // respond to the SUM of the currently ringing strings at this pickup.
  const first = Math.tanh(18 * input + .18) - Math.tanh(.18);
  return .105 * Math.tanh(2.05 * first) + .10 * input;
}
const curves = [false, true].map(driven =>
  Float32Array.from({length: 4097}, (_, i) => transfer(i / 2048 - 1, driven)));

// The atmospheric guitar has one clean, band-limited pickup. A quiet direct
// image and a stereo swell share it with the written room and tempo taps.
// Every path scales linearly with the performance fader, including the tail.
export function atmosphericGuitar(ctx, destination, impulse) {
  const direct = ctx.createGain(), bloom = ctx.createConvolver(), wet = ctx.createGain();
  direct.gain.value = .43;
  direct.connect(destination);
  bloom.normalize = false;
  bloom.buffer = impulse;
  wet.gain.value = .72;
  bloom.connect(wet).connect(destination);
  return {
    pickup(source, nodes) {
      const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
      low.type = 'highpass'; low.frequency.value = 142; low.Q.value = .65;
      high.type = 'lowpass'; high.frequency.value = 2300; high.Q.value = .62;
      source.connect(low).connect(high);
      high.connect(direct);
      high.connect(bloom);
      nodes.push(low, high);
      return high;
    },
    close() {
      direct.disconnect(); bloom.disconnect(); wet.disconnect();
    }
  };
}

export function guitarAmp(ctx, destination, impulse) {
  const nodes = [];
  const keep = node => (nodes.push(node), node);
  const gain = (level, to) => {
    const n = keep(ctx.createGain()); n.gain.value = level;
    if (to) n.connect(to);
    return n;
  };
  function eq(type, frequency, q, to) {
    const n = keep(ctx.createBiquadFilter());
    n.type = type; n.frequency.value = frequency; n.Q.value = q; n.connect(to);
    return n;
  }
  const cabOut = gain(.85), cone = eq('lowpass', 4450, .69, cabOut);
  const presence = eq('peaking', 1720, .82, cone); presence.gain.value = 1.9;
  const cabinet = eq('highpass', 99, .83, presence);
  const dry = gain(.78, destination); cabOut.connect(dry);
  const reverse = keep(ctx.createConvolver());
  reverse.normalize = false; reverse.buffer = impulse;
  reverse.connect(gain(.51, destination)); cabOut.connect(reverse);
  // Two short, oppositely moving delay taps make a chorus. The direct
  // cabinet stays in phase at centre; a long chord moves at the edges.
  const stereo = keep(ctx.createChannelMerger(2));
  stereo.connect(gain(.24, destination));
  const motor = keep(ctx.createOscillator());
  motor.frequency.value = .61; motor.start();
  for (let side = 0; side < 2; side++) {
    const delay = keep(ctx.createDelay(.06));
    delay.delayTime.value = side ? .0261 : .0173;
    const depth = gain(side ? -.00175 : .0014);
    motor.connect(depth); depth.connect(delay.delayTime);
    cabOut.connect(delay); delay.connect(stereo, 0, side);
  }
  const inputs = curves.map((curve, i) => {
    const pedal = keep(ctx.createWaveShaper());
    pedal.curve = curve; pedal.oversample = '2x'; pedal.connect(cabinet);
    const tone = eq('lowpass', i ? 2890 : 5990, .7, pedal);
    return eq('highpass', i ? 170 : 95, .68, tone);
  });
  return {
    swell: inputs[0], fuzz: inputs[1],
    close() {
      motor.stop();
      for (const n of nodes) n.disconnect();
    }
  };
}
