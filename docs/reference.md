# Vapor Music reference

Generated from the code by `node tools/reference.mjs`. For how the pieces fit together read [language.md](language.md); for how to write well read [composing.md](composing.md).

## Instruments (119)

### keys

Struck and blown keyboards. Read chords: `x` plays the voiced chord.

| id | instrument | digits are |
|---|---|---|
| `piano` | Grand piano | notes of the chord |
| `upright` | Felt upright | notes of the chord |
| `epiano` | Tine electric piano | notes of the chord |
| `wurli` | Reed electric piano | notes of the chord |
| `dx` | FM electric piano | notes of the chord |
| `clav` | Clavinet | notes of the chord |
| `harpsi` | Harpsichord | notes of the chord |
| `organ` | Drawbar organ | notes of the chord |
| `church` | Pipe organ | notes of the chord |
| `accordion` | Accordion | notes of the chord |
| `celesta` | Celesta | degrees of the key |
| `toypiano` | Toy piano | degrees of the key |

### mallets

Struck bars and bells. They ring by themselves; read melodies in the key.

| id | instrument | digits are |
|---|---|---|
| `vibes` | Vibraphone | degrees of the key |
| `marimba` | Marimba | degrees of the key |
| `xylo` | Xylophone | degrees of the key |
| `glock` | Glockenspiel | degrees of the key |
| `kalimba` | Kalimba | degrees of the key |
| `musicbox` | Music box | degrees of the key |
| `bells` | Tubular bells | degrees of the key |
| `steelpan` | Steel pan | degrees of the key |
| `bowls` | Singing bowls | degrees of the key |
| `gamelan` | Bronze gamelan | degrees of the key |

### plucked

Guitars, harps, and other plucked strings. Read chords; `D` and `U` strum.

| id | instrument | digits are |
|---|---|---|
| `nylon` | Nylon guitar | notes of the chord |
| `steel` | Steel-string guitar | notes of the chord |
| `clean` | Clean electric guitar | notes of the chord |
| `jazzgtr` | Hollow-body guitar | notes of the chord |
| `muted` | Palm-muted guitar | notes of the chord |
| `crunch` | Overdriven guitar | notes of the chord |
| `shoegaze` | Shoegaze guitar | notes of the chord |
| `harp` | Concert harp | notes of the chord |
| `koto` | Koto | degrees of the key |
| `sitar` | Sitar | degrees of the key |
| `banjo` | Banjo | notes of the chord |
| `pizz` | Pizzicato strings | notes of the chord |

### bass

Everything that holds the bottom. Digits are degrees above the chord root.

| id | instrument | digits are |
|---|---|---|
| `ubass` | Upright bass | degrees above the chord root |
| `fingerbass` | Finger bass | degrees above the chord root |
| `pickbass` | Picked bass | degrees above the chord root |
| `fretless` | Fretless bass | degrees above the chord root |
| `slap` | Slap bass | degrees above the chord root |
| `sub` | Sine sub | degrees above the chord root |
| `b808` | 808 bass | degrees above the chord root |
| `reese` | Reese bass | degrees above the chord root |
| `acid` | Acid bass | degrees above the chord root |
| `moog` | Ladder bass | degrees above the chord root |
| `fmbass` | FM bass | degrees above the chord root |
| `pluckbass` | Muted synth bass | degrees above the chord root |
| `contour` | Contour bass | degrees above the chord root |

### bowed

Solo strings and sections. Sustained; read melodies in the key.

| id | instrument | digits are |
|---|---|---|
| `violin` | Violin | degrees of the key |
| `viola` | Viola | degrees of the key |
| `cello` | Cello | degrees of the key |
| `contrabass` | Contrabass | degrees above the chord root |
| `strings` | String section | notes of the chord |
| `trem` | Tremolo strings | notes of the chord |

### brass

Lip-blown horns. Read melodies in the key.

