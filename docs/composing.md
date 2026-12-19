# Composing

Build a piece around one phrase, then change who plays it, where it lands, and how it ends. [Play Lathe](https://vapor.town/music/v19.Lathe/tempo=152/key=E.phr/human=0/auto=off/master=glue42.pump60.recover115/drums:kimpact.comp68/bass:fuse.gate78.port62.fold24/a:blip.pan-38.warp77/b:pluck.reg56.pan38.port62/lead:shard.port90.vol-4/A=chords:i,i,i,bII;drums:~industrial;bass:~piston;a:~relay;b:~reply;into:brake/B=chords:i,i;drums:~overrun;b:~upcut;b.disp:86_170~900;into:cut/C=A;drums:~hardtechno;a:~coil;b:~spring;lead:K1-1.1-pu1-,.p5-.p1---;lead.lp:650~7400;into:chop8.cut/form=A.B.C.A) to hear a four-beat kick drop into a two-bar break. A low pluck slides up an octave over the drum roll, then rejoins its partner. See the [score language](language.md) and [complete scores](../examples/tracks.mjs).

## Hear a change in context

[Save Me a Seat](https://vapor.town/music#style-highlife) gives three guitarists different parts of one tune. Play the section called Pass. Listen once for the bell and once for the high guitar. In A, the guitarist waits more than half a bar before answering. In B, the player starts each of the first seven bars on a long A. Both versions keep the last reply.

Run these commands with the [installed CLI](../README.md). Open the two links they print. Drop `--part lead` to hear the same eight bars with the band.

```sh
vapor-music demo highlife a | vapor-music excerpt - --start 45 --end 52 --part lead
vapor-music demo highlife b | vapor-music excerpt - --start 45 --end 52 --part lead
```

Listen to the long A against the changing bass. It is the seventh of Bm7 and the sixth of C6. Holding that one pitch makes another player responsible for the change of color. If the ear loses the bell, try keeping A only in bars 45, 47, and 49.

### Ask an agent for another take

Keep the original score with the request. Use a fresh directory for these files.

```sh
vapor-music demo highlife notes
vapor-music demo highlife a > original.url
vapor-music brief - --section 8 --part lead --with-parts \
  --instruction "Hold A over Bm7 in bars 45, 47, and 49. Leave space for the bell over C6. Keep bar 52." \
  < original.url > request.json
```

Give the agent `request.json`. It contains the chords, the surrounding parts, and a reply template. Ask it to follow `format` and return the edited JSON as `take.json`. The numbers in the template identify this request. Keep them as written.

```sh
vapor-music propose - --context request.json --response take.json < original.url > take.url
vapor-music excerpt - --start 45 --end 52 < take.url
```

Count the bell strokes through the new entrance. Compare the end of bar 52 with the start of the next section in the full score. If the source has changed, create another brief from that version. To try this while playing, use the [Studio editor](https://github.com/vaportown/vapor-music/blob/v2.15.1/desktop/README.md#ask-for-a-take).

For a dense transcription, select the bars you want to change. On this score, add `--start 45 --end 48` to the brief command to send the first four bars of Pass. The CLI and Studio check that the example fits before you ask for a reply. Keep the request within 128 KiB. The agent can change up to 4,096 characters per clip, with 8 KiB for the entire reply.

Use regular UTF-8 files for `--context` and `--response`. To pipe the reply to `propose`, pass the score as a link and use `--response -`. Only one input can use `-`.

### Try another sound

Use the same `original.url`. Keep the guitar notes and ask for a sense of distance as the phrase ends.

```sh
vapor-music brief - --section 8 --part lead --sound \
  --instruction "Pull the guitar back into the room as the bell comes forward." \
  < original.url > sound.json
```

Copy `example` from `sound.json` to `distance.json`. Replace its empty `sound` object with `{"rev":[5,82]}`. Leave `clip` unchanged. Set `model` to the agent’s ID or omit it.

```sh
vapor-music propose - --context sound.json --response distance.json < original.url > distance.url
vapor-music excerpt - --start 45 --end 52 --part lead < distance.url
vapor-music excerpt - --start 45 --end 52 < distance.url
```

Listen to the guitar alone. The strokes start close and dry in bar 45. By bar 52, the room fills the gaps. Bring the band back in with the second excerpt. If the last chord obscures the bell, reduce 82 and try again. The request lists the instrument’s `controls` with their current settings and ranges. Choose one to eight by `word`. Give a whole number or, for a control marked `sweep`, a start and end pair. Choose one part for a whole scene. A drum send affects the whole kit.

### Read a library piece

Run `vapor-music demo` to find a piece. For any style ID, `notes` gives you a listening cue, a proposed edit, production choices, and sources. `source` generates a starting point from the style and seed. Compare it to `a` to study the arrangement. `b` changes a part of A. To write a different piece with the same production settings, try `vapor-music produce --style highlife --seed 21`.

Use these as starting points for your own band. The same question can lead to several answers.

- **Where does the beat come from?** Tap two clave strokes and then three in [Cafe Luna](https://vapor.town/music#style-latin). In [Inlaid Door](https://vapor.town/music#style-samai), catch the low strokes on one, six, and seven. In [Heel Turn](https://vapor.town/music#style-footwork), follow the clap while the bass moves between subdivisions.
- **Who carries the line?** In [Two Banks](https://vapor.town/music#style-mande), follow the thumb while the high strings run. In [Orchard Air](https://vapor.town/music#style-chamber), hear the clarinet take the upper line from the flute. Write two bars where the first player has to stop for the phrase to continue.
- **How does a section close?** Follow the last three statements into the downbeat of Sam in [First Star](https://vapor.town/music#style-yaman). Listen to the spacing of the deep gong in Cross in [Rain Pavilion](https://vapor.town/music#style-gamelan). Pick the arrival point before writing the approach.

## Feeling to tempo and key

Play a short phrase at two tempos before choosing a key. Take it through the slowest turn, the highest note, and the longest note a player has to sustain. A new key can put a guitar shape on open strings, move a flute into a different register, or give a singer a breath before the top note.

Try these combinations as experiments. Keep the melody fixed for the first pass.

| Aim | Tempo | What to try |
|---|---|---|
| Let each note hang in the air | 55–80 | In `C.lyd`, hold C in the bass while F sharp colors the top line. Try `Imaj9,II`. |
| Warm the return | 70–95 | In major, change `Imaj9,vi9,IVmaj9,IV` to `Imaj9,vi9,IVmaj9,ivm6`. Listen for the falling sixth scale degree. |
| Make a vamp turn | 85–125 | Try `i9,IV9` in `D.dor`. The third of the G chord is B, the sixth degree of D Dorian. |
| Build pressure | 120–135 | Alternate `i` and `bII` in `E.phr`. Repeat over a held E, then let the bass follow the chords. |
| Open up the chorus | 124–140 | Start `vi,IV,I,V` on a low note in the verse. Take the same phrase up an octave over the first chord of the chorus. |

## Harmony

Keep the notes that define the style. A fifth through a distorted amp, a bare octave at a cadence, and a piano voicing with a ninth ask for different amounts of space.

- **Follow one voice.** In C, write `C,C_E,F,F_G`. The bass climbs from C through E and F to G. Hold C above all four bass notes, then let it fall to B over G.
- **Move the change.** Write `C.G` to divide the bar between two chords. Take out the second change, or anticipate the next root with `n1` at the end of a bass clip. Keep the drum lane fixed.
- **Play the third and seventh.** Hold F through Dm7 and G7, then move it to E over Cmaj7. Try C, B, and B underneath. If you add a ninth, decide which hand can sustain it through the next change.
- **Give a new section its own destination.** Open on `IV` instead of `I`. In C major, let A rise to B over `V7` or fall to A flat over `iv`. Compare both approaches to the tonic.

## Rhythm

Start by tapping the pulse and singing the bass. Record where each one enters relative to the other. In [Hot Desk](https://vapor.town/music#style-funk), listen for the guitar when the bass breaks away from the kick. In [Return Ticket](https://vapor.town/music#style-garage), hear what keeps the backbeat in place when the kick drops out.

- Put `drums.k:x...x...` under `bass:..1...5.`, then change the bass to `1...5...`. Which version carries you into the next bar?
- Vary one repeated stroke. Use digits for drum intensity, `g` and `a` for softer and accented pitched notes, or `v084` for an exact velocity. Try `l12` for a 12 ms delay on a single attack.
- Compare `shuffle=56` with `swing=56` in a bar of sixteenths. Listen for the moved subdivision. Use `human=0` while comparing.
- Put `~phase3` or `~phase5` over a steady figure. Count how many strokes it takes to land together. Compare [Counting Rooms](https://vapor.town/music#style-process).

### Build a fast break

1. Start with `drums:kimpact.comp58` and `bass:fuse.port72.gate85`. In the scene, `drums:~industrial;bass:~piston` puts the bass attacks between four kicks. Switch to `drums:~hyperpop;bass:~sprint` for accents in groups of three, three, and two sixteenths.
2. Give the voice the first bar with `vox:emma.words=go,go,high,low.port85` and `vox:~upcut`. Answer in the second bar with `lead:filament.port95` and `lead:K.,..5-pu1-p7-`. The dot before the comma leaves the entire first bar to Emma.
3. Take the bass and lead out for two bars. Write `Break=chords:i,i;drums:~overrun;vox:~upcut;into:cut`. The hats play two, four, then eight notes per beat. The rolls stop before the final beat, and `cut` mutes even the reverb for the last half beat.
4. Bring back the kick at full speed. Try `master=pump55.recover130`. At 164 bpm the gap from kick to offbeat is about 183 ms, so the mix recovers before that bass note. Lengthen `recover` to push the offbeat down too.

To write your own acceleration, set `drums.h:x-x-_xxxx_xxxxxxxx_r.t.`. Each underscore starts a new beat. The `r` and `t` turn one step into two or three hits. For an abrupt change in the whole mix, put a single snare on beat four and use `into:chop6`. That gives the six repeats a sharp attack.

## Melody

Write a phrase short enough to remember after one hearing. Try `K..5-3-1-` in a melody part. Sing it against two chords. Let the second answer come in late, then change its last interval. Trade a note with the bass or put one answer in another register. In [After Hours](https://vapor.town/music#style-jazz), the guitar waits behind the ride while the bass walks into the change.

- Use `K` for scale degrees that follow the key. Compare `K..5-3-1-` with `K..5-b3-1-` in major. Try an octave with `u` or `d`. Lower the third with `b`, raise the fourth with `s`, or glide into a note with `p`.
- Decide where a wind player breathes and where a bow changes direction. Leave enough time for a new attack. Let a second player finish the line if the phrase crosses a breath.
- Mark one peak to aim for. Delay its arrival by repeating the approach or climb past it once. Try an answer moving down while the first line holds.

## Arrangement

In a rhythm section, give each player a job they can describe. In a quartet, let the same idea rotate through all four chairs. Check the handoff by muting one player. Does the rest of the group know when to come back in?

| Job | A starting sound | What to listen for |
|---|---|---|
| Time | Kit or hand percussion, a bell, a repeating guitar | Can you keep the pulse when the kick rests? |
| Bass | `sub`, `contour`, `fingerbass`, or `ubass` | Does a pickup lead into the next root? |
| Harmony | Organ, piano, or strings | Can you sing a line inside the chords? |
| Motion | Guitar, mallet, or arpeggiator | Who finishes a figure when this part stops? |
| Lead | Voice, wind, brass, or synthesizer | Can you follow the tune when it changes hands? |
| Space | A field texture, shaker, or echo | When does its tail give way to the next sound? |

Start with two contrasting scenes. If A carries the full band, `Intro=A;drums:.;bass:.` leaves the accompaniment exposed. Open a filter with `pad.lp:400~9000`, remove the part for a bar, or drop to `energy:55` at the break. Listen for what makes the next entrance audible.

- **A form that works** for a dance arrangement is `Intro.A.A.B.A.Break.Peak.B.Peak.Out`. Try `Intro.Verse.Chorus.Verse.Chorus.Bridge.Chorus.Chorus.Out` for a song. For a slow texture, start with three long scenes that differ by one player each.
- **Drum entrances.** Try letting the groove arrive on its first downbeat. To foreshadow it, quote a rim, kick, or hat from that groove in the last bar of the intro, such as `drums.o:.,.,.,------6-`. A last-beat rest (`into:stop`) gives the downbeat space. Save a rolling build or a full-kit fill for a bigger change.

### Shape the opening and the return

Listen for the pad in the first four bars. With club seed 7, the drums and arpeggio start on bar one. The pad joins on bar three in the first score and on bar one in the second. Run both commands from the source checkout.

```sh
node bin/vapor-music.mjs new --style club --seed 7
node bin/vapor-music.mjs new --style club --seed 7 --opening together
```

The general composer uses `--opening layered`. When an earlier chord part or arpeggio keeps the downbeat, the last supporting pad or arpeggio can wait one bar in an intro of four to seven bars or two bars in an intro of eight or more bars. A lone pad keeps its first attack. `--opening together` leaves the opening patterns as written. In Studio, the club library mix removes the arpeggio and keeps the pad on bar one.

Use `--contrast 0.7` for the default section dynamics. At `0`, all sections use full note strength. At `1`, quiet sections pull back the most. The tempo, rhythm, and chords stay in place. For smaller changes in strength and a simultaneous start, try `--contrast 0.45 --opening together`. Keep the score URL to replay a take.

Guide the lead with `--contour rise`, `fall`, `arch`, `wave`, `zigzag`, or `static`. The tune follows the requested direction within its register and can change direction to meet a chord. A dedicated ensemble arrangement keeps its written entrances, dynamics, and lines.

Pass `opening`, `contrast`, and `contour` to `generate`, `compose`, or `generateForContext`. Try `prompt: 'start together, even dynamics, rising melody'`. In a model plan, set `opening` and `contrast` on the plan and `contour` inside `motif`. Plans default to `together` and `0.45`. On a turnaround, a higher `mood.tension` can favour holding the tonic under the chord changes.

## Sound

Balance two parts at a time, starting with the pair that sets the pulse. Listen at a low volume, then in mono. Pan to reveal the conversation between players. Use `vol` to bring a quiet answer forward or tuck a doubled line underneath its partner.

1. **Shape the attack.** Change `pick` on a plucked string, `palm` on a muted guitar, or `pressure` on a bowed string or wind. Play the softest and loudest notes in the phrase. Check the [controls for that instrument](reference.md).
2. **Set the distance.** Compare `space=booth` with `space=scoring` on the same two bars. Start with `rev10` on the chords, raise it on the answering line, and leave the low end dry. Adjust the time before the first reflection with `pre` so you can hear the attack.
3. **Play the return.** In [Back Channel](https://vapor.town/music#style-dub), follow the organ through its rest in Throw. Use `echo=8d` and raise `dly` on the last note of a phrase. Can you tap a third part against the repeats?
4. **Test the loudest bar.** Try `duck35` where a bass tail covers the next kick. Compare the entrance with ducking off. Check whether `master=tape25` draws a soft detail forward or smears it. Use `vapor-music check` on the whole score before sharing.

## Pass a line between two synths

Write `a:glasspluck.pan-40.lift25` and `b:pluck.pan40.warp55`. Give `a` the clip `~relay` and `b` the clip `~reply`. Both follow the chord changes. Each attack falls in a rest left by the other player. In the chorus, switch to `~coil` and `~spring` to fill every sixteenth. Reverse the assignments on the return so the other instrument takes the downbeat.

Keep the sub centred. Sweep `b.disp:85_230~1100` over the break to stretch a different frequency band of each attack. Give the returning pluck `b.fold:37` for extra harmonics. Keep the slide exposed for a bar before the pad comes back.

## Styles

Use the [style index](reference.md#styles-the-composer-knows) to find an ID, tempo range, available feels, and a piece you can open in Studio. The library gives each piece a home by the musical decision it demonstrates. A label describes the approach in that score. A tradition can encompass many other approaches.

Compare pieces with a similar tempo and different priorities. [Guest List](https://vapor.town/music#style-club) leaves space after a short keyboard chord. [Dress Circle](https://vapor.town/music#style-disco) puts a high bass note a sixteenth behind the guitar. Play the guitar alone, count the gap, then bring the bass back.

### Choose a feel

`hyperpop` and `industrial` each have two feels. Name `digicore` or `hard techno` in a prompt, or pass the exact `feel` to `compose`. A seed fixes the choice when you leave it open.

```js
import {compose, scoreURL} from 'vapor-music';

const verse = compose({style: 'hyperpop', feel: 'digicore', seed: 7, key: 'Fm'});
const drop = compose({style: 'industrial', feel: 'hardtechno', seed: 7, key: 'Fm'});
console.log(verse.plan.tempo, drop.plan.tempo);
console.log(scoreURL(drop.text));
```

Pass `instrumental: true` to `generate`, `composeFromPlan`, or `generateForContext` to use instrumental patches throughout the band. A melody written for a voice becomes a synth lead and a choir can become strings.

In a blend like `vapor-music new --style hyperpop --with trap --seed 7` the rhythm style keeps the interlocking parts and master ducking. The second style supplies the harmony, room, and lead. The [reference](reference.md#styles-the-composer-knows) lists the available feels.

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

To combine two approaches, choose a feature they can share. Start with a common tempo, a compatible meter, or a pair of pitches. Bring one change across at a time.

1. Take the backbeat from one piece and the chord rhythm from another.
2. Find the busiest bar. Mute the bass, then the chord part. Keep the rests that make the borrowed rhythm legible.
3. Change one instrument and adjust the line to its attack, range, and sustain. If a wind replaces a keyboard, make room for breaths and move the spare chord tones elsewhere.
4. Play the result beside both sources. Name the thing you can hear from each and the new thing they do together.

## Before sending

- Can you point to a phrase someone will recognize when it comes back?
- Does the part still work when the band drops out? Can a player reach the notes and take the breaths?
- Do changes in subdivision, swing, and timing land where you intended?
- Does each syllable meet its attack after a clip repeats?
- Can you hear the bass and the return of the main idea at a low volume?
- Does the last note have room to decay, or have you written a deliberate stop?
- Does `vapor-music check <url>` finish without warnings?
