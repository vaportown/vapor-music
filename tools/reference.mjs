// Copyright (c) 2026 XTE Industries LLC
// SPDX-License-Identifier: MIT

// Writes docs/reference.md from the code, so the reference cannot drift from the language.
//   node tools/reference.mjs          write the file
//   node tools/reference.mjs --check  exit 1 if the file is out of date
import {readFileSync, writeFileSync} from 'node:fs';
import {instruments, families, lanes, kitIdioms, clipIdioms, transitionWords, performWords, theory} from '../track/index.mjs';
import {insertOrder, spaces, shapers, shaperChanges} from '../audio/index.mjs';
import {limits} from '../track/perform.mjs';
import {styles} from '../compose/index.mjs';

const familyAbout = {
  keys: 'Struck and blown keyboards. Read chords: `x` plays the voiced chord.',
  mallets: 'Struck bars and bells. They ring by themselves; read melodies in the key.',
  plucked: 'Guitars, harps, and other plucked strings. Read chords; `D` and `U` strum.',
  bass: 'Everything that holds the bottom. Digits are degrees above the chord root.',
  bowed: 'Solo strings and sections. Sustained; read melodies in the key.',
  brass: 'Lip-blown horns. Read melodies in the key.',
  winds: 'Reeds, flutes, and whistles. Read melodies in the key.',
  voice: 'Sung and synthesized voices. `vowel=` chooses what they sing.',
  lead: 'Monophonic synth voices for melodies and riffs.',
  pad: 'Sustained synth beds. Read chords.',
  pluck: 'Short synth notes for arpeggios and sequences. Digits pick notes of the voiced chord.',
  drums: 'Kits. Written as lanes of steps, or `~idiom`.',
  field: 'Recorded-world textures that loop quietly: `air:rain` then `air:x` in a scene.'
};
// How an instrument reads a clip's digits. The reference and the skill both print it from here, so neither can say a section reads melodies when it reads chords.
const reading = i => i.kind === 'kit' ? 'lanes' : i.kind === 'field' ? 'texture' : {V: 'chords', R: 'bass', K: 'melody'}[i.frame];
const oxfordAbout = s => s.replace('dense and smooth', 'dense, and smooth');
const out = [];
const table = (head, rows) => { out.push('| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.join(' | ') + ' |'), ''); };

out.push('# Vapor Music reference', '', 'Generated from the code by `node tools/reference.mjs`. For how the pieces fit together read [language.md](language.md); for how to write well read [composing.md](composing.md).', '');
out.push(`## Instruments (${instruments.length})`, '');
for (const family of families) {
  const list = instruments.filter(i => i.family === family);
  out.push(`### ${family}`, '', familyAbout[family], '');
  table(['id', 'instrument', 'digits are'], list.map(i => ['`' + i.id + '`', i.name, {chords: 'notes of the chord', bass: 'degrees above the chord root', melody: 'degrees of the key', lanes: 'loudness of a hit', texture: 'None'}[reading(i)]]));
}
out.push('## Drum lanes', '', 'A kit part is written lane by lane: `drums.k:x---x---x---x---`. Step characters: `x` hit, `X` accent, `o` ghost, `1`–`9` exact loudness, `r` double, `t` triple, `f` flam, `-` or `.` nothing.', '');
table(['lane', 'sound'], Object.entries(lanes).map(([id, l]) => ['`' + id + '`', l.name]));
out.push('## Effects on a part', '', 'Written after the instrument: `keys:epiano.cho30.rev25`. They are applied in this order whatever order they are written in. A value can sweep across a scene: `pad.lp:400~9000`.', '');
table(['word', 'value', 'what it does'], insertOrder.map(e => ['`' + e.name + '`', e.args, e.about]));
out.push('## Sound design on a part', '', 'These reshape the instrument itself: `lead:saw.cut900.res40.atk80`.', '');
table(['word', 'what it sets'], Object.entries(shapers).map(([name, s]) => ['`' + name + '`', s.about]));
{
  // Found by listening: each word is tried on each instrument, and the ones that change its sound are listed.
  const groups = new Map();
  for (const i of instruments) {
    const words = Object.keys(shapers).filter(word => shaperChanges(i.id, word)).map(w => '`' + w + '`').join(' ') || 'none';
    groups.set(words, [...(groups.get(words) ?? []), '`' + i.id + '`']);
  }
  out.push('Not every instrument has every control: a synth voice has a filter to open, a piano does not. The effects `lp`, `hp`, `cho`, and `wow` work on anything, and the check names a word that does nothing where it is written.', '');
  table(['instruments', 'the words that change them'], [...groups].sort((a, b) => b[0].length - a[0].length).map(([words, list]) => [list.join(' '), words]));
}
out.push('## Performance on a part', '');
table(['word', 'what it sets'], Object.entries(performWords).map(([name, about]) => ['`' + name + '`', about]));
out.push('## Spaces', '', '`space=hall` sets the room every part sends to with `rev`. Adjust it: `space=hall.decay40.damp60` (`size` 0–120, `decay` tenths of a second, `damp` 0–98, `pre` ms, `mod` 0–100, `shim` 0–100 octave shimmer, `lo` Hz).', '');
table(['space', 'character'], Object.entries(spaces).map(([name, s]) => ['`' + name + '`', oxfordAbout(s.about)]));
out.push('## Transitions', '', 'A scene ends the way its `into:` says. Combine with dots: `into:build.drop`.', '');
table(['word', 'what happens'], Object.entries(transitionWords).map(([name, about]) => ['`' + name + '`', about]));
out.push('## Drum idioms', '', '`drums:~house` writes a whole kit pattern. Add or replace single lanes after it: `drums:~house;drums.sh:x-x-x-x-x-x-x-x-`.', '');
table(['idiom', 'lanes'], Object.entries(kitIdioms).map(([name, l]) => ['`~' + name + '`', Object.entries(l).map(([id, steps]) => '`' + id + ':' + steps + '`').join(' ')]));
out.push('## Part idioms', '', 'A named figure that follows the chords. Each adapts to what the part reads (chord notes, root degrees, or key degrees).', '');
table(['idiom', 'written out'], Object.entries(clipIdioms).map(([name, frames]) => ['`~' + name + '`', Object.entries(frames).map(([frame, clip]) => '`' + frame + clip + '`').join(' ')]));
out.push('## Limits', '', `A score plays for at most ${limits.seconds / 60} minutes and ${limits.notes.toLocaleString('en')} notes, a form names at most ${limits.scenes.toLocaleString('en')} scenes, and one note is held for at most ${limits.held} seconds. Past a limit the piece is cut there and the check says so.`, '');
out.push('## Scales', '', '`key=D.dor`. A bare letter is major, `m` is minor: `key=F`, `key=Cm`.', '', Object.keys(theory.scales).map(s => '`' + s + '`').join(' '), '');
out.push('## Styles the composer knows', '', '`vapor-music new --style club --with jazz` crosses two.', '');
table(['style', 'what it is'], Object.entries(styles).map(([id, s]) => ['`' + id + '`', s.about]));

// The same palette, compactly, inside the composing skill.
const palette = [];
palette.push('**Instruments** (family: how they read digits, then ids)', '');
for (const family of families) {
  const list = instruments.filter(i => i.family === family), kinds = [...new Set(list.map(reading))];
  palette.push('- ' + family + ': ' + kinds.map(kind => kind + ' ' + list.filter(i => reading(i) === kind).map(i => '`' + i.id + '`').join(' ')).join('; '));
}
palette.push('', '**Effects on a part** (number after the word): ' + insertOrder.map(e => '`' + e.name + '`').join(' ')
  + '. The common ones: `lp`/`hp` filter Hz, `drive`, `crush`, `cho` chorus, `pha` phaser, `trem`, `duck` (pump with the kick), `pan` -100..100, `vol` dB, and the sends `rev` (room), `dly` (echo), `grain` (cloud).');
palette.push('', '**Sound design** (synth leads, basses, pads, and plucks have all of these; other instruments fewer, and the check says which): ' + Object.keys(shapers).map(n => '`' + n + '`').join(' ') + '. **Playing**: ' + Object.keys(performWords).map(n => '`' + n + '`').join(' ') + ' (`oct1` up an octave, `vo=` ' + theory.voicingStyles.join(' ') + ').');
palette.push('', '**Rooms** (`space=`): ' + Object.entries(spaces).map(([n, sp]) => '`' + n + '` ' + oxfordAbout(sp.about.split(';')[0])).join('; ') + '.');
palette.push('', '**Scene endings** (`into:`): ' + Object.entries(transitionWords).map(([n, about]) => '`' + n + '` ' + about.split(';')[0]).join('; ') + '.');
palette.push('', '**Drum lanes**: ' + Object.entries(lanes).filter(([id]) => !['rise', 'fall', 'imp', 'rev', 'nz'].includes(id)).map(([id, l]) => '`' + id + '` ' + l.name.toLowerCase()).join(', ') + '.');
palette.push('', '**Drum idioms**: ' + Object.keys(kitIdioms).map(n => '`~' + n + '`').join(' '));
palette.push('', '**Part idioms** (they follow the chords): ' + Object.keys(clipIdioms).map(n => '`~' + n + '`').join(' '));
palette.push('', '**Scales**: ' + Object.keys(theory.scales).map(n => '`' + n + '`').join(' ') + ' (`key=D.dor`; bare `D` is major, `Dm` minor).');
const skillPath = new URL('../skill/SKILL.md', import.meta.url), skill = readFileSync(skillPath, 'utf8');
const start = skill.indexOf('<!-- palette:start -->'), end = skill.indexOf('<!-- palette:end -->');
if (start < 0 || end < 0) throw new Error('skill/SKILL.md has lost its palette markers');
const skillText = skill.slice(0, start) + '<!-- palette:start -->\n' + palette.join('\n') + '\n' + skill.slice(end);

const text = out.join('\n'), path = new URL('../docs/reference.md', import.meta.url);
if (process.argv.includes('--check')) {
  let current = '';
  try { current = readFileSync(path, 'utf8'); } catch { /* missing */ }
  if (current !== text || skill !== skillText) { console.error('docs/reference.md or skill/SKILL.md is out of date; run node tools/reference.mjs'); process.exit(1); }
} else { writeFileSync(path, text); writeFileSync(skillPath, skillText); console.log('Wrote docs/reference.md (' + text.length + ' characters) and the palette in skill/SKILL.md (' + skillText.length + ' characters)'); }