| id | instrument | digits are |
|---|---|---|
| `trumpet` | Trumpet | degrees of the key |
| `mutetrumpet` | Muted trumpet | degrees of the key |
| `trombone` | Trombone | degrees of the key |
| `horn` | French horn | degrees of the key |
| `tuba` | Tuba | degrees above the chord root |
| `brass` | Brass section | notes of the chord |

### winds

Reeds, flutes, and whistles. Read melodies in the key.

| id | instrument | digits are |
|---|---|---|
| `flute` | Flute | degrees of the key |
| `clarinet` | Clarinet | degrees of the key |
| `oboe` | Oboe | degrees of the key |
| `bassoon` | Bassoon | degrees of the key |
| `sax` | Tenor saxophone | degrees of the key |
| `altosax` | Alto saxophone | degrees of the key |
| `panflute` | Pan flute | degrees of the key |
| `shakuhachi` | Shakuhachi | degrees of the key |
| `ocarina` | Ocarina | degrees of the key |
| `whistle` | Tin whistle | degrees of the key |
| `harmonica` | Harmonica | degrees of the key |

### voice

Sung and synthesized voices. `vowel=` chooses what they sing.

| id | instrument | digits are |
|---|---|---|
| `choir` | Choir aahs | notes of the chord |
| `oohs` | Choir oohs | notes of the chord |
| `voice` | Solo voice | degrees of the key |
| `chop` | Vocal chops | degrees of the key |
| `hum` | Humming | notes of the chord |
| `vocoder` | Vocoder | notes of the chord |

### lead

Monophonic synth voices for melodies and riffs.

| id | instrument | digits are |
|---|---|---|
| `saw` | Saw lead | degrees of the key |
| `square` | Square lead | degrees of the key |
| `pulse` | Pulse-width lead | degrees of the key |
| `sine` | Sine lead | degrees of the key |
| `tri` | Triangle lead | degrees of the key |
| `supersaw` | Supersaw | notes of the chord |
| `sync` | Sync lead | degrees of the key |
| `fmlead` | FM lead | degrees of the key |
| `chip` | Chip lead | degrees of the key |
| `glide` | Glide lead | degrees of the key |

### pad

Sustained synth beds. Read chords.

| id | instrument | digits are |
|---|---|---|
| `warm` | Warm pad | notes of the chord |
| `stringpad` | String-machine pad | notes of the chord |
| `glass` | Glass pad | notes of the chord |
| `choirpad` | Choir pad | notes of the chord |
| `sweep` | Sweep pad | notes of the chord |
| `airpad` | Air pad | notes of the chord |
| `shimmer` | Shimmer pad | notes of the chord |
| `poly` | Chorus poly synth | notes of the chord |
| `drone` | Analog drone | degrees above the chord root |

### pluck

Short synth notes for arpeggios and sequences. Digits pick notes of the voiced chord.

| id | instrument | digits are |
|---|---|---|
| `pluck` | Synth pluck | notes of the chord |
| `sinepluck` | Sine pluck | notes of the chord |
| `pulsepluck` | Pulse pluck | notes of the chord |
| `bell` | FM bell | notes of the chord |
| `glasspluck` | Glass pluck | notes of the chord |
| `stab` | Chord stab | notes of the chord |
| `celestial` | Celestial harp | notes of the chord |
| `blip` | Sequencer blip | notes of the chord |

### drums

Kits. Written as lanes of steps, or `~idiom`.

| id | instrument | digits are |
|---|---|---|
| `kit` | Studio kit | loudness of a hit |
| `brushes` | Brush kit | loudness of a hit |
| `k808` | 808 kit | loudness of a hit |
| `k909` | 909 kit | loudness of a hit |
| `k80s` | Eighties machine kit | loudness of a hit |
| `klofi` | Dusty kit | loudness of a hit |
| `perc` | Hand percussion | loudness of a hit |

### field

Recorded-world textures that loop quietly: `air:rain` then `air:x` in a scene.

