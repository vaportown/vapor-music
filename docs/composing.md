# Composing

How to write music in the [score language](language.md) that is worth hearing. The language will play anything you write; this is about choosing what to write. Six complete scores that follow these notes are in [examples/tracks.mjs](../examples/tracks.mjs).

## The short version

1. **Decide the feeling first**, then tempo, key, and three to six parts. Fewer parts, each with one distinct job, beats more parts.
2. **Write one scene that already sounds good on a loop.** Four or eight bars: chords, a groove, a bass that locks to the kick, one thing in the middle, and one thing on top.
3. **Make the rest by subtraction and substitution.** Every other scene inherits from that one: take parts away for the intro and the break, change the chords for the B section, and add one new line for the peak.
4. **Order the scenes so the energy has a shape**: begin sparse, arrive, leave, arrive bigger, and end.
5. **Let each scene end on purpose** with `into:`: a fill, a build, a drop, or a fade.
6. **Check it** (`vapor-music check <url>`) and fix every warning.

## Feeling to tempo and key

| Feeling | Tempo | Key and scale | Harmony |
|---|---|---|---|
| quiet, floating | 55–80 | major, Lydian (`C.lyd`) | two chords, held; add 9ths and ♯11 |
| warm, nostalgic | 70–95 | major with borrowed minor iv; Mixolydian | `Imaj9,vi9,IVmaj9,ivm6` |
| cool, late-night | 85–125 | Dorian (`D.dor`), minor 9ths | `i9,IV9` vamp; `i9,bVII13` |
| driving, hypnotic | 120–135 | minor, Phrygian | one chord, or two a semitone or whole tone apart |
| euphoric | 124–140 | major or relative minor | `vi,IV,I,V`; `IV,V,vi,I` |
| tense, dark | 60–90 or 140–175 | Phrygian, harmonic minor (`A.hm`), Locrian | `i,bII`; `i,bVI,V7` |
| playful | 100–130 | major, pentatonic | `I,IV,V,I` with 6ths; secondary dominants |
| sad, open | 60–90 | natural minor, Aeolian | `i,bVI,bIII,bVII`; `i,v,bVI,iv` |

Sharps make brighter keys and flats darker ones only by habit; choose the key for the instruments. Bass sounds fullest when the tonic is between E and A; melodies sing between middle C and the C above.

## Harmony

- **Color beats complexity.** A bare triad sounds thin next to sevenths and ninths. Prefer `m9`, `maj9`, `13`, `sus`, `6`, and `add9` to unadorned triads, and let the voicing engine do the rest: it keeps common notes and moves the others by step.
- **Harmonic rhythm is a dial.** One chord for the whole scene is hypnotic. One a bar is a song. Two a bar (`C.G`) pushes forward. Slow the harmony when the rhythm is busy and the other way round.
- **A loop needs one surprise.** Three expected chords and one borrowed: `ivm6` or `bVII13` in major; `IV` (Dorian) or `bII` (Phrygian) in minor; a `V7b9` to come home.
- **The B section goes somewhere.** Start it on a chord the A section did not use (`IV`, `bVI`, `ii`), or move to the relative key, and finish it on something that wants to return (`V7`, `Vsus`, `bVII`).
- **A bass note can change a chord without changing it.** `C_E` and `F_G` make a line out of the bass. A held bass under moving chords (`C,F_C,G_C,C`) is a pedal: steady above, tension below.
- **Key changes are an event.** Up a whole tone or a minor third for the last chorus (`key:` in a scene). Use once.

## Rhythm

- **Kick and bass are one instrument.** Either the bass plays with the kick, or it plays in the gaps the kick leaves (`~pump` is the off-beat). Do not let both be busy at once.
- **Leave holes.** A groove is defined by where nothing plays. If every sixteenth has a note somewhere, take some out.
- **Syncopate one layer at a time.** A straight kick lets the bass push (`n1` on the last eighth lands the next chord early). A syncopated kick wants a simple bass.
- **Ghost notes and accents make a pattern breathe**: `o` and digits in drum lanes, `g` and `a` on notes. A hi-hat written `53-453-4` grooves; `xxxxxxxx` is a machine.
- **Swing by style**: house and techno 50–54 (`shuffle`), hip-hop 54–62, garage 56–60, jazz 62–67 (`swing`).
- **Different lengths phase.** A three- or five-step figure against a four-beat bar (`~phase3`, `~phase5`, `~phase7`), or a three-bar clip against a four-bar clip over `bars:12`, keeps changing its accent and never tires. Two of them of different lengths, left and right, is the whole of a track.
- **Density runs opposite to tempo.** At 170 the harmony and bass move slowly; at 70 the hats can run in sixteenths and triplets.

