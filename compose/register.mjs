// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

import {table} from '../track/table.mjs';
import {degreeSemitones, parseKey} from '../track/theory.mjs';
import {instrument} from '../track/catalog.mjs';
import {parseParams, resolveScene} from '../track/parse.mjs';
import {readClip, splitBars} from '../track/clips.mjs';
import {baseOf} from './counterpoint.mjs';
import {joinBars} from './write.mjs';

// Sounding MIDI pitches, including on transposing instruments. These are
// working ranges for the composer. A written score can use another tuning,
// a bass extension, an altissimo note, or the whole keyboard on a sample.
export const compass = table({
  violin:[55,97], viola:[48,86], cello:[36,81], contrabass:[28,62],
  flute:[60,96], oboe:[58,90], clarinet:[50,92], bassoon:[34,75], recorder:[60,91],
  horn:[35,77], trumpet:[52,82], mutetrumpet:[52,82], trombone:[40,74], tuba:[28,58],
  barisax:[36,70], sax:[44,78], altosax:[49,81],
  voice:[48,81], hum:[40,76], choir:[38,86], oohs:[40,86],
  harp:[23,103], celesta:[60,100], glock:[65,101], vibes:[53,89], marimba:[36,96], xylo:[65,100],
  nylon:[40,83], steel:[40,86], clean:[40,86], muted:[40,86], jazzgtr:[40,86],
  ubass:[28,62], fingerbass:[28,67], pickbass:[28,67], slap:[28,67], fretless:[28,67]
});

// Intersect a voice's usual place in the texture with the player's
// range. If they barely meet, give the voice at least one full octave.
export function voiceRange([lo,hi], instrument) {
  const c = compass[instrument];
  if (!c) return [lo,hi];
  const bottom = Math.max(c[0],lo), top = Math.min(c[1],hi);
  if (top-bottom >= 12) return [bottom,top];
  const first = Math.min(c[1]-14,Math.max(c[0],Math.round((lo+hi)/2)-7));
  return [first,first+14];
}

// Preserve an entire phrase when moving to a new player. If neither octave
// fits, change registers in a gap or across a leap, sparing the scalewise
// motion and slurs on either side. Every move preserves the pitch class.
function place(line, low, high) {
  let paths = [null];
  for (const note of line) {
    const next = [];
    for (let k = Math.ceil((low - note.pitch)/12); k <= (high - note.pitch)/12; k++) {
      const pitch = note.pitch + 12*k;
      let cost = Infinity, prev;
      for (const p of paths) {
        let c = Math.abs(k);
        if (p) {
          const leap = Math.abs(pitch - p.pitch);
          const change = p.k !== k;
          const penalty = note.rest ? 4 : note.slur ? 120 : note.bar ? 32 : 48;
          // A full breath gives the player time to resume in the
          // original octave. A slur needs a continuous line.
          const move = note.rest >= .25 ? .5 : penalty + Math.max(0,leap-5) ** 2;
          c += p.cost + (change ? move : 0);
        }
        if (c < cost) { cost = c; prev = p; }
      }
      next.push({note, pitch, k, prev, cost});
    }
    paths = next;
  }
  let p = paths.reduce((a,b) => a.cost <= b.cost ? a : b);
  while (p) {
    p.note.shift = p.k;
    p = p.prev;
  }
}

// Keep the original articulation, nested subdivisions, and written key
// degrees. A pickup or a later key change can still transpose the tune.
export function fitMelody(value, inst, key) {
  const range = compass[inst.split('.')[0]];
  if (!range || !value?.startsWith('K')) return value;
  const base = baseOf(inst,key);
  const {bars} = readClip(value, 'pitched', undefined, true);
  const notes = [];
  let rest = 0, outside = false;
  for (const bar of bars) for (const step of bar) {
    if (step.rest) rest += step.span;
    if (!step.notes) continue;
    // Keep the grips and the octave marks of a written harmony together.
    if (step.notes.length !== 1 || !step.notes[0].degree) return value;
    const note = step.notes[0];
    const pitch = base + degreeSemitones(key.steps,note.degree) + note.alter + 12*note.octave;
    if (pitch < range[0] || pitch > range[1]) outside = true;
    notes.push({pitch, rest, slur:note.glide, bar:step.at === 0, note});
    rest = 0;
  }
  if (!outside) return value;
  place(notes,...range);
  let index = 0;
  return 'K' + joinBars(splitBars(value.slice(1)).map((text,b) => {
    let at = 0, result = '';
    for (const step of bars[b]) if (step.notes) {
      const {note,shift} = notes[index++];
      const begin = text.indexOf(note.written, at);
      const octave = note.octave + shift;
      const sign = octave > 0 ? 'u' : 'd';
      const body = note.written.replace(/[ud]/g,'');
      const token = body.slice(0,-1) + sign.repeat(Math.abs(octave)) + note.degree;
      result += text.slice(at,begin) + (shift ? token : note.written);
      at = begin + note.written.length;
    }
    return result + text.slice(at);
  }));
}

