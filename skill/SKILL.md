---
name: vapor-music
description: Compose original music as a URL that plays in the browser at vapor.town/music. Use when asked to write, make, compose, or sketch a song, track, beat, loop, jingle, or soundtrack, in any style or a mix of styles, or to change or continue a Vapor Music score. The whole piece is URL-encoded ASCII text in the link; nothing is uploaded or installed.
---

# Vapor Music

Write a piece of music as one line of text. Prefix `https://vapor.town/music/` and it plays in the listener's browser with a note-by-note piano roll, continuing automatically after your last scene unless `auto=off`.

Reply with the link and one or two sentences about what you wrote. When shell access is available, lint first: `npx -y https://github.com/vaportown/vapor-music/releases/download/v2.7.0/vapor-music-2.7.0.tgz check "<link>"` (aim for zero warnings; `render "<link>" --out song.wav` writes WAV). For JSON diagnostics and UTF-16 source ranges, run `inspect "<link>"` or pipe multiline text to `inspect -` (add `--offset N` for cursor completions).

### Write the next track for a listening session

Save the copied DJ context as `brief.json` and read `score`, `scene`, `bar`, `chord`, `tempo`, `key`, `meter`, `energy`, and `parts`. Match the phrase with a compatible downbeat for a blend, or shift the feel for an echo-out.

Using the pinned CLI above, write a score or run `vapor-music new --context brief.json --style lofi --seed 29`, inspect it, and run `vapor-music submit "<score or URL>" --context brief.json --id take-29`. Open the printed link in the listener's browser profile (reuse the ID on retry; use a new ID per take). Bare score links preview without queuing; only the listening tab supplies `sessionId`.

## The format

Lines separated by `/`. First the version and title, then settings, parts, and scenes.

```text
v19.Title-Words / tempo=120 / key=Am / part:instrument.words / Scene=field;field / form=A.B.A
```

(Written here with spaces around `/` for legibility. An executable score has none.)

