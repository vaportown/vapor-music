# The score language

A Vapor Music score is URL-safe ASCII text that fits in a link. Open the URL and it plays.

```
https://vapor.town/music/v19.First-Light/tempo=118/key=Am/drums:k909/bass:sub/keys:epiano/A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs
```

Everything after `/music/` is the score. It is a list of lines separated by `/`. There are four kinds of line, told apart by how they begin:

| Line | Example | Meaning |
|---|---|---|
| version and title | `v19.First-Light` | always first; words of the title are joined with `-` |
| setting | `tempo=118` | lowercase name, `=`, value |
| part | `keys:epiano.cho30` | lowercase name, `:`, an instrument, then optional words |
| scene | `A=chords:Am,F;keys:x-x-` | capitalized name, `=`, fields separated by `;` |

Use letters, digits, and `- . _ ~ , ; : = + / *` in a URL. Write sharps with `s` (`Fs`, `Cs7`) to keep the browser from treating `#` as a fragment.

Run `vapor-music check "<url>"` to catch unknown words, parts, and syllables. A malformed score or a tempo outside the supported range can stop parsing. Use `vapor-music inspect "<url>"` for source locations.

## Settings

| Setting | Example | Meaning | Default |
|---|---|---|---|
| `tempo` | `tempo=96` | beats a minute, 20–300 | 100 |
| `key` | `key=Eb`, `key=Cm`, `key=D.dor` | tonic and scale; see the scale list in the [reference](reference.md) | C major |
| `meter` | `meter=3.4`, `meter=6.8` | beats in a bar, then the note that gets the beat | 4.4 |
| `swing` | `swing=62` | how late the off-beat eighth falls, 50–80: 50 straight, 67 triplet | 50 |
| `shuffle` | `shuffle=58` | the same for sixteenths, in place of `swing`: a score has one or the other | 50 |
| `human` | `human=20` | looseness of timing and touch, 0–100 | 12 |
| `seed` | `seed=7` | varies the performance's small choices | 1 |
| `space` | `space=plate`, `space=hall.decay40` | the room parts send to with `rev` | hall |
| `echo` | `echo=8d.fb45` | the delay parts send to with `dly`: a note length (`4 8 8d 8t 16`), then `fb` feedback, `tone`, `ping` (ping-pong), `wow` | 8d.fb42 |
| `cloud` | `cloud=size140.dens55` | the granular cloud parts send to with `grain`: `size` ms, `dens`, `scatter`, `pitch` semitones, `fb`, `spread` | None |
| `master` | `master=glue40.pump55.recover135` | whole-mix processing with `glue`, `sat`, `air`, `low`, `wide`, `tape`, `ceil`, `gain`, `pump`, and `recover` | glue35.sat12 |
| `form` | `form=Intro.A.A.B.A` | the order scenes play in | each scene once, in the order written |
| `auto` | `auto=off` | whether a player may keep composing past the end | on |
| `by` | `by=Ada` | who wrote it | None |

### Duck the mix on each kick

`master=pump55.recover135` lets the first 8 ms of each kick through, then dips the whole stereo mix, including the kick body, echo, and room. `pump` sets the depth from 0 to 100. It defaults to 0. `recover` sets the time from the kick to full level in milliseconds (45–1600). Omit it for 0.72 beats at the scene tempo.