| id | instrument | digits are |
|---|---|---|
| `surf` | Surf | None |
| `rain` | Rain | None |
| `wind` | Wind | None |
| `brook` | Brook | None |
| `birds` | Birds | None |
| `insects` | Night insects | None |
| `fire` | Fire | None |
| `vinyl` | Vinyl crackle | None |
| `hiss` | Tape hiss | None |

## Drum lanes

A kit part is written lane by lane: `drums.k:x---x---x---x---`. Step characters: `x` hit, `X` accent, `o` ghost, `1`–`9` exact loudness, `r` double, `t` triple, `f` flam, `-` or `.` nothing.

| lane | sound |
|---|---|
| `k` | Kick |
| `s` | Snare |
| `c` | Clap |
| `r` | Rim |
| `h` | Closed hat |
| `o` | Open hat |
| `p` | Pedal hat |
| `lt` | Low tom |
| `mt` | Mid tom |
| `ht` | High tom |
| `rd` | Ride |
| `rb` | Ride bell |
| `cr` | Crash |
| `sh` | Shaker |
| `tb` | Tambourine |
| `cb` | Cowbell |
| `cl` | Clave |
| `wb` | Woodblock |
| `tr` | Triangle |
| `cgl` | Low conga |
| `cgh` | High conga |
| `bgl` | Low bongo |
| `bgh` | High bongo |
| `gu` | Guiro |
| `sn` | Finger snap |
| `tk` | Taiko |
| `rise` | Riser |
| `fall` | Downlifter |
| `imp` | Impact |
| `rev` | Reverse cymbal |
| `nz` | Noise burst |

## Effects on a part

Written after the instrument: `keys:epiano.cho30.rev25`. They are applied in this order whatever order they are written in. A value can sweep across a scene: `pad.lp:400~9000`.

| word | value | what it does |
|---|---|---|
| `hp` | Hz | high-pass filter; removes everything below |
| `lp` | Hz_resonance | low-pass filter; closes the top. Sweep it with lp300~8000 |
| `lo` | dB | low shelf at 200 Hz |
| `mid` | dB | bell at 1 kHz |
| `hi` | dB | high shelf at 5 kHz |
| `tone` | -100..100 | tilt: negative is darker and warmer, positive brighter and thinner |
| `drive` | 0..100 | saturation, from tape warmth to fuzz |
| `crush` | 0..100 | bit and sample-rate reduction |
| `comp` | 0..100 | compression; evens out a dynamic part |
| `cho` | 0..100 | chorus; thickens and widens |
| `pha` | 0..100 | phaser; slow swirling notches |
| `fla` | 0..100 | flanger; metallic jet sweep |
| `rotary` | 0..100 | rotating speaker |
| `wow` | 0..100 | tape pitch drift and flutter |
| `trem` | depth_division | tremolo locked to the beat; trem40_8 pulses in eighths |
| `stut` | division_depth | rhythmic gate; stut16 chops a held sound into sixteenths |
| `apan` | depth_bars | auto-pan; apan60_2 crosses the stereo field every two bars |
| `duck` | depth_division | ducks under the kick (sidechain pump); duck50_4 pumps on every beat even with no kick |
| `wide` | 0..200 | stereo width; 0 is mono, 100 unchanged |
| `pan` | -100..100 | position, left to right |
| `vol` | dB | level offset after automatic balancing |
| `rev` | 0..100 | send to the space (reverb) |
| `dly` | 0..100 | send to the echo (tempo delay) |
| `grain` | 0..100 | send to the cloud (granular smear) |

## Sound design on a part

These reshape the instrument itself: `lead:saw.cut900.res40.atk80`.