// Choose one register for the whole root line. The last note can
// anticipate the next scene's bass note across a bar line.
function register(inst, center, frames) {
  const [lo,hi] = compass[inst];
  if (frames.has('R')) {
    // The root sits up to nine semitones below the register. Allow
    // extra space for a fifth played on the lowest string.
    const line = frames.get('R');
    const room = line.includes('d5') ? 6 : line.includes('d7') ? 3 : 1;
    return Math.min(hi-14,Math.max(center,lo+9+room));
  }
  // A broken chord on mallets can reach well above the hand.
  // Fingers five and six start the next octave of a triad.
  if (frames.has('V') && instrument(inst).family === 'mallets')
    return Math.max(lo+14,Math.min(center,hi-24));
  return center;
}

// Give the right hand the strings its pattern calls for. Folk patterns
// reach string five, bossa leaves the thumb to a separate part, and a
// three-string chop needs to finish inside a sixteenth-note subdivision.
const rhythmGuitar = table({
  folk:    ['gtr',   'n5.reg55.strum10'],
  celtic:  ['gtr',   'n5.reg55.strum9'],
  bossa:   ['gtr',   'n3.reg63.strum3'],
  reggae:  ['skank', 'n3.reg65.strum6'],
  dub:     ['skank', 'n3.reg65.strum6'],
  disco:   ['clav',  'n3.reg66.strum4'],
  funk:    ['gtr',   'n3.reg65.strum4'],
  citypop: ['gtr',   'n4.reg62.strum6'],
});
function fitGuitar(track, style) {
  const grip = rhythmGuitar[style];
  if (!grip) return;
  // Apply the choice after orchestration. The same chair can hold a
  // clavinet or organ in one arrangement and a muted guitar in another.
  const part = track.parts.find(p => p.id === grip[0]);
  if (!part || !['steel','nylon','clean','jazzgtr','muted','crunch'].includes(part.inst)) return;
  const settings = parseParams('vo=guitar.' + grip[1]);
  part.params = [...part.params.filter(p => !settings.some(s => s.name === p.name)), ...settings];
}

// Work from the original sound of every scene before changing a clip
// another scene inherits. A transposed return can need its own octave.
export function fitPlayers(track, style, {extendable = false} = {}) {
  fitGuitar(track, style);
  const parts = track.parts.filter(part => compass[part.inst]);
  if (!parts.length) return;
  const scenes = track.scenes.map(scene => {
    const fields = resolveScene(track, scene.name);
    const word = k => fields.get(k)?.value;
    const key = word('key');
    return {scene, word, key:key && key !== '.' ? parseKey(key) : track.key};
  });
  for (const {id, inst, params} of parts) {
    const entry = instrument(inst);
    const param = name => params.find(p=>p.name === name)?.args[0];
    const seat = param('frame')?.toUpperCase() ?? entry.frame;
    const octave = Number(param('oct') ?? 0);
    const center = Number(param('reg') ?? entry.center) + 12*octave;
    // A chord reduced to a single bow stroke can place its one voice
    // up to fourteen semitones below the centre of the hand.
    const solo = entry.family === 'bowed' && param('n') === '1' && param('vo') === 'close';
    const hand = solo ? Math.max(center, compass[inst][0] + 14) : center;
    const frames = new Map();
    const registerSoFar = () => register(inst, hand, frames) - 12*octave;
    const clips = scenes.map(({scene,word,key}) => {
      const value = word(id);
      const setting = name => {
        const override = word(id+'.'+name);
        if (override && override !== '.') return override;
      };
      if (value && value !== '.') {
        const frame = /^[KRV]/.test(value) ? value[0] : setting('frame')?.toUpperCase() ?? seat;
        if (frame === 'R' || frame === 'V') frames.set(frame,(frames.get(frame) ?? '')+','+value);
      }
      // A low fifth in a continuation may need more room than the
      // opening line. Move the register where the new figure starts.
      return {scene,key,value,reg:setting('reg'),oct:setting('oct'),placement:extendable ? registerSoFar() : null};
    });
    const reg = clips[0]?.placement ?? registerSoFar();
    if (reg + 12*octave !== center) {
      const setting = params.find(p=>p.name === 'reg');
      if (setting) setting.args = [String(reg)];
      else params.push({name:'reg',args:[String(reg)]});
    }
    for (const clip of clips) {
      const {scene,key,value,placement} = clip;
      if (extendable && !clip.reg) {
        const inherited = clips.find(other => other.scene.name === scene.base)?.placement ?? reg;
        if (placement !== inherited) scene.fields.push({target:id,sub:'reg',value:String(placement)});
      }
      if (!value?.startsWith('K')) continue;
      const pitch = Number(clip.reg ?? placement ?? reg) + 12*Number(clip.oct ?? octave);
      const fit = fitMelody(value,inst+'.reg'+pitch,key);
      if (fit !== value) clip.fit = fit;
    }
    for (const {scene,value,fit} of clips) {
      if (!value) continue;
      const own = scene.fields.find(f=>f.target === id && !f.sub);
      if (own) {
        if (fit) own.value = fit;
      } else {
        const inherited = clips.find(other=>other.scene.name === scene.base)?.fit;
        if (fit !== inherited) scene.fields.push({target:id,sub:null,value:fit ?? value});
      }
    }
  }
}
