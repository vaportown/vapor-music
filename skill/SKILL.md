---
name: vapor-music
description: Compose or edit Vapor Music scores, answer clip requests, share selected bars, or prepare DJ handoffs.
---

# Vapor Music

For a song, return one URL-safe ASCII link and a listening cue. For a clip request, return JSON alone.

For a full arrangement, start with the player’s composer. Try different seeds. Keep the groove and chord voicings that fit, then vary a phrase on its return.

```sh
vapor-music new --seed 4 > song.txt
vapor-music render - --out song.wav < song.txt
```

Listen through a change of section. Can you sing the hook back over the bass? If a bright attack masks the pitch, compare the phrase on a softer patch before rewriting the notes. Say when you could only check the score.

With shell access, run this command and fix warnings before sending.

```sh
npx -y https://github.com/vaportown/vapor-music/releases/download/v2.10.1/vapor-music-2.10.1.tgz check "<link>"
```

In these examples, replace `vapor-music` with the part of the line above from `npx` through `.tgz`.

Use `inspect "<link>" --offset N` for JSON diagnostics and UTF-16 completions. Pipe multiline text into `inspect -`.

## Propose or share a clip

From a source checkout, count bars and scenes from 1, including repeats. Edit one non-kit part.

```sh
node bin/vapor-music.mjs brief - --section 2 --part lead --instruction "Answer the held notes" < song.txt > request.json
```

Copy `example` to `take.json`. Change `clip` and set `model` to your model ID if known, or omit it. Preserve every other field.

```sh
node bin/vapor-music.mjs propose - --context request.json --response take.json < song.txt > proposed.txt
node bin/vapor-music.mjs excerpt - --start 5 --end 8 --part lead < proposed.txt
```

The proposal URL contains the whole score. Share the excerpt URL for the lead in bars 5 through 8. Omit `--part` for a mix when the bars have no overlapping transition. Refresh stale briefs.

## Use local vocals and samples

