// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT


// Count performed attacks per four quarter notes, even in a short bar
// or a compound meter. Count early hits with their intended downbeat.
// A tied chord has no new attacks but still occupies space in the mix.
const roles = ['kick','snare','percussion','bass','chords','melody'];
const percent = n => Math.max(0,Math.min(100,Math.round(n)));

function voice(event, parts) {
  const {role} = parts[event.part];
  if (role === 'drums') {
    if (event.lane === 'k') return 'kick';
    if (['s','c','r','sn'].includes(event.lane)) return 'snare';
    return 'percussion';
  }
  if (role === 'bass' || role === 'melody') return role;
  return 'chords';
}

export function grooveFor(performance, bar) {
  const {parts, events, sections} = performance;
  let start = 0, end = performance.seconds, beats = performance.beats;
  if (bar !== undefined) {
    const section = sections.find(s => bar > s.startBar && bar <= s.startBar + s.bars);
    if (!section || !Number.isInteger(bar)) throw new RangeError('Choose a bar in this track.');
    beats = section.beatsPerBar;
    const duration = beats * 60 / section.tempo;
    start = section.start + (bar - section.startBar - 1) * duration;
    end = start + duration;
  }
  const counts = {kick:0, snare:0, percussion:0, bass:0, chords:0, melody:0};
  let attacks = 0, offbeat = 0, held = 0, until = start;
  for (const event of events) {
    if (event.t >= end) break;
    if (event.t + Math.max(.03,event.d) < start) continue;
    const section = sections[event.section];
    const beat = 60 / section.tempo;
    if (event.t >= start - .03 && event.t < end - .03) {
      counts[voice(event,parts)]++;
      attacks++;
      const at = (event.t - section.start) / beat;
      if (Math.abs(Math.round(at) - at) > .15) offbeat++;
    }
    if (event.d >= beat && parts[event.part].role !== 'drums') {
      const to = Math.min(end,event.t + event.d);
      held += Math.max(0,to - Math.max(event.t,until));
      until = Math.max(until,to);
    }
  }
  for (const role of roles) counts[role] = percent(4 * counts[role] / beats);
  counts.offbeat = percent(100 * offbeat / Math.max(1,attacks));
  counts.held = percent(100 * held / (end - start));
  return counts;
}

// Distances saturate. Losing a kick matters more than dropping the
// twenty-fourth hi-hat. The last two fields are percentages.
const scales = {kick:4, snare:4, percussion:14, bass:7, chords:15, melody:7, offbeat:60, held:100};

export function grooveDistance(a,b) {
  let difference = 0;
  for (const name of Object.keys(scales))
    difference += Math.min(1,Math.abs(a[name]-b[name])/scales[name]);
  return difference / 8;
}

// The brief is portable. Copy only these fields, even when a caller
// supplies a project or song object alongside a mark.
export function checkedMarks(marks, grooves) {
  const bad = () => { throw new RangeError('Use up to eight bar marks from DJ set.'); };
  if (!Array.isArray(marks) || marks.length > 8) bad();
  return Array.from(marks, mark => {
    if (!mark || !['more','less'].includes(mark.preference) ||
        !Number.isSafeInteger(mark.bar) || mark.bar < 1 ||
        !Number.isSafeInteger(mark.track) || mark.track < 1 ||
        (mark.style !== null && (typeof mark.style !== 'string' || !Object.hasOwn(grooves,mark.style)))) bad();
    const {track,bar,style,preference,groove} = mark;
    const saved = {track,bar,style,preference};
    if (groove === undefined) return saved;
    if (!groove || Object.keys(scales).some(name =>
          !Number.isInteger(groove[name]) || groove[name] < 0 || groove[name] > 100)) bad();
    saved.groove = Object.fromEntries(Object.keys(scales).map(name=>[name,groove[name]]));
    return saved;
  });
}

// Older marks carry only the style. A project may have neither a public
// style nor a measured groove. Keep such a mark for the human DJ.
export function preferences(marks, grooves) {
  const choices = [];
  let total = 0;
  for (const mark of checkedMarks(marks,grooves)) {
    const groove = mark.groove ?? grooves[mark.style];
    if (groove === undefined) continue;
    // Decay by mark order, so pausing playback cannot change the result.
    total = .75 * total + 1;
    choices.push({groove, sign:mark.preference==='more' ? 1 : -1});
  }
  const weights = new Map();
  if (total) {
    for (const [style,target] of Object.entries(grooves)) {
      let sum = 0;
      for (const {groove,sign} of choices)
        sum = .75 * sum - sign * grooveDistance(groove,target);
      weights.set(style,sum / total);
    }
  }
  return weights;
}