The kick lane triggers the dip, so a missing kick leaves a gap in the pumping. Use `pad:prism.duck35` to duck one part, or `pad:prism.duck35_4` for a quarter-note pulse even when the drums rest. Master settings last for the track. See [master ranges and defaults](reference.md#master-bus).

## Parts

A part is one player: a name you choose, and the instrument it plays.

```
bass:fingerbass
keys:epiano.cho30.rev25
lead:saw.cut900.res40.oct1.vol-3
```

Begin a part name with a lowercase letter and follow it with letters and digits. Short names (`drums`, `bass`, `keys`, `arp`, `pad`, `lead`) keep a score small. The [reference](reference.md) lists 126 instruments in 13 families.

Words after the instrument are separated by dots. A word is a name with a number (`cho30`, `vol-3`), with two numbers joined by `_` (`lp800_40`: cutoff, then resonance), or with a value after `=` (`vowel=ai`). There are three kinds, and the reference lists each:

- **Effects** (`lp hp drive crush cho pha trem duck pan rev dly grain` …) process the part's sound. They are applied in one fixed order, so the order they are written in does not matter. `rev`, `dly`, and `grain` are sends to the shared room, echo, and cloud.
- **Sound design** (`cut res atk dec sus rel det uni sub vib port bend formant flip vowel`) reshapes the instrument. The [reference](reference.md#sound-design-on-a-part) lists which controls work on each instrument.
- **Performance** (`vel oct reg gate vo n strum lag frame human words`) changes how the part plays.

Balance is automatic. Each part is set to a level that suits its role (drums, bass, melody, chords, arpeggio, texture), however many notes it plays, and the whole mix is brought to one playback loudness. Move a part with `vol` (decibels) only when you want it out of its usual place.

### Interlock two parts

[Play Exchange](https://vapor.town/music/v19.Exchange/tempo=168/key=Fm/human=0/auto=off/d:kimpact/l:glasspluck.pan-40.lift25/r:pluck.pan40.warp60/A=chords:i,bVI;d:~digicore;l:~relay;r:~reply/B=A;l:~coil;r:~spring;r.disp:80_250~1100;into:cut) to hear alternating plucks. `l:~relay;r:~reply` divides a two-bar figure between the left and right parts. `l:~coil;r:~spring` fills every sixteenth. Both pairs follow the chord changes.

Set `human=0` for exact timing across the score. Set `drums:kimpact.human0` or `r.human:0` to tighten one part or scene. Swing, shuffle, and deliberate `lag` offsets continue to apply.

An edit can change how many notes play before the next bar. A scene field such as `lead.timing:5.4` resumes the original timing and touch at bar 5 of that scene, after four attacks. A kit uses a separate count for each lane, as in `drums.timing:k.3.8_s.3.4`. List marks in increasing bar order within each lane. The first number is a bar from 2 through 256. The second counts attacks from 0 through 120,000. The editor writes these marks when a shorter or longer phrase would move later notes.

Use `p` on the destination in `K1-p5-pu1-p1-` to glide from the preceding pitch. `port85` sets the glide time in milliseconds. On analog synth patches such as `fuse`, `shard`, `filament`, and `prism`, `bend-2` drops the pitch two semitones over the second half of each note. `warp55` adds phase modulation that fades as the note rings.

### Shape the attack and tail

| Setting | What to listen for |
|---|---|
| `snare.ring:55_317` | A sine oscillator at 317 Hz adds metallic sidebands. The first number sets the mix. |
| `gtr.swell:81` | Reverse reverb rises over about 300 ms before the drive stage. Try `clean.swell81.drive61` opposite a dry guitar. |
| `lead.fold:15~67` | The loudest peaks fold back on themselves as the scene progresses. |
| `pluck.disp:90_240~1200` | An all-pass cascade delays a narrow band of the attack. The centre rises from 240 to 1,200 Hz. |
| `pad.lift:35` | Three bands of compression raise quiet details and reduce the loudest peaks. |

These effects accept a first value of 0 to 100. Set it to 0 to bypass the effect. The browser synthesizes every part locally. For compatibility, `emma` plays a sine guide. Its `words=` labels travel with the score and the MIDI export. Only the Node.js renderer accepts a local bank.

## Scenes

A scene is a few bars of music: what the chords are and what each part plays.

```
A=chords:Am9,Fmaj7,C,G;drums:~house;bass:1-------,1-----5-;keys:.x-.x-.x
```

The fields of a scene:

| Field | Example | Meaning |
|---|---|---|
| `chords` | `chords:Am9,Fmaj7,C,G` | one chord a bar; this also sets how many bars the scene has |
| a part's name | `keys:.x-.x-.x` | what that part plays (a *clip*); a part not named is silent |
| `part.lane` | `drums.k:x---x---x---x---` | one lane of a drum kit |
| `part.word` | `pad.lp:400~9000` | Override a part setting in this scene. An effect sweep such as `strings.vol:-12~0` spans the scene. On the part declaration it spans the whole piece. |
| `bars` | `bars:8` | play the scene's chords and clips round until it has lasted this many whole bars, 1–256 |
| `key` | `key:Fm` | this scene's key; scenes built on it keep it, and `key:.` returns to the track's |
| `tempo` | `tempo:140` | this scene's tempo, in the same way |
| `energy` | `energy:60` | how hard everyone plays, percent |
| `into` | `into:fill` | End the scene with `crash fill build rise drop stop fall fade chop brake cut`. Join several with dots. |

**Inheritance.** A scene can begin with the name of an earlier scene and then say only what differs:

```
A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs
B=A;chords:Dm9,G13,Cmaj9,Cmaj9;lead:K5-3-2-1-
Break=A;drums:.;bass:.;pad.lp:500~8000
```

`B` is `A` with other chords and a lead on top. `Break` is `A` without drums and bass (a clip of `.` is silence). This is what keeps a long piece short to write.

### Edit the final beat

These endings process stereo audio after the shared effects. They keep the next downbeat in place and leave the note events in a MIDI export unchanged.

| Field | What you hear |
|---|---|
| `into:chop6` | Repeat the first sixth of the final beat six times. `chop` defaults to four slices and accepts 2–32. |
| `into:brake` | Slow the mix to a stop over the final beat. |
| `into:cut` | Mute the final half beat, including the room and delay returns. |
| `into:chop8.cut` | Play four short repeats in the first half of the beat and mute the second half. |

Use `into:stop` to end the written notes a full beat early and let their effects ring. Use `into:.` to remove an inherited ending.

### Chords

One chord per bar, separated by commas. A dot splits a bar between chords (`C.G` is two beats each; `C.G.Am.F` one each). `-` repeats the chord before it.

A chord is a root and a quality, either absolute or as a Roman numeral in the key:

```
Am9   Fmaj7   C   G13   Ebmaj9s11   Bb7b9   Dsus2   F6   Csdim7   E7alt   Fs7s9
i9    bVImaj7 III bVII13
```

Qualities: nothing (major), `m`, `7`, `maj7`, `m7`, `6`, `69`, `9`, `11`, `13`, `maj9`, `m9`, `m11`, `dim`, `dim7`, `m7b5`, `aug`, `sus`, `sus2`, `5`, `add9`, `alt`, and alterations `b5 s5 b9 s9 s11 b13` in any combination after a quality. Immediately after a root letter, `b` and `s` mark the root's own flat and sharp (`Cb5` is a C-flat power chord), so to alter a bare major triad write `maj` first: `Cmajs11`. Roman numerals take the same qualities; a lowercase numeral is minor (`ii7` is a minor seventh). Numerals are counted from the major scale of the tonic, so in A minor the chord on F is `bVI` and on G `bVII`.

`_` puts another note in the bass: `C_E` (C over E), `G7_3` (third in the bass), `IV_5`.

### Clips

A clip is what one part plays. Bars are separated by commas; if the scene has more bars than the clip, the clip repeats. A bar followed by `*` and a count plays that many times in a row: `x---*3,x-x-` is three bars of `x---` and then one of `x-x-`. The count works in chord lines too (`Am*2,F,G`).

Each bar is a row of steps that divide it evenly. Eight steps are eighth notes; sixteen are sixteenths; twelve are triplets; four are quarters.

| Step | Meaning |
|---|---|
| a note | starts a note (what counts as a note depends on the part; see below) |
| `-` | holds the note before it |
| `.` | silence |
| `_` | divides the bar into groups that each divide evenly by themselves: `x-x-_xxx_x-x-_x---` puts a triplet on beat two |

A whole bar of `.` or of one note can be written once: `x` holds the chord for the bar; `.` rests for it.

**What a note is** depends on what the part reads, which follows from its instrument:

- **Chord parts** (keyboards, guitars, pads, plucks, and the sections: `strings`, `brass`, `choir`): `x` plays the whole chord, voiced for the instrument and led smoothly from the chord before. Digits pick single notes of that voicing from the bottom up, so `1234` climbs it and `1232` rocks. `X` is an accented chord and `o` a soft one. On guitars `D` and `U` are down and up strums.
- **Bass parts**: digits are degrees above the chord's root. `1` is the root, `5` the fifth, `3` the third, `7` the seventh, `8` the octave. `1-------,1-----5-` is a held root, then a root with a fifth pickup.
- **Melody parts** (leads, winds, solo strings and brass, mallets, and `voice`): digits are degrees of the key's scale. In A minor `1` is A, `3` is C, and `5` is E: the minor third is already `3`, and `b` or `s` before a digit steps outside the scale.

The [reference](reference.md) says which way each instrument reads. `x` plays the whole chord on any pitched instrument, so a melody instrument can hold a pad (`flute:x`), and on a field sound it plays the texture for the scene.

Any part can read any way: begin the clip with `K` (key degrees), `R` (root degrees), or `V` (voicing notes). `keys:K5-3-2-1-` makes a keyboard play a melody.

Letters before a note change it:

| Prefix | Meaning | Prefix | Meaning |
|---|---|---|---|
| `u` | an octave up (`uu` two) | `a` | accent |
| `d` | an octave down | `g` | ghost: very soft |
| `s` | a semitone sharp | `q` | short: staccato |
| `b` | a semitone flat | `p` | glide into this note from the last |
| | | `n` | take this note from the *next* chord (an anticipation or approach) |

A note can also be named outright: `Eb4`, `Fs3`, `C5`. Notes joined by `+` sound together: `1+5`, `C4+Eb4+G4`.

### Drums

A kit part is written lane by lane. A lane is a row of steps like any clip.

```
drums.k:x---x---x---x---;drums.c:----x-------x---;drums.h:x-x-x-x-x-x-x-x-;drums.o:--x---x---x---x-
```

`x` is a hit, `X` an accent, `o` a ghost, digits `1`–`9` set the loudness exactly, `r` is a double, `t` a triple, `f` a flam. Lanes: `k` kick, `s` snare, `c` clap, `r` rim, `h` closed hat, `o` open hat, `p` pedal hat, `lt mt ht` toms, `rd` ride, `rb` ride bell, `cr` crash, `sh` shaker, `tb` tambourine, `cb` cowbell, `cl` clave, `wb` woodblock, `tr` triangle, `cgl cgh` congas, `bgl bgh` bongos, `gu` guiro, `sn` snap, `tk` taiko.

### Idioms

Writing every step is rarely needed. An idiom is a named pattern: `drums:~house` is a whole kit groove, `bass:~walk` a walking line, `arp:~phase5` a five-note figure that drifts against the bar. A lane written in the same scene as a drum idiom is added to it or replaces that lane, in either order. A scene that inherits a groove and writes a new one (`B=A;drums:~four`) starts its kit afresh: the lanes A added do not carry over. The [reference](reference.md) lists them written out, which is also the best way to learn the notation.

## A complete example

```
https://vapor.town/music/v19.Night-Bus/tempo=122/key=Dm/space=hall/echo=8d.fb40/drums:k909/bass:contour.duck30/keys:epiano.duck30/arp:celestial/pad:warm.duck50/Intro=chords:i9,i9,ivm9,bVII13;arp:~phase7;pad:x;into:build/A=Intro;drums:~deep;bass:1-------,1-----5-;keys:~stabs;into:fill/B=A;chords:bVImaj9,bVII6,vm7,i9;arp.oct:1/Break=Intro;pad.lp:600~9000;energy:55;into:build2/Out=Intro;into:fade/form=Intro.A.A.B.A.Break.A.B.Out
```

Five scenes play in nine passes. At 122 bpm the 36 bars last about 71 seconds.

## For programs

```js
import {check, render, encodeWav, evolve, generate} from 'vapor-music';

const {warnings, performance} = check(text);    // read it; hear about every mistake
const {left, right, rate} = render(text);       // samples
const longer = evolve(text).text;               // one more scene
const fresh = generate({style: 'club', with: 'jazz', seed: 7});
const asked = generate({prompt: 'rainy Tokyo night, Rhodes and brushes', seed: 7, drafts: 3});
```

`generate` reads a prompt with a fixed vocabulary of genres, moods, places, instruments, tempos, and keys. `interpret(prompt)` shows the reading.

A language model can read the same request into the same shape. Give it `intentInstructions()` and the JSON schema `intentSchema`. Fold its answer in with `mergeIntent(interpret(prompt), answer)` and pass the result as `intent`.

`drafts` writes several versions and keeps the one with the fewest faults. `critique` counts grinding semitones, tune notes off the chord, a crowded low register, aimless or stuck melodies, and flat arcs.

The package is three layers that can be used alone: `vapor-music/track` (text ↔ notes), `vapor-music/audio` (notes → samples), `vapor-music/compose` (ideas → text). See the [README](https://github.com/vaportown/vapor-music/blob/v2.12.0/README.md).

### Editors and agent authors

`vapor-music/language` accepts a compact score, a full listening URL, or a multiline editor buffer. On separate lines write the version, settings, parts, and scenes. Indent fields to continue a scene. The returned `score` joins the lines for playback and sharing.

```js
import {tokenizeScore, analyzeScore, completeScore} from 'vapor-music/language';

const source = 'v19.First-Light\nkeys:epiano\nIntro=chords:C,F\n  keys:~stabs';
const tokens = tokenizeScore(source);            // cheap enough to run while typing
const {symbols, diagnostics} = analyzeScore(source);
const offset = source.indexOf('epiano') + 2;
const completion = completeScore(source, offset);
// {from: 21, to: 27, options: [{label: 'epiano', detail: 'Tine electric piano · keys'}]}
```

All locations are zero-based UTF-16 offsets into the **original** input, with an exclusive end. Use `source.slice(from, to)` to display a range or `textarea.setSelectionRange(from, to)` to navigate there. Locations account for URL prefixes, percent escapes, indentation, and CRLF. Tokens are sorted and non-overlapping. Gaps, including layout whitespace, can be rendered as ordinary text.

Symbols identify part and scene declarations in writing order. Diagnostics come from the same parser, performance, and lint checks as `check()`. Run analysis after a pause in typing or in a worker for a long piece. Both location fields are `null` for a whole-score finding or a warning without a reliable location.

Completion offers instruments, declared parts and scenes, scene fields, and idioms. Replace the returned range with the selected label to keep the surrounding score.

Agents can pipe a buffer to `vapor-music inspect -`, or pass a quoted listening URL. Add `--offset N` to include a `completion` object for a cursor position. Stdout is one JSON object with `score`, `tokens`, `symbols`, and `diagnostics`. An unreadable score returns an error diagnostic in the object. The command exits successfully when it returns analysis, including when it finds errors. Invalid command arguments exit with status 1.
