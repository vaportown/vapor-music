// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// A bandwidth-limited send goes through oppositely modulated delay lines.
// The dry oscillator keeps the centre intact, especially below the chord.
export function polyChorus(ctx, destination, pan, start, after) {
  const input = ctx.createBiquadFilter(), air = ctx.createBiquadFilter(), motion = ctx.createOscillator();
  input.type = 'highpass'; input.frequency.value = 270; input.Q.value = .65;
  air.type = 'lowpass'; air.frequency.value = 3900; air.Q.value = .64;
  input.connect(air); motion.frequency.value = .43;
  const nodes = [input, air, motion];
  for (const side of [-1, 1]) {
    const line = ctx.createDelay(.04), depth = ctx.createGain(), wet = ctx.createGain();
    line.delayTime.value = side < 0 ? .0127 : .0183;
    depth.gain.value = side < 0 ? .00255 : -.00218;
    wet.gain.value = .215;
    motion.connect(depth).connect(line.delayTime);
    air.connect(line).connect(wet);
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, side * .78 + pan * .31));
      wet.connect(panner).connect(destination); nodes.push(panner);
    } else wet.connect(destination);
    nodes.push(line, depth, wet);
  }
  let ended = false;
  const chorus = {input, until: start,
    extend(end) { chorus.until = Math.max(chorus.until, end + .4); motion.stop(chorus.until); },
    close() {
      if (ended) return;
      ended = true; motion.onended = null; motion.stop();
      for (const node of nodes) node.disconnect();
      after(chorus);
    }};
  motion.onended = () => chorus.close();
  motion.start(start);
  return chorus;
}