| word | what it sets |
|---|---|
| `cut` | filter cutoff in Hz |
| `res` | filter resonance 0–100 |
| `env` | filter envelope depth 0–100 |
| `atk` | attack in ms |
| `dec` | decay in ms |
| `sus` | sustain level 0–100 |
| `rel` | release in ms |
| `det` | detune between voices in cents |
| `uni` | stacked voices 1–9 |
| `sub` | sub-octave sine 0–100 |
| `nz` | noise or breath 0–100 |
| `vib` | vibrato depth in cents |
| `port` | glide time in ms |
| `pw` | pulse-width movement 0–100 |
| `bright` | pick or hammer brightness 0–100 |
| `fmx` | FM index 0–100 |
| `vowel` | vowel or vowels to sing: a e i o u m, e.g. vowel=ai |

Not every instrument has every control: a synth voice has a filter to open, a piano does not. The effects `lp`, `hp`, `cho`, and `wow` work on anything, and the check names a word that does nothing where it is written.

| instruments | the words that change them |
|---|---|
| `pulse` `stringpad` `drone` `pluck` | `cut` `res` `env` `atk` `dec` `sus` `rel` `det` `uni` `sub` `nz` `vib` `port` `pw` |
| `fretless` `sub` `b808` `reese` `acid` `moog` `saw` `square` `sine` `tri` `supersaw` `sync` `chip` `warm` `sweep` `shimmer` `stab` `blip` | `cut` `res` `env` `atk` `dec` `sus` `rel` `det` `uni` `sub` `nz` `vib` `port` |
| `accordion` `violin` `viola` `cello` `contrabass` `strings` `trem` `trumpet` `mutetrumpet` `trombone` `horn` `tuba` `brass` `flute` `clarinet` `oboe` `bassoon` `sax` `altosax` `panflute` `shakuhachi` `ocarina` `whistle` `harmonica` `choir` `oohs` `voice` `chop` `hum` `vocoder` `choirpad` | `atk` `dec` `sus` `rel` `det` `uni` `nz` `vib` `bright` `vowel` |
| `organ` `church` | `atk` `dec` `sus` `rel` `det` `uni` `nz` `vib` `vowel` |
| `wurli` `fmbass` `fmlead` `glass` `bell` | `atk` `dec` `sus` `rel` `fmx` |
| `clav` `harpsi` `nylon` `steel` `clean` `jazzgtr` `muted` `crunch` `shoegaze` `harp` `koto` `sitar` `banjo` `pizz` `ubass` `fingerbass` `pickbass` `slap` | `cut` `dec` `rel` `bright` |
| `piano` `upright` | `rel` `det` `bright` |
| `celesta` `toypiano` `vibes` `marimba` `xylo` `glock` `kalimba` `musicbox` `bells` `steelpan` `bowls` `gamelan` | `atk` `rel` `bright` |
| `epiano` `dx` `pluckbass` `contour` `glide` `airpad` `poly` `sinepluck` `pulsepluck` `glasspluck` | `atk` `rel` `port` |
| `celestial` | `atk` `rel` |
| `kit` `brushes` `k808` `k909` `k80s` `klofi` `perc` `surf` `rain` `wind` `brook` `birds` `insects` `fire` `vinyl` `hiss` | none |

## Performance on a part

| word | what it sets |
|---|---|
| `vel` | how hard it plays, percent (100) |
| `oct` | shift by octaves: oct1, oct-1 |
| `reg` | the MIDI pitch its register centres on (60 is middle C) |
| `gate` | how much of each written note is held, percent; gate0 lets notes ring |
| `vo` | chord voicing: close open shell rootless quartal power triad full cluster |
| `n` | how many notes a chord voicing has, 1–8 |
| `strum` | milliseconds between the notes of a strummed chord |
| `lag` | play this many milliseconds late (negative: early) |
| `frame` | what digits mean: k = degrees of the key, r = degrees above the chord root, v = notes of the voiced chord |

## Spaces

`space=hall` sets the room every part sends to with `rev`. Adjust it: `space=hall.decay40.damp60` (`size` 0–120, `decay` tenths of a second, `damp` 0–98, `pre` ms, `mod` 0–100, `shim` 0–100 octave shimmer, `lo` Hz).