- **Setting** `name=value`: `tempo=20..300`, `key=C` `key=Cm` `key=D.dor` (scales below), `meter=3.4` or `6.8` (4.4 if omitted), `swing=50..80` (eighths) or `shuffle=50..80` (sixteenths), `human=0..100`, `space=hall` or `space=hall.decay34` (rooms below), `echo=8d.fb40` (time `4 8 8d 8t 16`), `master=tape25.glue40` (finish: `tape` `glue` `sat` `air` `low` `wide`), `form=Intro.A.A.B` (order of scenes; a name may repeat), and `auto=off` (the piece ends where you end it; otherwise the listener's browser keeps composing after your last scene).
- **Part** `name:instrument` with optional dot-words: `keys:epiano.cho30.rev20`. Use lowercase letters and digits for the name. Declare every part once before the scenes; scenes then specify what it plays.
- **Scene** `Name=field;field;...`, capitalized name. Fields:
  - `chords:Am9,Fmaj7,C,G` one chord per bar; the scene lasts as many bars as it has chords. `C.G` splits a bar. Roman numerals work: `i9,bVII13`. Bass note: `C_E`.
  - `part:clip` what a part plays. A part not mentioned is silent.
  - `drums.k:x---x---` one lane of the kit part named `drums`.
  - `part.word:value` an effect for this scene; `pad.lp:400~9000` opens a filter and `strings.vol:-12~0` swells across the scene. On the part line the same sweep runs across the whole piece: `bass:acid.lp400~9000`.
  - `bars:8` (repeat the chords and clips to this length), `key:Fm` and `tempo:140` (this scene only), `energy:60`, and `into:fill`.
  - Start with another scene's name to inherit all of its fields, including its ending, and write only the differences: `B=A;chords:F,G,Am,Am`. `part:.` silences a part, and `into:.` removes the ending.

**Clips.** Bars separated by `,`. Each bar contains steps that divide the bar evenly: in 4/4, 8 steps are eighth notes, 16 sixteenths, and 12 triplets; in 3/4 and 6/8, 6 are eighths. `-` holds, and `.` rests. A clip shorter than the scene repeats.

What a digit means depends on the instrument; the palette below lists each reading:

- **chords** instruments: `1 2 3 4` are single notes of the chord from the bottom; past its top note the digits continue an octave higher.
- **bass** instruments: digits are degrees above the chord root: `1` root, `5` fifth, and `8` octave.
- **melody** instruments: digits are degrees of the key's scale. In a minor key `3` is already the minor third, and in `D.phd` `2` is already E flat; `b` and `s` step outside the scale.
- `x` plays the voiced chord on any pitched instrument, so `strings:x` or `choir:x` acts as a pad. On a field sound (`rain`, `vinyl`), `x` plays it across the scene.
- Force a reading for an entire clip with its first letter: `K` key degrees, `R` root degrees, and `V` chord notes.
- Before a note: `u`/`d` octave up or down, `s`/`b` sharp or flat, `a` accent, `g` ghost, `q` short, `p` glide, and `n` take it from the next chord. Named notes: `Eb4`. Simultaneous notes: `1+5`.
- Drums: `x` hit, `X` accent, `o` ghost, `1`–`9` loudness, and `r` roll.
- `~name` invokes a built-in pattern: `drums:~house`, `bass:~walk`, and `arp:~phase5`.

Chords combine a root and a quality with nothing between: `C` (major), `Dm9`, `G13sus`, and `Bbmaj7s11`. Qualities: `m` `7` `maj7` `m7` `6` `69` `9` `maj9` `m9` `11` `13` `dim` `dim7` `m7b5` `aug` `sus` `sus2` `5` `add9` `alt`, followed by any of `b5` `s5` `b9` `s9` `s11` `b13`. Sharps use `s`: `Fs`, `Cs7`.

## The palette

<!-- palette:start -->
**Instruments** (family: how they read digits, then ids)

- keys: chords `piano` `upright` `epiano` `wurli` `dx` `clav` `harpsi` `organ` `church` `accordion`; melody `celesta` `toypiano`
- mallets: melody `vibes` `marimba` `xylo` `glock` `kalimba` `musicbox` `bells` `steelpan` `bowls` `gamelan`
- plucked: chords `nylon` `steel` `clean` `jazzgtr` `muted` `crunch` `shoegaze` `harp` `banjo` `pizz`; melody `koto` `sitar`
- bass: bass `ubass` `fingerbass` `pickbass` `fretless` `slap` `sub` `b808` `reese` `acid` `moog` `fmbass` `pluckbass` `contour`
- bowed: melody `violin` `viola` `cello`; bass `contrabass`; chords `strings` `trem`
- brass: melody `trumpet` `mutetrumpet` `trombone` `horn`; bass `tuba`; chords `brass`
- winds: melody `flute` `clarinet` `oboe` `bassoon` `sax` `altosax` `panflute` `shakuhachi` `ocarina` `whistle` `harmonica`
- voice: chords `choir` `oohs` `hum` `vocoder`; melody `voice` `chop`
- lead: melody `saw` `square` `pulse` `sine` `tri` `sync` `fmlead` `chip` `glide`; chords `supersaw`
- pad: chords `warm` `stringpad` `glass` `choirpad` `sweep` `airpad` `shimmer` `poly`; bass `drone`
- pluck: chords `pluck` `sinepluck` `pulsepluck` `bell` `glasspluck` `stab` `celestial` `blip`
- drums: lanes `kit` `brushes` `k808` `k909` `k80s` `klofi` `perc`
- field: texture `surf` `rain` `wind` `brook` `birds` `insects` `fire` `vinyl` `hiss`

**Effects on a part** (number after the word): `hp` `lp` `lo` `mid` `hi` `tone` `drive` `crush` `comp` `cho` `pha` `fla` `rotary` `wow` `trem` `stut` `apan` `duck` `wide` `pan` `vol` `rev` `dly` `grain`. The common ones: `lp`/`hp` filter Hz, `drive`, `crush`, `cho` chorus, `pha` phaser, `trem`, `duck` (pump with the kick), `pan` -100..100, `vol` dB, and the sends `rev` (room), `dly` (echo), `grain` (cloud).

**Sound design** (synth leads, basses, pads, and plucks have all of these; other instruments fewer, and the check says which): `cut` `res` `env` `atk` `dec` `sus` `rel` `det` `uni` `sub` `nz` `vib` `port` `pw` `bright` `fmx` `vowel`. **Playing**: `vel` `oct` `reg` `gate` `vo` `n` `strum` `lag` `frame` (`oct1` up an octave, `vo=` close open shell rootless quartal power triad full cluster).

**Rooms** (`space=`): `room` a small dry room; `studio` a tight live room; `plate` bright, dense, and smooth; `hall` a concert hall; `cathedral` very long stone tail; `dark` a long tail with no top; `shimmer` a hall whose tail climbs an octave; `bloom` a slow swelling wash that all but freezes.

**Scene endings** (`into:`): `crash` a crash cymbal on the next downbeat; `fill` a drum fill across the last two beats, landing on a crash; `build` a snare roll that doubles in speed under a riser; `rise` a noise riser and reverse cymbal across the last bar; `drop` everything stops for the last beat, then an impact on the downbeat; `stop` everything stops for the last beat; `fall` a downward sweep out of the next downbeat; `fade` the scene fades to silence.

**Drum lanes**: `k` kick, `s` snare, `c` clap, `r` rim, `h` closed hat, `o` open hat, `p` pedal hat, `lt` low tom, `mt` mid tom, `ht` high tom, `rd` ride, `rb` ride bell, `cr` crash, `sh` shaker, `tb` tambourine, `cb` cowbell, `cl` clave, `wb` woodblock, `tr` triangle, `cgl` low conga, `cgh` high conga, `bgl` low bongo, `bgh` high bongo, `gu` guiro, `sn` finger snap, `tk` taiko.

**Drum idioms**: `~four` `~house` `~deep` `~techno` `~disco` `~synthpop` `~motorik` `~trance` `~rock` `~pop` `~citypop` `~funk` `~boombap` `~lofi` `~breaks` `~ballad` `~strut` `~bap` `~indie` `~anthem` `~postrock` `~half` `~trap` `~drill` `~dnb` `~jungle` `~garage` `~footwork` `~bossa` `~samba` `~son` `~dembow` `~afro` `~onedrop` `~steppers` `~salsa` `~cascara` `~cumbia` `~merengue` `~afrobeat` `~amapiano` `~rockers` `~ska` `~bodhran` `~swing` `~brush` `~shuffle` `~sixeight` `~waltz` `~pulse` `~heartbeat` `~ticks` `~taiko`

**Part idioms** (they follow the chords): `~hold` `~whole` `~halves` `~roots` `~eighths` `~pump` `~octaves` `~fifths` `~walk` `~two` `~bossa` `~tumbao` `~dub` `~synth` `~drive` `~slide` `~gallop` `~stabs` `~offbeat` `~skank` `~charleston` `~push` `~clave` `~tresillo` `~chop` `~strum` `~folk` `~ballad` `~up` `~down` `~updown` `~alberti` `~broken` `~roll` `~cascade` `~ostinato` `~phase3` `~phase5` `~phase7` `~pedal` `~drone`

**Scales**: `maj` `dor` `phr` `lyd` `mix` `min` `loc` `hm` `mm` `hmaj` `phd` `dh` `lydd` `alt` `pent` `mpent` `blues` `whole` `oct` `hira` `insen` `yo` `ryukyu` `pelog` `chrom` (`key=D.dor`; bare `D` is major, `Dm` minor).
<!-- palette:end -->

## Composing structure

1. Pick a feeling, then a tempo, a key, and **three to six parts**: time (kit), bottom (bass), bed (pad or keys), motion (pluck, arp, or guitar), and voice (one melody). Assign one part per job; not every piece needs all five.
2. Write **one scene that grooves on a loop**: four chords with color (9ths, maj7s, 13s, and sus), a drum idiom, a bass locked to the kick, and one or two upper parts.
3. Build the remaining scenes **by inheritance**: an intro and a break with parts removed (`drums:.`), a B section with chords that lead back, and a peak with one added line or `arp.oct:1`.
4. Give the arrangement a **shape** with `form=` (such as `Intro.A.A.B.A.Break.Peak.B.Peak.Out`) and end each scene intentionally: `into:fill`, `into:build`, `into:rise`, or `into:fade`. Append a bar count for longer transitions (`into:build2` rolls across two bars).
5. Aim for **two to three minutes**. At 120 bpm, four bars last eight seconds, which takes roughly 16 four-bar scenes in `form=` (mostly repeats such as `A.A.B.A`) in 700 to 1,200 characters.

Arrangement guidelines:

- Leave rhythmic space. Pair a busy bass with a steady kick, and hold chords under moving melodies.
- Repeat, then vary one detail. State a two- to five-note motif, repeat it, and alter the ending.
- Place chord tones (3rd, 7th, and 9th) on strong beats, step between them, leap once per phrase, and include rests.
- Phase two patterns of different lengths (`~phase3` against `~phase5`) instead of writing one dense pattern.
- Change one element every four or eight bars: bring a part in or out, sweep a filter, or shift an octave.
- Let automatic balance handle mix levels; use `vol-3` only to tuck a supporting layer back. Keep bass and kick dry, send pads and leads to `rev20`–`40`, and add `duck30` on bass and pads in dance styles.
- Synthesized voices sing vowels rather than words: `voice.vowel=ai` for a lead, `choir`, `oohs`, or `hum` for beds, and `chop` for sparse echoed stabs.
- To cross two styles, pair the rhythm section of one with the harmony and instruments of the other at a shared (or doubled or halved) tempo.

## Starting points

| Style | Tempo | Time | Bottom | Accompaniment |
|---|---|---|---|---|
| deep house | 120 | `k909` `~deep` | `contour` `~pump` | `epiano` `~stabs`, `celestial` `~phase5`, and `warm` pad; minor 9ths |
| techno | 132 | `k909` `~techno` | `acid` `~synth` | one chord; `sweep` pad with `lp` sweep |
| drum and bass | 172 | `klofi` `~dnb` | `sub` long notes | `dx` chords, `airpad`, and slow melody |
| trap | 140 | `k808` `~trap` | `b808` | `musicbox` or `bells`, minor, and sparse |
| lo-fi | 78 | `klofi` `~lofi` | `ubass` | `wurli`, `nylon`, and `vinyl`; `shuffle=58`, `master=tape25` |
| funk | 104 | `kit` `~funk` | `slap` | `clav`, `muted` `~chop`, 9th chords, and `space=room` |
| city pop | 104 | `k80s` `~citypop` | `contour` `~octaves` | `dx`, `stringpad`, and `sax`; maj7 and 13sus |
| synthwave | 96 | `k80s` `~synthpop` | `fmbass` `~eighths` | `warm` pad, `pulse` lead, and `blip` arp |
| rock | 128 | `kit` `~rock` | `pickbass` `~eighths` | `crunch.vo=power` and `organ` |
| folk | 96 | None | `ubass` `~two` | `steel` `~folk`, and `whistle` or `voice` |
| bossa nova | 132 | `brushes` `~bossa` | `ubass` `~bossa` | `nylon` `~bossa` and `flute`; maj7 and 69 |
| reggae | 76 | `kit` `~onedrop` | `fingerbass` `~dub` | `organ` `~skank`, `echo=8d.fb60`, and `space=dark` |
| jazz | 140 | `brushes` `~swing` | `ubass` `~walk` | `piano.vo=rootless` `~charleston`; `swing=66` |
| ambient | 66 | None | None | `airpad`, `bowls`, `celestial`, and `surf`; `space=shimmer` |
| cinematic | 84 | `perc` `~taiko` | `contrabass` | `strings` `~ostinato`, `horn`, and `into:build4` |
| minimal | 120 | None | None | `marimba` `~phase3`, `vibes` `~phase5`, and `piano` `~phase7` |

## Two complete examples

Deep house, two arpeggios phasing over a Dorian vamp:

```text
https://vapor.town/music/v19.Glass-Hours/tempo=122/key=D.dor/space=hall.decay34/echo=8d.fb38/drums:k909.lp9500/bass:contour.duck35/arp:celestial.dly18/arp2:glasspluck.dly12.vol-2/pad:warm.duck45/top:vibes.vol-4.rev35/Intro=chords:i9,i9,IV9,IV9;arp:~phase5;pad:x;pad.lp:500~6000;into:rise/A=Intro;drums:~deep;bass:1--1--1-,1--1-n1-;arp2:~phase3;pad.lp:.;into:fill/B=A;chords:bVIImaj7,bVIImaj7,vm9,IV13;top:K..5---3-,.2------,..3---5-,.6--5---/Break=Intro;arp2:~phase7;pad.lp:700~9000;energy:60;into:build2/Peak=B;chords:i9,i9,IV9,IV9;arp.oct:1;drums.sh:4264426442644264;top:Ku1---7-5-,.6--5---,u1---7-5-,.3--5---/Out=Intro;arp2:~phase3;into:fade/form=Intro.A.A.B.A.Break.Peak.Peak.B.Out
```

Lo-fi soul, written-out bass, keys, and two answering melodies:

```text
https://vapor.town/music/v19.Paper-Lanterns/tempo=78/key=Eb/shuffle=58/human=28/space=room/master=glue40.tape22/drums:klofi.lp7000/bass:ubass/keys:wurli.trem20.rev18/gtr:nylon.rev20.vol-2/lead:kalimba.dly20/dust:vinyl/A=chords:Imaj9,vi9,IVmaj9,V13sus;drums:~lofi;bass:1--5-1--,1---n1-.;keys:x---.x--,x--x-...;dust:x/B=A;chords:ii9,V13,iii7,VI7b9;gtr:..3212..,.5.3.2.1;lead:K..5-6-u1-,.6-5-3--,..5-6-u2-,u1------/C=A;lead:K3-2-1---,.d6-1---.,3-2-1-5-,.3-2----;keys.lp:900~6000;into:fill/Out=A;drums:.;bass:1-------;into:fade/form=A.A.B.C.B.Out
```

## Changing a score

To edit a link, modify only what was requested and keep the rest of the text unchanged. To continue a piece, add scenes that inherit from earlier ones and append their names to `form=`. Running `evolve "<link>" --steps 3` appends scenes automatically.

## Mistakes to avoid

- A part name starting with an uppercase letter or a scene name starting with lowercase (parts use `keys`, scenes use `A`).
- A bar whose step count does not divide the bar evenly (`1--5-1--` has eight steps).
- Spaces, `#`, `|`, quotes, or line breaks inside the score.
- Writing every scene out in full instead of inheriting.
- A melody that never rests, or six parts playing continuously without dynamics.
- Documentation: https://vapor.town/music/docs
