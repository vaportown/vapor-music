// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// One damper rail serves the whole piano. Times are in quarter notes, in
// the same coordinate system as the key strikes; depth is MIDI CC64 (0–127).
export function pedalMarks(bar, keys) {
  if (!keys.length) return [];
  const first = Math.min(...keys.map((n) => n.at));
  const open = bar.layer === 'Afterglow' || bar.layer === 'Bridge' || bar.layer === 'Overlap';
  const blocked = keys[0].technique === 'blocked';
  if (blocked && !open) return [];
  const depth = open ? 112 : bar.rhythm.restraint || bar.articulation.space === 'room' ? 80 : 68;
  const end = Math.min(bar.beats - 0.045, first + bar.beats * (open ? 0.97 : 0.64));
  // Catch a rolled chord just after the attack. Clear any leaning tone at its
  // resolution, then catch the consonance while the fingers still hold it.
  const resolved = keys.find((n) => n.technique === 'resolution');
  const down = Math.min(first + 0.09, end);
  const marks = [];
  if (resolved && resolved.at > down + 0.14 && resolved.at + 0.09 < end) {
    marks.push([down, 68], [resolved.at - 0.035, 0], [resolved.at + 0.055, depth]);
  } else if (end > down) marks.push([down, depth]);
  if (marks.length) marks.push([end, 0]);
  return marks;
}

export function depthAt(marks, beat) {
  return marks.findLast(([at]) => at <= beat + 1e-8)?.[1] ?? 0;
}

export function markPianoKeys(keys, marks) {
  for (const n of keys) {
    const off = n.at + n.length;
    const depth = depthAt(marks, off);
    const lift = depth ? marks.find(([at, to]) => at > off && to === 0)?.[0] : off;
    n.pedalDepth = depth;
    n.ringBeats = Math.max(0, (lift ?? off) - off);
    n.pedal = depth >= 64;
  }
}

export function pedalName(depth) {
  return depth >= 100 ? 'Open pedal' : depth >= 64 ? 'Half pedal' : 'Dampers down';
}

export function heldLevel(depth, secondsAfterKeyUp) {
  if (!depth || depth >= 100 || secondsAfterKeyUp <= 0) return 1;
  return Math.exp(-(1 - depth / 127) * 2.4 * secondsAfterKeyUp);
}

// The bridge drives three chromatic octaves of sympathetic strings. Q sets
// the time for each mode to lose 60 dB. Releasing the foot damps vibrations
// already in the bank as well as closing its input, so an old chord cannot
// reappear when the next one is pedalled.
export function pianoStringBank(ctx, destination) {
  const input = ctx.createGain(),
    output = ctx.createGain();
  input.gain.value = 0;
  output.gain.value = 0.34;
  output.connect(destination);
  const modes = [];
  for (let pitch = 48; pitch < 84; pitch++) {
    const f = 440 * 2 ** ((pitch - 69) / 12);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = f;
    filter.Q.value = (Math.PI * f * 0.052) / Math.log(1000);
    input.connect(filter).connect(output);
    modes.push({filter, f});
  }
  return {
    input,
    schedule(marks, start, seconds) {
      for (const [beat, depth] of marks) {
        const time = start + beat * seconds;
        const travel = depth / 127;
        input.gain.setTargetAtTime(travel, time, 0.012);
        for (const {filter, f} of modes) {
          const decay = 0.052 + travel ** 2 * (1.8 - 0.0004 * f);
          filter.Q.setTargetAtTime((Math.PI * f * decay) / Math.log(1000), time, 0.012);
        }
      }
    },
    disconnect() {
      input.disconnect();
      for (const {filter} of modes) filter.disconnect();
      output.disconnect();
    }
  };
}