| space | character |
|---|---|
| `room` | a small dry room; glue without a tail |
| `studio` | a tight live room |
| `plate` | bright, dense, and smooth; vocals, snares, synth pop |
| `hall` | a concert hall; the default |
| `cathedral` | very long stone tail; ambient and choral |
| `dark` | a long tail with no top; dub, lo-fi, deep house |
| `shimmer` | a hall whose tail climbs an octave; ambient, post-rock |
| `bloom` | a slow swelling wash that all but freezes; drones |

## Transitions

A scene ends the way its `into:` says. Combine with dots: `into:build.drop`.

| word | what happens |
|---|---|
| `crash` | a crash cymbal on the next downbeat |
| `fill` | a drum fill across the last two beats, landing on a crash |
| `build` | a snare roll that doubles in speed under a riser; build2 or build4 for more bars |
| `rise` | a noise riser and reverse cymbal across the last bar |
| `drop` | everything stops for the last beat, then an impact on the downbeat |
| `stop` | everything stops for the last beat |
| `fall` | a downward sweep out of the next downbeat |
| `fade` | the scene fades to silence; an ending |

## Drum idioms

`drums:~house` writes a whole kit pattern. Add or replace single lanes after it: `drums:~house;drums.sh:x-x-x-x-x-x-x-x-`.

