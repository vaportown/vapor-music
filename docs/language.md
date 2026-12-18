# The score language

A Vapor Music score is text you can put in a link. Open this one and press **Play**.

```
https://vapor.town/music/v19.First-Light/tempo=118/key=Am/drums:k909/bass:sub/keys:epiano/A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs
```

In this short link, the score begins after `/music/`. For longer arrangements, `scoreURL(text)` from `vapor-music` puts the score after `/music/play/#/`. Anyone with either link can read the notes.

Each `/` starts a new line in the score. The opening word tells you what the line does.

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
| `echo` | `echo=8d.fb45` | send a part with `dly`. Choose a note length (`4 8 8d 8t 16`), then set `fb`, `tone`, `ping`, `wow`, `lo`, and `rev` | 8d.fb42 |
| `cloud` | `cloud=size140.dens55` | the granular cloud parts send to with `grain`: `size` ms, `dens`, `scatter`, `pitch` semitones, `fb`, `spread` | None |
| `master` | `master=glue40.pump55.recover135` | whole-mix processing with `glue`, `sat`, `air`, `low`, `wide`, `tape`, `ceil`, `gain`, `pump`, and `recover` | glue35.sat12 |
| `form` | `form=Intro.A.A.B.A` | the order scenes play in | each scene once, in the order written |
| `auto` | `auto=off` | whether a player may keep composing past the end | on |
| `by` | `by=Ada` | who wrote it | None |

### Fill a rest with an echo