## Melody

- **A motif is two to five notes with a rhythm.** State it, repeat it, change its ending, then answer it. Four bars: idea, idea again, idea higher or altered, and close.
- **Chord notes on strong beats, steps between them.** The 3rd, 7th, and 9th of the chord are the expressive ones; the root is where a phrase rests.
- **Leap, then step back the other way.** One leap a phrase. The highest note happens once, about two thirds of the way through.
- **Rests are part of the tune.** Start phrases off the beat (`..5-3-1-`), end them early, leave a bar empty for another part to answer.
- **Sing it.** A line that could not be sung in one breath is two lines.
- **Counter-lines move when the tune holds** and hold when it moves, in a different register.

Melody digits are degrees of the key, so the same clip follows a key change. `u` and `d` move a note an octave; `s` and `b` bend it for a passing or blue note (`b3` in major, `s4` anywhere).

## Arrangement

Give every part one job and one register. A full arrangement has at most one of each:

| Job | Register | Typical instruments | Notation |
|---|---|---|---|
| time | None | a kit | `~idiom` plus one or two lanes of your own |
| bottom | E1–E3 | `sub contour fingerbass ubass moog` | root degrees |
| bed | C3–C5 | pads, organ, strings, choir | `x` held |
| motion | C4–C6 | plucks, arps, guitar, piano | idioms, voicing digits |
| voice | C4–C6 | lead, wind, brass, voice, mallets | a melody in `K` |
| air | above, or noise | bells, shaker, a field recording | sparse |

- **Subtract to build.** The intro is the main scene with most parts silent (`Intro=A;drums:.;bass:.`). The break removes the bottom and the time. The peak is everything plus one new thing.
- **Something changes every four or eight bars**: a part enters, a filter opens (`pad.lp:400~9000`), the arp goes up an octave (`arp.oct:1`), a fill.
- **Contrast makes size.** A peak sounds big because the break before it was small (`energy:55`, no drums), not because it is louder.
- **A form that works**: `Intro.A.A.B.A.Break.Peak.B.Peak.Out`. For a song: `Intro.Verse.Chorus.Verse.Chorus.Bridge.Chorus.Chorus.Out`. For ambient: three or four long scenes that differ by one layer each.
- **Drum entrances.** Try letting the groove arrive on its first downbeat. To foreshadow it, quote a rim, kick, or hat from that groove in the last bar of the intro, such as `drums.o:.,.,.,------6-`. A last-beat rest (`into:stop`) gives the downbeat space. Save a rolling build or a full-kit fill for a bigger change.

## Sound

- **Choose instruments that do not fight.** One sustained thing and one percussive thing in each register. A pad, an organ, and strings in the same octave make mud; move one with `oct1` or leave it out.
- **The room is the genre.** `room` and `studio` for funk, hip-hop, and jazz; `plate` for pop, soul, and synth-pop; `hall` for house and orchestral; `dark` for dub and deep house; `cathedral`, `shimmer`, and `bloom` for ambient.
- **Send amounts**: bass and kick dry; chords `rev10`–`25`; leads `rev20`–`40` with some `dly`; ambient anything up to `rev80`. More reverb pushes a part back; less brings it forward.
- **Echo is rhythm.** `8d` (dotted eighth) fills the gaps of a simple line with a cross-rhythm; `4` is spacious; `16` is a slapback thickener. Send only one or two parts.
- **Filters and swells are arrangement.** Open a low-pass across a build (`lp:300~8000`) or swell strings across a scene (`vol:-12~0`); close one across an outro. A part that enters filtered and opens over eight bars arrives gradually.
- **`duck` makes room for the kick.** `duck30`–`50` on bass, pads, and long chords in dance music gives the pumping breath; none of it in acoustic styles.
- **Wear**: `master=tape25` and `drums:klofi.lp7000` and `wow` on keys for lo-fi; `crush` on drums for grit; `drive` on bass or organ for weight.
- **Width**: chords and arps are placed left and right automatically; bass and lead stay centered. `cho` widens a mono sound; do not put it on bass.
- **Do not chase loudness.** Balance and final level are automatic. Use `vol` only to move a part out of its usual place: `vol-3` for a part that should be felt and not heard.

## Voices

Six instruments sing. They are synthesized, so they sing vowels and not words.

| Instrument | Use |
|---|---|
| `choir`, `oohs`, `hum` | beds: write `x` and hold. `hum` is closed-mouthed and sits under anything |
| `voice` | a solo line. `vowel=a` (or `e i o u`), or several to move between them through each note: `vowel=ai`, `vowel=ou` |
| `chop` | short sampled-vocal stabs: write short notes (`q5.q5..q3.`), send to the echo, and keep it quiet and sparse |
| `vocoder` | chords with a robotic vowel edge: write it like a pad, or rhythmically like keys |