| idiom | lanes |
|---|---|
| `~four` | `k:x---x---x---x---` |
| `~house` | `k:x---x---x---x---` `c:----x-------x---` `o:--x---x---x---x-` `h:53-453-453-453-4` |
| `~deep` | `k:x---x---x---x---` `r:----x--3----x---` `o:--6---6---6---6-` `sh:4264426442644264` |
| `~techno` | `k:X---x---x---x---` `h:--x---x---x---x-` `c:----x-------x---` `sh:2424242424242424` |
| `~disco` | `k:x---x---x---x---` `s:----x-------x---` `o:--x---x---x---x-` `h:64-464-464-464-4` |
| `~synthpop` | `k:x---x---x---x---` `s:----X-------X---` `h:x-6-x-6-x-6-x-6-` |
| `~motorik` | `k:x---x---x-x-x---` `s:----x-------x---` `h:x-x-x-x-x-x-x-x-` |
| `~trance` | `k:x---x---x---x---` `c:----x-------x---` `o:--x---x---x---x-` `h:x-x-x-x-x-x-x-x-` `sh:3535353535353535` |
| `~rock` | `k:x-------x-x-----` `s:----x-------x---` `h:x-x-x-x-x-x-x-x-` |
| `~pop` | `k:x-----x-x-------` `s:----x-------x---` `h:x-6-x-6-x-6-x-6-` |
| `~citypop` | `k:x-----x-x--x----` `s:----x-------x---` `h:x-5-x-5-x-5-x-5-` `o:--------------6-` |
| `~funk` | `k:x--x--x---x--x--` `s:----x--2-2--x--2` `h:x5x5x5x5x5x5x5x5` |
| `~boombap` | `k:x------x--x-----` `s:----x-------x---` `h:x-6-x-6-x-6-x-6-` |
| `~lofi` | `k:8------6--7-----` `s:----7-------7--2` `h:6-3-5-3-6-3-5-4-` |
| `~breaks` | `k:x-x-------xx----` `s:----x--2-2--x---` `h:x-x-x-x-x-x-x-x-` |
| `~ballad` | `k:x---------x-----` `r:----x-------x---` `h:5-3-5-3-5-3-5-3-` |
| `~strut` | `k:x-x-------x--x--` `s:----X--3-3-3X--3` `h:x5x5x5x5x5x5x5-5` `o:--------------x-` |
| `~bap` | `k:x--x------x-----,x-x-------x--x--` `s:----x-------x---` `h:x-6-x-6-x-6-x-6-` |
| `~indie` | `k:x---x---x---x---` `s:----x-------x---` `h:x-x-x-x-x-x-x-x-` |
| `~anthem` | `k:x-----x-x-------` `s:----X-------X---` `rd:x-x-x-x-x-x-x-x-` `cr:x---------------,----------------,----------------,----------------` |
| `~postrock` | `k:x-------x-------` `lt:x--x--x-x--x--x-` `rd:x---x---x---x---` |
| `~half` | `k:x---------x-----` `s:--------x-------` `h:x-5-x-5-x-5-x-5-` |
| `~trap` | `k:x------x--x-----,x-----x---x--x--` `c:--------x-------` `h:x-x-x-x-x-xtx-x-,x-x-x-xrx-x-x-rr` `o:----------------,------------6---` |
| `~drill` | `k:x--x------x-----,x-----x--x------` `s:--------x-------,--------x-----x-` `h:x--x--x-x--x--x-` |
| `~dnb` | `k:x---------x-----` `s:----x-------x---` `h:x-x-x-x-x-x-x-x-` `sh:-3-3-3-3-3-3-3-3` |
| `~jungle` | `k:x-x-------x-----,x-----x---x-----` `s:----x--x-x--x---,----x-----x-x-x-` `h:x-x-x-x-x-x-x-x-` |
| `~garage` | `k:x---------x--x--` `s:----x-------x---` `h:x-x5-x5-x-x5-x5-` |
| `~footwork` | `k:x--x--x-x--x--x-` `c:----x-------x---` `h:x-x-x-xxx-x-x-xx` |
| `~bossa` | `k:x-----x-x-----x-` `r:x--x--x---x--x--` `h:x-x-x-x-x-x-x-x-` |
| `~samba` | `k:x--xx--xx--xx--x` `sh:x5x7x5x7x5x7x5x7` `tb:--x---x---x---x-` `r:x-x--x-x-x-x--x-` |
| `~son` | `k:---x--x----x--x-` `cl:x--x--x---x-x---` `cgh:--x---xx--x---xx` `cb:x-x-x-x-x-x-x-x-` |
| `~dembow` | `k:x---x---x---x---` `s:---x--x----x--x-` `h:x-x-x-x-x-x-x-x-` |
| `~afro` | `k:x-----x---x-----` `r:---x--x----x--x-` `sh:x-xxx-xxx-xxx-xx` `cgl:------x-------x-` |
| `~onedrop` | `k:--------x-------` `r:--------x-------` `h:x-xxx-xxx-xxx-xx` |
| `~steppers` | `k:x---x---x---x---` `r:--------x-------` `h:--x---x---x---x-` |
| `~salsa` | `cb:X-5-x-5-X-5-x-5-` `cl:x--x--x---x-x---` `cgh:3-3-8-3-3-3-----` `cgl:------------7-7-` `k:------5-------6-` |
| `~cascara` | `r:x-x-xx-x-xx-x-x-` `cl:x--x--x---x-x---` `cgh:3-3-8-3-3-3-----` `cgl:------------7-7-` `k:------5-------6-` |
| `~cumbia` | `k:x-------x-------` `gu:7-447-447-447-44` `cgh:----8-------8---` `cgl:--------------6-` `r:------5-------5-` |
| `~merengue` | `k:x---x---x---x---` `gu:7353735373537353` `cgh:------x-----x-6x` `cgl:x-------x-------` |
| `~afrobeat` | `k:x-----x---x-----` `s:----x--2--2-x---` `h:x-x5x---x-x5x---` `o:------x-------x-` `sh:4242424242424242` |
| `~amapiano` | `k:7---6---7---6---` `c:----x-------x---` `sh:4635463546354635` `r:------x--x----x-` |
| `~rockers` | `k:x-------x-------` `r:--------x-------` `h:x-xxx---x-xxx---` `o:------x-------x-` |
| `~ska` | `k:x-------x-------` `s:----x-------x---` `h:--x---x---x---x-` `p:x---x---x---x---` |
| `~bodhran` | `lt:8-3-6-3-7-3-6-36` `cgl:--4---4---4-4-4-` |
| `~swing` | `rd:x--x-xx--x-x` `p:---x-----x--` `k:2-----2-----` |
| `~brush` | `s:4-34-34-34-3` `p:---x-----x--` `k:2-----------` |
| `~shuffle` | `k:x-----x-----` `s:---x-----x--` `h:x-xx-xx-xx-x` |
| `~sixeight` | `k:x-----` `s:---x--` `h:x5x7x5` |
| `~waltz` | `k:x-----` `h:--x-x-` `r:----4-` |
| `~pulse` | `k:x---x---x---x---` `h:--4---4---4---4-` |
| `~heartbeat` | `k:x--6------------` |
| `~ticks` | `h:4-2-3-2-4-2-3-2-` `r:------------3---` |
| `~taiko` | `tk:X--x--x-X--x-xx-` `wb:--x---x---x---x-` |

