// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import test from 'node:test';
import assert from 'node:assert/strict';
import {check} from '../index.mjs';
import {sceneTime, writtenBar} from '../track/pulse.mjs';
import {excerpt, performanceFor, replaceClip} from '../studio/core.mjs';
import {createBrief} from '../studio/project.mjs';
import {writtenPosition} from '../studio/live-score.mjs';
import {timeline} from '../studio/transport.mjs';

const source = 'v19.Breath/tempo=100/meter=3.4/human=0/p:piano.gate100/d:brushes'
  + '/A=chords:C,G,F,C;tempo.rubato:-36_24,18_-12;p:C4D4G4;d.rd:xxx';
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, x + ' differs from ' + y);

test('all players borrow time from one another within each bar and meet on the next downbeat', () => {
  const {warnings, performance: p} = check(source);
  assert.deepEqual(warnings, []);
  const t = timeline(p);
  const edges = [0, .564, 1.224, 1.8, 2.418, 2.988, 3.6];
  for (let i = 0; i < 6; i++) {
    const expected = i % 3 + 1;
    const a = p.events[i * 2], b = p.events[i * 2 + 1];
    close(a.t, edges[i]);
    close(a.d, edges[i + 1] - edges[i]);
    close(a.beat, i);
    close(b.t, a.t);
    assert.equal(b.lane, 'rd');
    assert.equal(writtenPosition(p, a.t).beat, expected);
    assert.equal(t.beatAt(a.t), expected);
    if (expected !== 1) assert.equal(writtenPosition(p, a.t - .0001).beat, expected - 1);
  }
  close(p.seconds, 7.2);
  close(t.starts[3], 5.4);
});

test('an excerpt starts on the selected timing pattern, a clip edit preserves adjoining notes', async () => {
  const scope = {section: 0, part: 'p', start: 1, end: 3};
  const p = performanceFor(source);
  const short = performanceFor(excerpt(source, scope));
  const bars = p.events.filter(e => e.beat >= 3 && e.beat < 9 && e.part === 0);
  for (const [i, note] of bars.entries()) {
    close(short.events[i].t, note.t - 1.8);
    close(short.events[i].d, note.d);
  }
  const brief = await createBrief(source, scope, 'Move the third up an octave');
  assert.deepEqual(brief.beatOffsetsMs, [[0, 18, -12], [0, -36, 24]]);
  const edited = performanceFor(replaceClip(source, {...scope, clip: 'E4D4G4,G3F3D3'}));
  const outside = e => e.beat < 3 || e.beat >= 9 || e.part !== 0;
  assert.deepEqual(edited.events.filter(outside), p.events.filter(outside));
});

test('inherited timing can reset, malformed curves leave the performance on its original grid', () => {
  const issued = source + '/B=A;tempo.rubato:./form=A.B';
  const p = performanceFor(issued);
  close(p.events[26].t, 7.8);
  for (const value of ['999_30', '-101_0', '24', '0_0_0', 'NaN_-3', '9e1_0', '5_12,', '2__3']) {
    const {performance: q, warnings} = check(source.replace('-36_24,18_-12', value));
    assert.match(warnings.join(' '), /tempo\.rubato/);
    close(q.events[2].t, .6);
  }
});

test('beats stay ordered and the playhead follows them with extreme swing and compound meters', () => {
  for (const [count, unit, bpm] of [[3,4,120], [6,8,150], [7,16,300], [5,2,42], [24,16,60]]) {
    const ms = Math.floor(Math.min(120, 40000 / (bpm * unit)));
    const row = Array.from({length: count - 1}, (_, i) => (i % 2 ? -ms : ms)).join('_');
    const score = 'v19.Sway/tempo=' + bpm + '/meter=' + count + '.' + unit + '/swing=80/human=0/d:brushes'
      + '/A=bars:3;tempo.rubato:' + row + ';d.rd:' + 'x'.repeat(count * 2);
    const p = performanceFor(score);
    assert.equal(p.events.length, count * 6);
    for (const [i, note] of p.events.entries()) {
      if (i) assert.ok(note.t > p.events[i - 1].t);
      const position = writtenPosition(p, note.t);
      close(position.bar + position.phase, i / (2 * count));
    }
  }
});

test('a final unpaired subdivision meets the next meter without reversing the last attack', () => {
  for (const grid of ['swing', 'shuffle']) for (const bars of [1, 2, 3, 4]) {
    const score = 'v19.S/tempo=120/' + grid + '=80/human=0/p:piano/A=chords:C;bars.meter:7.16;bars:' + bars
      + ';p:C4D4E4F4G4A4B4/B=chords:G;p:G3';
    const {performance: p, warnings} = check(score);
    assert.deepEqual(warnings, []);
    const [a, b] = p.sections;
    close(sceneTime(a.beatsPerBar * bars, a, p.track), b.start);
    assert.equal(p.events.at(-1).pitch, 55);
    for (const [i, note] of p.events.slice(0, -1).entries()) {
      assert.ok(note.t < b.start);
      const position = writtenBar(note.t, a, p.track);
      close(position.bar + position.phase, i / 7);
    }
    // Preserve the continuous pair across the interior bar line.
    if (grid === 'swing' && bars > 1) close(sceneTime(1.75, a, p.track), .95);
  }
});
