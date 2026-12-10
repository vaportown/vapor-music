// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Six courses, low to high. A fret is a semitone above its actual open string.
// Attacks closer than this many quarter notes form one physical gesture.
export const pickWindow = 0.07;
export const tunings = {
  'open-b': {name: 'Open B', strings: [35, 42, 47, 54, 59, 63], label: 'B F♯ B F♯ B D♯'},
  dadgad: {name: 'DADGAD', strings: [38, 45, 50, 55, 57, 62], label: 'D A D G A D'},
  'open-g': {name: 'Open G', strings: [38, 43, 50, 55, 59, 62], label: 'D G D G B D'}
};
export function movementTuning(m, choice) {
  if (Object.hasOwn(tunings, choice)) return choice;
  // Reward drones shared with the home triad. A movement keeps its tuning
  // through modulations, so two keys on the same instrument feel different.
  const names = Object.keys(tunings),
    weights = [4, 0, 0, 0, 0, 1, 0, 3, 0, 0, 0, 0];
  weights[m.key.minor ? 3 : 4] = 2;
  const affinity = (id) => tunings[id].strings.reduce((n, p) => n + weights[(p - m.key.pc + 12) % 12], 0);
  const start = m.weave % names.length;
  return names
    .slice(start)
    .concat(names.slice(0, start))
    .reduce((a, b) => (affinity(b) > affinity(a) ? b : a));
}
const layouts = new Map();
function positions(tuning, span = 4) {
  const key = tuning + '/' + span;
  if (layouts.has(key)) return layouts.get(key);
  const options = [];
  for (let pos = 1; pos <= 12; pos++) {
    const byClass = Array.from({length: 12}, () => []);
    for (const [course, open] of tunings[tuning].strings.entries()) {
      for (const fret of [0, ...Array.from({length: span}, (_, n) => pos + n)].filter((n) => n <= 15)) {
        const pitch = open + fret;
        byClass[pitch % 12].push({pitch, course, fret});
      }
    }
    options.push(byClass);
  }
  layouts.set(key, options);
  return options;
}
// Near-simultaneous attacks must use distinct courses. Solve the whole small
// chord together so an upper pick cannot occupy a following fixed open pedal.
function place(group, options, previous, continuous) {
  let best,
    least = Infinity;
  function next(index, cost, mask, picks) {
    if (index === group.length) {
      if (cost < least) {
        least = cost;
        best = picks.slice();
      }
      return;
    }
    const event = group[index],
      last = picks.at(-1) ?? previous;
    for (const candidate of options[event.pitch % 12]) {
      const bit = 1 << candidate.course;
      const occupied =
        continuous && mask & bit
          ? picks.some((p, i) => p.course === candidate.course && event.at - group[i].at < pickWindow)
          : !!(mask & bit);
      if (
        occupied ||
        (event.reservedCourses ?? 0) & bit ||
        (event.openCourse !== undefined && (event.openCourse !== candidate.course || candidate.fret !== 0))
      )
        continue;
      const distance =
        Math.abs(candidate.pitch - event.pitch) +
        (candidate.fret ? 1.3 : -3.6) +
        (last?.course === candidate.course ? 2 : 0) +
        (event.resolve && last ? Math.abs(candidate.pitch - last.pitch - 1) * 12 : 0);
      picks.push(candidate);
      next(index + 1, cost + distance, mask | bit, picks);
      picks.pop();
    }
  }
  next(0, 0, 0, []);
  return best && {cost: least, picks: best};
}
function fit(groups, tuning, previous, span = 4, continuous = false) {
  let best,
    bestCost = Infinity;
  for (const [index, options] of positions(tuning, span).entries()) {
    const position = index + 1,
      picks = [];
    let cost = Math.abs(previous - position) * 1.35 + position * 0.21;
    for (const group of groups) {
      const chord = place(group, options, picks.at(-1), continuous);
      if (!chord) {
        cost = Infinity;
        break;
      }
      cost += chord.cost;
      picks.push(...chord.picks);
    }
    if (cost < bestCost) {
      best = {position, picks};
      bestCost = cost;
    }
  }
  return best;
}
export function fingerFigure(figure, tuning, previous = 3, continuous = false) {
  const groups = [];
  for (const event of figure) {
    const group = groups.at(-1);
    if (group && event.at - (continuous ? group.at(-1).at : group[0].at) < pickWindow) group.push(event);
    else groups.push([event]);
  }
  const stable = fit(groups, tuning, previous, 4, continuous);
  if (stable) return stable;
  // Reposition between attacks if a chromatic turn cannot fit one grip. An
  // unusually wide double stop can extend the grip with both courses reserved.
  const picks = [];
  let position = previous;
  for (const group of groups) {
    let grip = fit([group], tuning, position, 4, continuous);
    for (let span = 5; !grip && span <= 15; span++) grip = fit([group], tuning, position, span, continuous);
    if (!grip) throw Error('Unplayable string chord');
    picks.push(...grip.picks);
    position = grip.position;
  }
  return {position, picks};
}