## Part idioms

A named figure that follows the chords. Each adapts to what the part reads (chord notes, root degrees, or key degrees).

| idiom | written out |
|---|---|
| `~hold` | `Vx` `R1` `K1` |
| `~whole` | `Vx` `R1` |
| `~halves` | `Vx-x-` `R1-1-` |
| `~roots` | `R1-1-1-1-` |
| `~eighths` | `R11111111` `Vxxxxxxxx` |
| `~pump` | `R.1.1.1.1` `V.x.x.x.x` |
| `~octaves` | `R1u11u11u11u1` |
| `~fifths` | `R1-5-1-5-` |
| `~walk` | `R135bn1,1356,8765,321bn1` |
| `~two` | `R1-5-` |
| `~bossa` | `R1--51--5` `Vx-.x-x.x,.x-x.x-.` |
| `~tumbao` | `R..-5-.n1-,-.-5-.n1-` |
| `~dub` | `R1--.3-5.1--.....` |
| `~synth` | `R1.1u1.1.11.1u1.1u11` |
| `~drive` | `R1111111111111111` |
| `~slide` | `R1------.1--p3--p1-` |
| `~gallop` | `R1-111-111-111-11` `Vx-xxx-xxx-xxx-xx` |
| `~stabs` | `Vx--x--x-` `R1--1--1-` |
| `~offbeat` | `V.x.x.x.x` `R.1.1.1.1` |
| `~skank` | `V.qU.qU.qU.qU` |
| `~charleston` | `Vx..qx....` |
| `~push` | `Vx-----x---------,--x-----x-------` |
| `~clave` | `Vx--x--x---x-x---` |
| `~tresillo` | `Vx--x--x-` `R1--1--1-` |
| `~chop` | `V.qx.qx.qx.qx` |
| `~strum` | `VD-DU-UDU` |
| `~folk` | `VD--D-UDU` |
| `~ballad` | `VD---D-DU` `R1---5-1-` |
| `~up` | `V1234` |
| `~down` | `V4321` |
| `~updown` | `V12343212` |
| `~alberti` | `V1323` |
| `~broken` | `V1-3-2-4-` |
| `~roll` | `V1235321.` |
| `~cascade` | `Vu4u3u2u14321d4d3d2d1....` |
| `~ostinato` | `V1.31.31.1.31.31.` |
| `~phase3` | `V1231231231231231,2312312312312312,3123123123123123` |
| `~phase5` | `V1234512345123451,2345123451234512,3451234512345123,4512345123451234,5123451234512345` |
| `~phase7` | `V1352461135246113,5246113524611352,4611352461135246,1135246113524611` |
| `~pedal` | `K1` `R1` |
| `~drone` | `K1+5` `R1+5` `Vx` |

## Limits

A score plays for at most 30 minutes and 120,000 notes, a form names at most 1,000 scenes, and one note is held for at most 96 seconds. Past a limit the piece is cut there and the check says so.

## Scales

`key=D.dor`. A bare letter is major, `m` is minor: `key=F`, `key=Cm`.