For a sung request, deliver rendered audio. The score URL alone plays the guide. Follow [the local singer](https://github.com/vaportown/vapor-music/blob/v2.10.1/docs/vocals.md#record-a-connected-line) to make a time-aligned `bf_emma` WAV, or use the supplied recording. Keep audio outside the score. For chops, add a second `emma` part whose `words` select syllables from the lead.

```sh
vapor-music pack - --take lead=line.wav --chop bits=lead < song.txt > pack.json
vapor-music check - --samples pack.json < song.txt
vapor-music render - --samples pack.json --stems mix < song.txt
```

Keep the [sample pack](https://github.com/vaportown/vapor-music/blob/v2.10.1/docs/samples.md) beside the WAVs. Use a fresh output directory. Omit `--chop` for the whole take alone.

For offline instructions, open `docs/vocals.md` and `docs/samples.md` in the package.

## Write the next track for a listening session

Save the copied DJ context as `brief.json`. Read `score`, `scene`, `bar`, `chord`, `tempo`, `key`, `meter`, `energy`, and `parts`. Match the downbeat for a blend or shift the feel for an echo-out.

Write a score or run `vapor-music new --context brief.json --style lofi --seed 29`. Check it, then run `vapor-music submit "<score or URL>" --context brief.json --id take-29`. Open the printed link in the listener's browser profile. Reuse the ID on retry and use a new one per take. Bare score links preview without queuing. Only the listening tab supplies `sessionId`.

## The format

Separate lines with `/`. Start with `v19.Title-Words`, followed by settings, parts, scenes, and `form=Intro.A.A.B`. A scene can repeat. Add `auto=off` to end at the written form.

- **Settings** include `tempo=120` (20–300), `key=C`, `key=Cm`, `key=D.dor`, `meter=3.4` (default 4.4), `swing=62` for eighths or `shuffle=58` for sixteenths (50–80), and `human=0` for exact timing (0–100).
- **Buses** include `space=hall.decay34`, `echo=8d.fb40` (time `4 8 8d 8t 16`), and `master=tape25.glue40`. `master=pump55.recover130` lets the first 8 ms of each kick through, then ducks the mix. The mix returns to full level 130 ms after the kick starts. Use `pump` 0–100 and `recover` 45–1600 ms.
- **Parts** begin with a lowercase letter. Declare `keys:epiano.cho30.rev20` once before the scenes. `drums:kimpact.human0` keeps the kit tight even with loose keys.
- **Scenes** begin with a capital letter. `A=chords:Am9,Fmaj7,C,G;keys:x-x-` plays one chord per bar. `C.G` splits a bar, `i9,bVII13` uses Roman numerals, and `C_E` puts E in the bass.
- **Fields** include `part:clip`, `drums.k:x---x---`, `bars:8` (repeat to length), `key:Fm`, `tempo:140`, `energy:60`, and `into:fill`. Sweep a scene effect with `pad.lp:400~9000` or the whole track with `bass:acid.lp400~9000`.
- **Inheritance** copies every field, including the ending. `B=A;chords:F,G,Am,Am;keys:.;into:.` changes chords, silences keys, and clears the ending.

### Clips

Separate bars with `,`. Short clips repeat. Each bar divides evenly into steps. In 4/4, eight steps give eighths, 16 give sixteenths, and 12 give triplets. `-` holds and `.` rests. `x-x-_xxx_x-x-_x---` divides the beats separately with a triplet on beat two.

- **Chords** read digits from the bottom of a voicing, then continue an octave higher. `x` plays the whole chord on any pitched part. On `rain` or `vinyl`, `x` plays the texture.
- **Bass** reads degrees above the chord root (`1` root, `5` fifth, `8` octave).
- **Melody** reads scale degrees. In minor, `3` is the minor third.
- Prefix a clip with `K` for key degrees, `R` for root degrees, or `V` for chord notes.
- Prefix a note with `u`/`d` for octave up/down, `s`/`b` sharp/flat, `a` accent, `g` ghost, `q` short, `p` glide, or `n` next chord. Write `Eb4` for a named note and `1+5` for simultaneous notes.
- Drums use `x` for a hit, `X` accent, `o` ghost, `1`–`9` loudness, `r` double, `t` triple, and `f` flam.
- Use `~name` for a pattern, as in `drums:~house`, `bass:~walk`, and `arp:~phase5`.

Chords join root and quality (`C`, `Dm9`, `G13sus`, `Bbmaj7s11`). Qualities include `m 7 maj7 m7 6 69 9 maj9 m9 11 13 dim dim7 m7b5 aug sus sus2 5 add9 alt`. Append `b5 s5 b9 s9 s11 b13` for alterations. Sharps use `s` as in `Fs`.

## The palette

<!-- palette:start -->
**Instruments** (family: how they read digits, then ids)

- keys: chords `piano` `upright` `epiano` `wurli` `dx` `clav` `harpsi` `organ` `church` `accordion`; melody `celesta` `toypiano`
- mallets: melody `vibes` `marimba` `xylo` `glock` `kalimba` `musicbox` `bells` `steelpan` `bowls` `gamelan`
- plucked: chords `nylon` `steel` `clean` `jazzgtr` `muted` `crunch` `shoegaze` `harp` `banjo` `pizz`; melody `koto` `sitar`
- bass: bass `ubass` `fingerbass` `pickbass` `fretless` `slap` `sub` `fuse` `b808` `reese` `acid` `moog` `fmbass` `pluckbass` `contour`
- bowed: melody `violin` `viola` `cello`; bass `contrabass`; chords `strings` `trem`
- brass: melody `trumpet` `mutetrumpet` `trombone` `horn`; bass `tuba`; chords `brass`
- winds: melody `flute` `clarinet` `oboe` `bassoon` `sax` `altosax` `panflute` `shakuhachi` `ocarina` `whistle` `harmonica`
- voice: chords `choir` `oohs` `hum` `vocoder`; melody `voice` `emma` `chop`
- lead: melody `shard` `filament` `saw` `square` `pulse` `sine` `tri` `sync` `fmlead` `chip` `glide`; chords `supersaw`
- pad: chords `prism` `warm` `stringpad` `glass` `choirpad` `sweep` `airpad` `shimmer` `poly`; bass `drone`
- pluck: chords `pluck` `sinepluck` `pulsepluck` `bell` `glasspluck` `stab` `celestial` `blip`
- drums: lanes `kit` `brushes` `kimpact` `k808` `k909` `k80s` `klofi` `perc`
- field: texture `surf` `rain` `wind` `brook` `birds` `insects` `fire` `vinyl` `hiss`

**Effects on a part** (number after the word): `hp` `lp` `lo` `mid` `hi` `tone` `ring` `drive` `fold` `crush` `disp` `comp` `lift` `cho` `pha` `fla` `rotary` `wow` `trem` `stut` `apan` `duck` `wide` `pan` `vol` `rev` `dly` `grain`. The common ones: `lp`/`hp` filter Hz, `drive`, `crush`, `cho` chorus, `pha` phaser, `trem`, `duck` (pump with the kick), `pan` -100..100, `vol` dB, and the sends `rev` (room), `dly` (echo), `grain` (cloud).

**Sound design** (varies by instrument) `cut` `res` `env` `atk` `dec` `sus` `rel` `det` `uni` `sub` `nz` `vib` `port` `pw` `bright` `fmx` `warp` `formant` `flip` `bend` `vowel`

**Playing** `words` `human` `vel` `oct` `reg` `gate` `vo` `n` `strum` `lag` `frame` (`oct1` up an octave, `vo=` close open shell rootless quartal power triad full cluster).

**Rooms** (`space=`) `room` `studio` `plate` `hall` `cathedral` `dark` `shimmer` `bloom`

**Scene endings** (`into:`) `chop` `brake` `cut` `crash` `fill` `build` `rise` `drop` `stop` `fall` `fade`

**Drum lanes**: `k` kick, `s` snare, `c` clap, `r` rim, `h` closed hat, `o` open hat, `p` pedal hat, `lt` low tom, `mt` mid tom, `ht` high tom, `rd` ride, `rb` ride bell, `cr` crash, `sh` shaker, `tb` tambourine, `cb` cowbell, `cl` clave, `wb` woodblock, `tr` triangle, `cgl` low conga, `cgh` high conga, `bgl` low bongo, `bgh` high bongo, `gu` guiro, `sn` finger snap, `tk` taiko.

**Drum idioms**: `~four` `~house` `~deep` `~techno` `~disco` `~synthpop` `~motorik` `~trance` `~rock` `~pop` `~citypop` `~funk` `~boombap` `~lofi` `~breaks` `~ballad` `~strut` `~bap` `~indie` `~anthem` `~postrock` `~half` `~trap` `~drill` `~hyperpop` `~digicore` `~industrial` `~hardtechno` `~overrun` `~dnb` `~jungle` `~garage` `~footwork` `~bossa` `~samba` `~son` `~dembow` `~afro` `~onedrop` `~steppers` `~salsa` `~cascara` `~cumbia` `~merengue` `~afrobeat` `~amapiano` `~rockers` `~ska` `~bodhran` `~swing` `~brush` `~shuffle` `~sixeight` `~waltz` `~pulse` `~heartbeat` `~ticks` `~taiko`

**Part idioms** (they follow the chords): `~hold` `~whole` `~halves` `~roots` `~eighths` `~pump` `~octaves` `~fifths` `~walk` `~two` `~bossa` `~tumbao` `~dub` `~synth` `~drive` `~slide` `~sprint` `~piston` `~gallop` `~relay` `~reply` `~coil` `~spring` `~sigh` `~hocket` `~upcut` `~order` `~stabs` `~offbeat` `~skank` `~charleston` `~push` `~clave` `~tresillo` `~chop` `~strum` `~folk` `~ballad` `~up` `~down` `~updown` `~alberti` `~broken` `~roll` `~cascade` `~ostinato` `~phase3` `~phase5` `~phase7` `~pedal` `~drone`

**Scales**: `maj` `dor` `phr` `lyd` `mix` `min` `loc` `hm` `mm` `hmaj` `phd` `dh` `lydd` `alt` `pent` `mpent` `blues` `whole` `oct` `hira` `insen` `yo` `ryukyu` `pelog` `chrom` (`key=D.dor`; bare `D` is major, `Dm` minor).
<!-- palette:end -->

## Composing structure

1. Pick a feeling, tempo, and key. Give three to six parts distinct jobs across time, bass, chords, motion, and melody.
2. Write a four-bar loop with one hook. Repeat a two- to five-note motif, change its ending, and leave space for an answer. Try `~phase3` against `~phase5`.
3. Inherit from that loop. Remove parts for the intro and break. Change chords for B. Add one line at the peak or lift the arp with `arp.oct:1`.
4. Change something every four or eight bars. `into:build2` rolls across two bars. `into:chop6` repeats the first sixth of the last beat six times, `into:brake` slows the mix to a stop, and `into:cut` mutes the last half beat including tails.
5. Set `form=Intro.A.A.B.A.Break.Peak.Peak.B.Out` and end with `into:fade`. At 120 bpm in 4/4, these 10 four-bar scenes last 80 seconds. A longer form with 16 four-bar scenes lasts 128 seconds.

Automatic balance handles levels. Try `vol-3` for a supporting layer, `rev20` on a lead, and `duck30` on a pad. To cross styles, take one rhythm section and borrow harmony and instruments from the other.

### Pass a hook between two plucks

Write `l:pulsepluck.pan-40.vol-3` and `r:pluck.pan40.warp55`. In the verse use `l:~relay;r:~reply`. In the chorus use `l:~coil;r:~spring`. Each player fills the other’s rests. Try `r:~upcut` over a two-bar drum break with `r.disp:80_210~900` to sweep the attack. Push `r.fold:45` on the last return. Keep the sub centred. Write instrumental scores for the browser. It plays `emma` as a sine guide.

## Starting points

| Style | Tempo | Time | Bottom | Accompaniment |
|---|---|---|---|---|
| deep house | 120 | `k909` `~deep` | `contour` `~pump` | `epiano` `~stabs`, `celestial` `~phase5`, and `warm` pad; minor 9ths |
| techno | 132 | `k909` `~techno` | `acid` `~synth` | one chord; `sweep` pad with `lp` sweep |
| hyperpop | 164 | `kimpact` `~digicore` | `fuse` `~sprint` | `filament` over `~relay` and `~reply` |
| industrial | 152 | `kimpact` `~industrial` | `fuse` `~piston` | `shard` slides, `~order` plucks, and two bars of `~overrun` |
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
- An unintended accent from an extra step (`1--5-1--` has eight steps).
- Spaces, `#`, `|`, quotes, or line breaks inside the score.
- Writing every scene out in full instead of inheriting.
- A melody that never rests, or six parts playing continuously without dynamics.
- Documentation: https://vapor.town/music/docs