A sung line wants a narrow range (an octave), long notes, rests to breathe, and plenty of `rev` and a little `dly`. One voice at a time carries; chops are seasoning, two or three in a phrase.

## Styles

Starting points, not rules. Tempo, the kit and its idiom, the bass, and what makes the style itself.

| Style | Tempo | Drums | Bass | Signature |
|---|---|---|---|---|
| deep house | 118–124 | `k909` `~deep` | `contour` `~pump` | minor 9th stabs, `dark` or `hall`, everything ducked |
| house | 122–128 | `k909` `~house` | `pluckbass` `~octaves` | piano or organ stabs, open hat on the off-beat |
| techno | 128–138 | `k909` `~techno` | `acid` or `moog`, one note | one chord, a filter that never stops moving |
| trance | 132–140 | `k909` `~trance` | `sub` `~pump` | `supersaw` chords, `~up` arps, long `build4` |
| drum and bass | 165–176 | `klofi` `~dnb` | `sub` or `reese`, long notes | slow harmony, pads, half-speed melody |
| garage | 128–136 | `k909` `~garage` | `sub`, gaps | `shuffle=56`, chopped voices, organ |
| trap | 130–150 | `k808` `~trap` | `b808` gliding (`p`) | half-time, bells or `musicbox`, and minor |
| boom bap | 84–96 | `klofi` `~boombap` | `ubass` or `fingerbass` | `shuffle=58`, jazz chords, `vinyl` |
| lo-fi | 70–86 | `klofi` `~lofi` | `ubass` | `wurli` or `epiano`, `tape`, `nylon` |
| neo-soul | 68–92 | `kit` `~half` | `fingerbass` behind the beat (`lag15`) | `epiano` 9ths and 13ths, `human=30` |
| funk | 96–112 | `kit` `~funk` | `slap` or `fingerbass`, sixteenths | `clav`, `muted` guitar, 9th chords, `room` |
| disco | 112–124 | `kit` `~disco` | `fingerbass` `~octaves` | `strings` lines, `wurli`, open hats |
| city pop | 96–112 | `k80s` `~citypop` | `contour` or `slap` | maj7 and 13sus chords, `dx`, and sax or `voice` |
| synthwave | 84–110 | `k80s` `~synthpop` | `fmbass` `~eighths` | `warm` pad, `pulse` lead, `plate` |
| pop | 96–124 | `kit` `~pop` | `fingerbass` `~roots` | four chords, a hook, a bigger chorus |
| rock | 110–150 | `kit` `~rock` or `~anthem` | `pickbass` `~eighths` | `crunch` power chords (`vo=power`), `organ` |
| post-rock | 72–120 | `kit` `~postrock` | `pickbass` `~roots` | picked `clean` with `dly`, `glock`, a slow build to `crunch` |
| shoegaze | 80–120 | `kit` `~rock` | `pickbass` | `shoegaze` guitar wall, `shimmer`, buried `voice` |
| folk | 80–120 | none or `perc` | `ubass` `~two` | `steel` `~folk`, `whistle` or `voice`, and `room` |
| celtic reel | 96–120 | `perc` `~bodhran` | none, or an `accordion` drone | `violin` or `whistle` in running sixteenths, `steel` `~strum`, `harp` |
| bossa nova | 120–140 | `brushes` `~bossa` | `ubass` `~bossa` | `nylon` comping, maj7 and 6/9, and flute |
| son, salsa | 160–200 | `perc` `~salsa` or `~cascara` | `ubass` `~tumbao` | piano montuno, `~clave`, brass |
| cumbia | 88–108 | `perc` `~cumbia` | `ubass`, root and low fifth | guiro, off-beat `accordion` or guitar, a minor-key tune |
| afrobeat | 100–118 | `kit` `~afrobeat` | `fingerbass`, repeating | `muted` guitar ostinato, `brass` answers |
| amapiano | 108–116 | `kit` `~amapiano` | `b808` log drum, short gliding notes | `epiano` 9ths, a shaker, `sax` or `flute` |
| reggae, dub | 68–84 | `kit` `~onedrop` or `~rockers` | `fingerbass` `~dub` | `~skank` on the off-beat, `echo=8d.fb60`, `dark` |
| ska, rocksteady | 76–84 | `kit` `~ska` | `fingerbass` `~walk` | off-beat `piano` and guitar, `trumpet`, `swing=60` |
| jazz swing | 110–200 | `brushes` `~swing` | `ubass` `~walk` | `swing=66`, rootless piano, ii–V–I |
| ballad | 56–76 | `brushes` `~ballad` | `ubass` `~two` | `piano`, `strings`, one voice |
| chamber | 60–110 | none | `cello` | `violin`, `viola`, `flute`, `oboe`; counterpoint |
| baroque | 66–108 | none | `cello` or `bassoon`, walking | voices that imitate: a fugue, a canon, an invention; `harpsi` continuo |
| classical | 72–132 | none | `cello`, roots | a tune in four-bar phrases over `~alberti` piano; minuet in `meter=3.4` |
| romantic | 52–96 | none | `piano` or `contrabass` | a singing line over wide arpeggios (`~cascade`), chromatic chords, `human=26` |
| impressionist | 50–84 | none | `contrabass`, held | `harp` and `flute`, 6/9 and add9 chords moving in parallel, `cathedral` |
| renaissance | 56–84 | none | `choir` or `cello` | four `choir` voices in a mode, imitation, suspensions at the cadence |
| process | 96–144 | none | `cello`, held | `marimba` and `piano` ostinatos, slow chords, one long line |
| minimalism | 100–140 | none | None | `marimba`, `vibes`, `piano` in `~phase` figures |
| ambient | 50–80 | none | `drone` | pads, `bowls`, field recordings, `bloom` |
| cinematic | 60–100 | `perc` `~taiko` | `contrabass` | `strings` ostinato, `horn`, `build4` |
| chiptune | 120–160 | `k80s` | `tri` | `square` `~up` arps, `chip` lead, no reverb |
| gamelan | 60–100 | none | `bowls` | `gamelan`, `kalimba` interlocking, `key=…pelog` |