[Play Reply](https://vapor.town/music/v19.Reply/tempo=96/key=Am/human=0/space=chamber/echo=8d.fb55.ping35.wow8.rev22/g:nylon.rev16.dly68/A=chords:Am,F;g:A3-E4B3....,C4-E4A3....). Let the three guitar notes ring into the second half of each bar. Compare headphones with one speaker.

<!-- watch[audio.buses] -->
```text
v19.Reply/tempo=96/key=Am/human=0/space=chamber/echo=8d.fb55.ping35.wow8.rev22/g:nylon.rev16.dly68/A=chords:Am,F;g:A3-E4B3....,C4-E4A3....
```

`dly68` sends the guitar to a dotted eighth delay. `fb55` feeds 55% of each repeat back through the tape model. `ping35` moves the repeats from side to side at 35% width. Try `ping2` through `ping100`. Omitting `ping` or writing `ping` or `ping1` gives full width. Use `ping0` to keep the left and right repeats on their own sides.

`rev16` sends the guitar to the chamber. `rev22` on the echo sends the repeats there, too. Give the repeats their own low cut with `lo240`. To move the whole performance to a larger room, change `space=chamber` to `space=scoring.pre28.decay34`. Listen for the gap before the reflections and the way the last chord fades. See [room settings](reference.md#spaces).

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

Begin a part name with a lowercase letter and follow it with letters and digits. Short names (`drums`, `bass`, `keys`, `arp`, `pad`, `lead`) keep a score small. The [reference](reference.md) lists 145 instruments in 13 families.

Words after the instrument are separated by dots. A word is a name with a number (`cho30`, `vol-3`), with two numbers joined by `_` (`lp800_40`: cutoff, then resonance), or with a value after `=` (`vowel=ai`). There are three kinds, and the reference lists each:

- **Effects** (`lp hp drive crush cho pha trem duck pan rev dly grain` …) process the part's sound. They are applied in one fixed order, so the order they are written in does not matter. `rev`, `dly`, and `grain` are sends to the shared room, echo, and cloud.
- **Sound design** (`cut res atk dec sus rel det uni sub vib port bend formant flip vowel melisma`) reshapes the instrument. The [reference](reference.md#sound-design-on-a-part) lists which controls work on each instrument.
- **Performance** (`vel oct reg gate vo n strum lag frame human words`) changes how the part plays.

Balance is automatic. Each part is set to a level that suits its role (drums, bass, melody, chords, arpeggio, texture), however many notes it plays, and the whole mix is brought to one playback loudness. Move a part with `vol` (decibels) only when you want it out of its usual place.

### Interlock two parts

[Play Exchange](https://vapor.town/music/v19.Exchange/tempo=168/key=Fm/human=0/auto=off/d:kimpact/l:glasspluck.pan-40.lift25/r:pluck.pan40.warp60/A=chords:i,bVI;d:~digicore;l:~relay;r:~reply/B=A;l:~coil;r:~spring;r.disp:80_250~1100;into:cut) to hear alternating plucks. `l:~relay;r:~reply` divides a two-bar figure between the left and right parts. `l:~coil;r:~spring` fills every sixteenth. Both pairs follow the chord changes.

Set `human=0` for exact timing across the score. Set `drums:kimpact.human0` or `r.human:0` to tighten one part or scene. Swing, shuffle, and deliberate `lag` offsets continue to apply.

An edit can change how many notes play before the next bar. A scene field such as `lead.timing:5.4` resumes the original timing and touch at bar 5 of that scene, after four attacks. A kit uses a separate count for each lane, as in `drums.timing:k.3.8_s.3.4`. List marks in increasing bar order within each lane. The first number is a bar from 2 through 256. The second counts attacks from 0 through 120,000. The editor writes these marks when a shorter or longer phrase would move later notes.

Use `p` on the destination in `K1-p5-pu1-p1-` to glide from the preceding pitch. `port85` sets the glide time in milliseconds. On analog synth patches such as `fuse`, `shard`, `filament`, and `prism`, `bend-2` drops the pitch two semitones over the second half of each note. `warp55` adds phase modulation that fades as the note rings.

### Sing a syllable across several notes

```text
v19.Melisma/key=D/tempo=76/bassus:choir.vowel=mo.port34.melisma100/A=chords:D;bassus:KD3-pE3-pFs3---
```

Listen for one **m** on D, then **o** through E and F sharp. Set `melisma0` to repeat **mo** at each pitch. A value from 0 to 100 chooses how far into the vowel sequence to begin a slur. A fresh attack starts from the first vowel. Choose `voice`, `choir`, `oohs`, or `hum` and leave `port` above zero.

### Tune an interval by ear

[Play Beating](https://vapor.town/music/v19.Beating/key=D/tempo=96/human=0/auto=off/a:sine.vib0.rev0.dly0.gate94.pan0/b:sine.vib0.rev0.dly0.gate94.pan0.tune=0_0_0_0_-14_0_0_2_0_0_0_0/A=chords:D;a:Fs4---;b:Fs4---/B=A;b.tune:0_0_0_0_0_0_0_0_0_0_0_0/C=A;a:A4---;b:A4---). In A, two parts play F sharp. The second sits 14 cents below the first. Count about three pulses per second as the waves add and cancel. B brings the parts into unison. In C, the two A notes differ by two cents. Listen for one slow dip.

```text
v19.Beating/key=D/tempo=96/human=0/auto=off/a:sine.vib0.rev0.dly0.gate94.pan0/b:sine.vib0.rev0.dly0.gate94.pan0.tune=0_0_0_0_-14_0_0_2_0_0_0_0/A=chords:D;a:Fs4---;b:Fs4---/B=A;b.tune:0_0_0_0_0_0_0_0_0_0_0_0/C=A;a:A4---;b:A4---
```

Give `tune` twelve whole numbers from −100 to 100 cents, separated by underscores. Count chromatically from the scene tonic. In D, the fifth number sets F sharp and the eighth sets A. A key change moves the table with the tonic.

Use `b.tune:0_0_0_0_0_0_0_0_0_0_0_0` for equal temperament in one scene or `b.tune:.` to return to the part’s tuning. WAV renders include the offsets. MIDI exports keep the written pitches.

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
| `bars.meter` | `bars.meter:6.8` | change meter for this scene and scenes that inherit it. Use `bars.meter:.` for the song meter. |
| `tempo.rubato` | `tempo.rubato:-36_24` | move the inside beats of a bar together for every player. Use `tempo.rubato:.` to clear it. |
| `energy` | `energy:60` | how hard everyone plays, percent |
| `into` | `into:fill` | End the scene with `crash fill build rise drop stop fall fade chop brake cut`. Join several with dots. |

**Inheritance.** A scene can begin with the name of an earlier scene and then say only what differs:

```
A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs
B=A;chords:Dm9,G13,Cmaj9,Cmaj9;lead:K5-3-2-1-
Break=A;drums:.;bass:.;pad.lp:500~8000
```

`B` is `A` with other chords and a lead on top. `Break` is `A` without drums and bass (a clip of `.` is silence). This is what keeps a long piece short to write.

### Move a beat for everyone

Play the first two bars of [Half Step](https://vapor.town/music/v19.Half-Step/tempo=100/meter=3.4/key=Dm/human=0/auto=off/keys:upright.strum0.gate68/b:ubass/d:brushes/A=chords:Dm,Gm;keys:v086D4v064F4v092A4,Bb4A4G4;b:D2..,G2..;d.p:x.x;tempo.rubato:-36_24,18_-12/B=A;bars.meter:6.8;tempo.rubato:.;keys:D4F4A4C5Bb4A4,G4F4E4D4--). At 100 quarter notes per minute, three beats take 1.8 seconds. The piano plays F 36 ms early and A 24 ms late. The pedal hi-hat follows it onto beat three. Both players meet the bass at the next downbeat.

<!-- watch[score.pulse] -->
```text
v19.Half-Step/tempo=100/meter=3.4/key=Dm/human=0/auto=off/keys:upright.strum0.gate68/b:ubass/d:brushes/A=chords:Dm,Gm;keys:v086D4v064F4v092A4,Bb4A4G4;b:D2..,G2..;d.p:x.x;tempo.rubato:-36_24,18_-12/B=A;bars.meter:6.8;tempo.rubato:.;keys:D4F4A4C5Bb4A4,G4F4E4D4--
```

In `tempo.rubato:-36_24,18_-12`, the comma starts the next bar. Give one signed offset in milliseconds for every beat after the first. The row repeats if you supply fewer rows than bars. The limit in either direction is 120 ms or one sixth of the beat, whichever is shorter. The player interpolates between those beats.

In B, `bars.meter:6.8` gives the pianist six eighth notes in the same time as three quarters. Clear the inherited rubato or write five offsets. To change the speed as well, add `tempo:90`. The MIDI file carries the changes in time signature and tempo.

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

Name a note by letter and octave (`Eb4`, `Fs3`, `C5`). Join notes with `+` to sound them together (`1+5`, `C4+Eb4+G4`).

On `tabla`, `q` also changes how the hand strikes the drum. In [Two Hands](https://vapor.town/music/v19.Two-Hands/tempo=84/human=0/low:tabla.pressure79/high:tabla.pressure87/A=chords:C;low:C3.qC3.;high:.C4.qC4), play Ge, Tin, Ke, and Na in turn.

```text
v19.Two-Hands/tempo=84/human=0/low:tabla.pressure79/high:tabla.pressure87/A=chords:C;low:C3.qC3.;high:.C4.qC4
```

Below E3, `C3` lets the bass head ring and `qC3` stops it with the palm. From E3 up, `C4` strikes farther in and `qC4` brings out the rim. Raise `pressure` to bend the bass on accents or damp the lowest tone on the treble head. Shortening `gate` alone leaves the attack intact.

### Play one note behind the beat

In [After](https://vapor.town/music/v19.After/tempo=90/key=F/human=0/auto=off/keys:piano.strum0.gate52/A=chords:F,Bb;keys:v064C4+v092A4--v071l16G4,v047e09D4+v085F4---;keys.pedal:9900,9990), the pianist lifts the pedal halfway through bar one. The G arrives 16 ms late and the lower note of the next chord anticipates the upper one by 9 ms.

```text
v19.After/tempo=90/key=F/human=0/auto=off/keys:piano.strum0.gate52/A=chords:F,Bb;keys:v064C4+v092A4--v071l16G4,v047e09D4+v085F4---;keys.pedal:9900,9990
```

- Write three digits after `v`, from `v001` to `v127`. A written velocity replaces the automatic accent. The part level, scene energy, and humanization can change the result. Use `a` or `g` instead of a velocity for a relative accent or ghost.
- Write `e09` for 9 ms early or `l16` for 16 ms late. The two digits move one attack without moving the grid. In a chord, give each finger its own marks. The first attack can never precede time zero.
- On `piano` or `upright`, each digit of `keys.pedal:9900,9990` sets the damper pedal for one equal division of a bar. `9` holds it down, `0` lifts it, and `1` through `8` give intermediate depths. The second bar lifts on beat four. For a repeating part setting, use `keys:piano.pedal=9900,9990`. Write 1 to 24 digits per bar and up to 256 bars. MIDI carries the changes on controller 64.

### Drums

A kit part is written lane by lane. A lane is a row of steps like any clip.

```
drums.k:x---x---x---x---;drums.c:----x-------x---;drums.h:x-x-x-x-x-x-x-x-;drums.o:--x---x---x---x-
```

`x` is a hit, `X` an accent, `o` a ghost, digits `1`–`9` set the loudness exactly, `r` is a double, `t` a triple, `f` a flam. Lanes: `k` kick, `s` snare, `c` clap, `r` rim, `h` closed hat, `o` open hat, `p` pedal hat, `lt mt ht` toms, `rd` ride, `rb` ride bell, `cr` crash, `sh` shaker, `tb` tambourine, `cb` cowbell, `cl` clave, `wb` woodblock, `tr` triangle, `cgl cgh` congas, `bgl bgh` bongos, `gu` guiro, `sn` snap, `tk` taiko.

Delay each snare separately with `l13v084x` and `l21v095x`. For written drum velocities, put `v` plus three digits before `x`, `r`, `t`, or `f`. The numbered hits already specify loudness.

```text
v19.Sparks/tempo=105/human=0/auto=off/drums:kit/A=bars:2;drums.k:x...x...;drums.s:..l13v084x...l21v095x.;drums.h:7.5.7.5.;drums.rev:.,.4;drums.fx.rev:12~30
```

On a kit, `drums.rev:.,.4` plays a reverse cymbal halfway through bar two. Use `drums.fx.rev:12~30` to turn up the kit’s room send over the scene. For pitched parts, use `keys.rev:12~30`.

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

The package is three layers that can be used alone: `vapor-music/track` (text ↔ notes), `vapor-music/audio` (notes → samples), `vapor-music/compose` (ideas → text). See the [README](https://github.com/vaportown/vapor-music/blob/v2.15.0/README.md).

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