`maj` `dor` `phr` `lyd` `mix` `min` `loc` `hm` `mm` `hmaj` `phd` `dh` `lydd` `alt` `pent` `mpent` `blues` `whole` `oct` `hira` `insen` `yo` `ryukyu` `pelog` `chrom`

## Styles the composer knows

`vapor-music new --style club --with jazz` crosses two.

| style | what it is |
|---|---|
| `club` | Deep house built on interlocking arpeggios, a muted bass and a slow pad. The house style. |
| `ambient` | No pulse. Long pads, a few plucked notes, bowls and weather. |
| `citypop` | Late-seventies Tokyo: electric piano, slap and contour bass, bright sevenths and a lead that sings. |
| `lofi` | Dusty swung drums, a felt piano or electric piano, tape wobble, vinyl underneath. |
| `synthwave` | Gated snare, an eighth-note ladder bass, pulse arpeggios and a saw lead over wide string pads. |
| `techno` | One chord, a hard kick and a filter that never stops moving. |
| `dnb` | Fast broken drums against half-speed harmony: a Reese bass, glassy pads, a bell line. |
| `trap` | Half-time: rolling hats, a clap on three, a long sliding 808 and a bare minor-key melody. |
| `jazz` | A swinging quartet: brushes, walking bass, rootless piano comping and a horn. |
| `bossa` | Nylon guitar comping against a soft clave, an upright bass on one and five, a breathy melody. |
| `shoegaze` | A wall of overdriven guitar and reverb with a soft melody buried in it. |
| `folk` | A strummed steel-string, an upright bass and one plain tune. |
| `chamber` | Independent lines for strings and winds over a moving bass, in the manner of a baroque trio. |
| `baroque` | Bach and Handel: a fugue, an invention or a dance, voices that imitate each other over a walking continuo bass. |
| `classical` | Haydn and Mozart: a singing tune in balanced phrases over an Alberti bass, a sonata, a minuet and trio, a rondo. |
| `romantic` | Chopin and Schumann: a singing melody over wide arpeggios, chromatic harmony, a nocturne or a song without words. |
| `impressionist` | Debussy and Ravel: parallel ninth chords, whole steps and modes, harp and flute in a soft haze. |
| `renaissance` | Palestrina and Byrd: four voices in modal polyphony, points of imitation, suspensions at the cadence. |
| `process` | Reich, Glass and Pärt: interlocking ostinatos on mallets and piano, slow harmony, a long line floating above. |
| `minimal` | Mallets and pianos repeating short cells that slip against each other. |
| `dub` | A one-drop, a heavy melodic bass, organ on the offbeat, and everything thrown into the echo. |
| `disco` | Four on the floor with open hats, octave bass, clavinet, string lines and brass stabs. |
| `cinematic` | Strings, horns and choir over low drums: slow harmony that swells. |
| `chiptune` | Three square waves and a noise channel. |
| `gamelan` | Paired bronze, bowls and kalimba in a five-note scale, struck in interlocking patterns. |
| `latin` | Salsa, son, cumbia, merengue and latin jazz: the clave, a piano montuno, a tumbao bass that anticipates the chord, congas and bell, brass mambos. |
| `afro` | Afrobeat, highlife and amapiano: interlocking guitars over polyrhythmic drums and percussion, a hypnotic bass, horn riffs or a log-drum bass. |
| `funk` | A sixteenth-note groove on the one: ghosted snare, slap or finger bass, clavinet, a choppy muted guitar and horn stabs. |
| `rock` | Drums, electric bass and guitars: anthems with power chords, indie with ringing picked lines, ballads, and post-rock that builds slowly to a wall. |
| `hiphop` | Boom bap: hard swung drums, a looped phrase of keys or horns that sounds sampled, and a deep bass on the kick. |
| `reggae` | The skank on the off-beat, a one-drop or rockers beat, a melodic bass with room on the one, and the organ bubble. |
| `celtic` | Irish and Scottish tunes: reels and hornpipes on fiddle and whistle over a bodhran and a strummed guitar, or a slow air over harp. |