## Concert forms and devices

The concert styles write in forms of their own, and each form brings its meter. A baroque piece is a fugue, a canon, an invention, a dance in two halves, a passacaglia over a ground, or a chorale prelude. A classical piece is a sonata outline, a minuet and trio in three, a rondo, or a theme and variations. Romantic and impressionist pieces are in three parts or an arch. Renaissance pieces are motets and hymns. A prompt can name the form: `fugue`, `minuet`, `nocturne`, `motet`, `gigue`.

A section of a plan can carry up to four devices. Each one changes what the parts write:

| Device | What it writes |
|---|---|
| `fugue-exposition` | the subject alone, the answer a fifth up in the next voice, a countersubject against it, and a third entry, two bars apart |
| `canon` | the lead's line again in the next voice, two bars later, over a two-bar ground |
| `imitation`, `stretto` | a voice restates the opening a bar later, or half a bar later in every voice |
| `inversion`, `augmentation`, `diminution` | the opening upside down, at half speed in a lower voice, or at double speed |
| `contrary-motion`, `countersubject` | a second line that moves against the tune, or fills where it holds |
| `chorale` | four voices on a chord a beat, with no parallel fifths or octaves and the leading tone resolved |
| `suspensions` | inner voices hold over a chord change and fall a step onto the new chord |
| `ground-bass`, `pedal-point`, `walking-bass` | a repeating bass under changing voices, a held tonic or dominant, or a bass in steady beats |
| `hocket`, `call-response`, `unison`, `octave-doubling` | the tune shared between two parts, answered, or doubled |
| `ostinato`, `drone`, `stop-time`, `swell`, `solo-break`, `riser`, `drop` | a repeating figure, a held note, hits on the downbeat, a fade in, the band stopping for the tune, a rise into the next section, a build before this one |

Parts with the roles `voice2`, `voice3` and `voice4` are extra lines. Each sings in its own register, below the lead and above the bass.

## Hybrids

A new style is two known ones sharing something. To cross A and B:

1. **Find the shared axis.** Tempos that are equal, double, or half; a shared swing; a shared chord color.
2. **Take the rhythm section from one** (kit, idiom, bass, and tempo) **and the harmony and timbre from the other** (chords, scale, lead instruments, and room).
3. **Keep one element recognizably from each** so the ear can name both.
4. **One surprise per layer.** If the rhythm is strange keep the harmony simple, and the other way round.

Crosses that work: bossa nova comping over a deep-house kick; gamelan figures over trap 808s; a walking jazz bass under ambient pads; chamber strings on a drum-and-bass break; koto in a pentatonic scale over two-step garage (`Paper Crane Garage` in the examples); folk guitar with a techno pulse.

## Before sending

- Does every scene have `chords`? Does every part in a scene have a clip?
- Do the step counts in each bar divide the bar (4, 6, 8, 12, 16)?
- Is there a scene with fewer parts, and one with more?
- Does the bass stay out of the kick's way? Is anything in the same register as the melody?
- Is there one idea a listener could hum or tap?
- Does it end (`into:fade` or a last held chord)?
- `vapor-music check <url>` prints no warnings.
