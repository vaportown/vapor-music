<p align="center"><a href="https://vapor.town/music"><img alt="Vapor Music" src="https://vapor.town/studio-icons/music.svg" width="80" height="80" /></a></p>

<h1 align="center">Vapor Music</h1>

<p align="center">
  Write a score with a coding agent, compare takes as the music plays, and share the result as a link.
  <br />
  <a href="https://vapor.town/music#listen">Hear the arrangements</a>
  ·
  <a href="desktop/README.md">Edit on desktop</a>
  ·
  <a href="https://vapor.town/music/docs#embed">Embed a player</a>
  <br /><br />
  <a href="#install">Install</a>
  ·
  <a href="#quickstart">Quickstart</a>
  ·
  <a href="#cli-commands">CLI</a>
  ·
  <a href="#documentation">Docs</a>
  ·
  <a href="#limits">Limits</a>
  ·
  <a href="#faq">FAQ</a>
  ·
  <a href="#verification--architecture">Architecture</a>
  ·
  <a href="https://vapor.town/music">vapor.town/music</a>
</p>

> [!IMPORTANT]
> Vapor Music continues as **[tune.build](https://tune.build)**. Make songs and albums there, and add music and voices to your own app with the [tune.build SDK](https://tune.build/sdk). Its source is in [vaportown/tunebuild](https://github.com/vaportown/tunebuild).
>
> This repository is frozen at version 2.17.0. Its releases, score links, and MIT license stay available. Send bug reports for broken links or playback [here](https://github.com/vaportown/vapor-music/issues).

```text
https://vapor.town/music/v19.First-Light/tempo=118/key=Am/drums:k909/bass:sub/keys:epiano/A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs
```

For this link, everything after `/music/` is the score. Change `tempo=118` to `tempo=128` or swap `~house` for `~deep` and open the edited link in [Vapor Music](https://vapor.town/music).

[Play Relay](https://vapor.town/music/v19.Relay/tempo=168/key=Em/human=0/auto=off/master=glue32.pump46.recover143/drums:kimpact.comp58/bass:fuse.port72/left:glasspluck.pan-40.lift26/right:pluck.pan40.warp58.port80/lead:filament.port95.warp39.dly25/A=chords:i,bVI,bIII,bVII;drums:~digicore;bass:~sprint;left:~relay;right:~reply;lead:K.,..5-pu1-p7-;into:chop6/Break=chords:i,i;drums:~overrun;right:~upcut;right.disp:88_240~1100;into:cut/B=A;drums:~hyperpop;left:~coil;right:~spring;lead:K5-pu1-p7---,.;into:brake/form=A.Break.B) to hear two plucks trade notes across the stereo field. The drums speed up under an octave slide, then the plucks return with a note on every sixteenth. The browser builds the sound from the score without samples.

Use the [desktop editor](desktop/README.md) to work on different bars with an agent. Use the [web player](https://vapor.town/music/play) to hear or edit a link without installing anything. For your own application, [try the same live edit in Vapor Music and Strudel](https://vapor.town/music/docs#strudel).

## Install

The score plays in a browser. Run the CLI and the JavaScript package on Node.js 20+ with zero runtime dependencies. The [optional transcription and separation models](docs/media.md#install-the-optional-models) run in a separate Python environment.

```sh
npm install https://github.com/vaportown/vapor-music/releases/download/v2.17.0/vapor-music-2.17.0.tgz
```

The [DJ handoff guide](docs/dj.md) describes how an AI agent reads what is currently playing, submits the next link, and transitions on the beat. Each GitHub release publishes the immutable `.tgz` package alongside `SHA256SUMS.txt`.

### Ask your agent

<!-- watch[score.quickstart] -->
```text
Try Vapor Music from https://github.com/vaportown/vapor-music.
Check Node.js against engines.node in package.json. Reuse a
matching local package or install the README’s pinned tarball
in a new temporary directory. Leave my project and global
packages alone.
Run the First Light check from the quickstart. Compare its
duration, note count, and tempo with the published output.
Show the result, the command to repeat it, and the playable link.
If setup needs a login or extra permissions, stop and tell me.
Do not publish anything.
```

## Quickstart

Generate a link in one of 52 styles, cross two styles, or check a handwritten score. Run these commands from the directory where you installed the package.

```sh
./node_modules/.bin/vapor-music new --style hyperpop --seed 9
./node_modules/.bin/vapor-music new --style industrial --seed 3
./node_modules/.bin/vapor-music new --style club --with jazz
./node_modules/.bin/vapor-music check "https://vapor.town/music/v19.First-Light/tempo=118/key=Am/drums:k909/bass:sub/keys:epiano/A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs"
```

For First Light, `vapor-music check` prints the following measurements.

```text
First Light: 8.1 s, 146 notes, 118 bpm
form:  A(4)
parts: drums=k909 bass=sub keys=epiano
mix:   -14.2 LUFS, peak -3 dB, width -18.9 dB; sub -5.7, bass -6.5, lowmid -15.3, mid -16.8, presence -25, air -18.5
```

In JavaScript you can also describe the track in words. The composer reads genres, instruments, keys, and tempos with a local vocabulary.

```js
import {check, render, encodeWav, generate, evolve} from 'vapor-music';

const text = generate({prompt: 'digicore, interlocking arpeggios, 172 bpm in F# minor', seed: 7});
const {warnings} = check(text);                         // score warnings
const {left, right, rate} = render(text);               // stereo Float32Array samples
const wav = encodeWav(left, right, rate);
const longer = evolve(text).text;                       // append one scene to the piece
```

## Write with an agent

Open [Save Me a Seat](https://vapor.town/music#style-highlife) and play the highlight at bar 45. Tap the bell and listen for the high guitar to answer on its second stroke. Use the CLI to hear the parts on their own.

```sh
vm=./node_modules/.bin/vapor-music
"$vm" demo highlife notes
"$vm" demo highlife > song.txt
"$vm" render - --stems original < song.txt
```

In the notes, `highlight.bar` takes you to the listening cue. `passage` locates the edit. Read `study.writing` and `study.sound` with the score, then give `study.tryIt` to an agent for a fresh take. For a different example, run `"$vm" demo` and choose any `source.style`.

Read the same study in JavaScript with `song.source.style` as the key. Give your agent `song.request` to try a different guitar entrance, or use `study.tryIt` for a listening exercise.

```js
import {check} from 'vapor-music';
import {listeningSet, highlightFor, studies} from 'vapor-music/examples';

const song = listeningSet.find(song => song.source.style === 'highlife');
if (!song) throw new Error('Choose a style from the library');
const cue = highlightFor(song, check(song.a).performance);
const study = studies[song.source.style];
console.log(song.title, cue.bar, cue.seconds, song.request, study.tryIt);
```

In the desktop editor, loop a few bars and choose **Agent**. Ask for a new phrase. In **Review edit**, choose **Edit more parts** to include a second instrument or a drum lane. You can move a note, change the sound, or mix while the agent works. Audition its reply and keep the bars you like from either take. For a change of sound, select a scene and choose **Sound only**. Keep the bow pressure from your take and try the agent’s room send.

## Use local recordings

[Split a mix or transcribe an instrument](docs/media.md) with the CLI. The built-in split gives harmonic and percussive layers. The built-in transcription follows one melody or three drum lanes. For individual instruments in a mix, use the optional Demucs models. For chords, use Basic Pitch.

```sh
./node_modules/.bin/vapor-music media stems mix.wav --out layers
./node_modules/.bin/vapor-music media notes line.wav --timing played --out take
```

Open `take/notes.mid` in a sequencer or `take/score.txt` in Vapor Music when the notes fit a score. Compare both against the recording. For several parts with a shared start, [make a multitrack MIDI file and one editable score](docs/media.md#put-the-parts-on-one-timeline).

```sh
./node_modules/.bin/vapor-music media arrange bass/notes.json kit/notes.json --bpm 120 --out band
```

Play a whole vocal take and cut its words into a second melody. Keep the recording and [sample pack](docs/samples.md) beside your score. Share the rendered WAV to include the recording.

```sh
vapor-music pack - --take lead=line.wav --chop bits=lead < song.txt > pack.json
vapor-music render - --samples pack.json --out mix.wav < song.txt
```

## Keep a take in a Vapor session

Run `vapor-music new --style club --seed 7 | vapor-music keep -` inside a Vapor session with Files and conversation tabs. You can also use `vapor-music keep - < song.vmusic`. The command validates the selected score, saves the project and a rendered WAV on the host, and pins the pair in Music. Keep the returned `project` and `wav` file IDs if the tab cannot open.

Use `vapor-music project FILE_ID --out take.vmusic` with the project ID to edit the score and credits in Vapor Music. Save the edited file and run `keep` again for a separate take. Only the selected project goes into the file. Other takes, drafts, and recordings stay out.

Run `vapor-music link FILE_ID` to print a web player URL for the selected score. Anyone with that URL can read the score. Keeping a take does not publish it. A changed score from the web player can go back through `keep` on standard input.

## CLI commands

Choose an unused path with `--out`. Without it, a stereo render writes `music.wav` and a MIDI export writes `music.mid`. A stem export puts the mix in its stem directory. If the file exists, choose another name to keep both takes.

| Command | Action |
| --- | --- |
| `vapor-music demo highlife notes` | Read the cue, production choices, exercise, and sources. Omit `notes` to print the score link. |
| `vapor-music produce --style tango --seed 7` | Write a new piece using the library arrangement’s mix. |
| `vapor-music brief - --section 1 --part lead --also bass,drums.k --instruction "Answer the bass"` | Read a score from standard input and print an edit request. Add `--with-parts` for the other playing parts. |
| `vapor-music brief - --section 8 --part lead --sound --instruction "Pull the guitar back into the room"` | Request changes to [one instrument’s sound](docs/composing.md#try-another-sound). |
| `vapor-music propose - --context request.json --response take.json` | Check the reply against that score and print the proposed take. |
| `vapor-music set --from club --arc lift --count 4` | Plan a desktop DJ queue. |
| `vapor-music set --deck deck.json --count 3` | Suggest three tracks from a live session’s marks, pins, skips, and direction. |
| `vapor-music new [--context brief.json] [--style <id>] [--with <id>] [--seed <n>]` | Generate a standalone score or continue from a copied player DJ brief, and print its URL. |
| `vapor-music check "<link>" [--voice-bank bank.json]` | Check the score, render it, and print duration, form, warnings, and loudness. |
| `vapor-music inspect "<link>" \| - [--offset <N>]` | Emit JSON tokens, symbols, source-range diagnostics, and optional UTF-16 cursor completions. |
| `vapor-music dj-context "<link>" --at <sec>` | Print a JSON DJ brief snapshot at a given playback timestamp. |
| `vapor-music submit "<link>" --context brief.json --id <id>` | Print a session-targeted DJ handoff link for an open listening tab. |
| `vapor-music render "<link>" [--out song.wav] [--rate 48000] [--voice-bank bank.json]` | Render a stereo WAV at 44.1, 48, or 96 kHz with optional local takes. |
| `vapor-music pack "<link>" --take lead=line.wav [--chop bits=lead]` | Print a JSON pack with recording hashes and optional word slices. |
| `vapor-music render "<link>" --samples pack.json` | Use local takes or slices. The `check` command accepts the same option. |
| `vapor-music render "<link>" --stems takes` | Write a mastered mix, pre-master stereo parts, and the shared effects return to a new directory. |
| `vapor-music evolve "<link>" [--steps 3]` | Append one or more evolved scenes and print the extended URL. |
| `vapor-music midi "<link>" [--out song.mid]` | Export a Standard MIDI File for a DAW. |
| `vapor-music list instruments\|effects\|idioms\|styles\|spaces\|words` | List available catalog entries. |

## Documentation

| Document | Contents |
| --- | --- |
| [Desktop editor](desktop/README.md) | Compare takes, edit live, change the room, or try notes from a recording |
| [Embed a player](https://vapor.town/music/docs#embed) | Use an iframe, a custom element, or your own playback controls |
| [`docs/media.md`](docs/media.md) | Separate a recording or recover its notes as MIDI, JSON, and a score |
| [`docs/language.md`](docs/language.md) | Complete specification of the URL score language, scenes, chords, clips, idioms, and editor inspection |
| [`docs/dj.md`](docs/dj.md) | Player DJ briefs, session-targeted track submissions, and two-deck blend, echo, and cut transitions |
| [`docs/reference.md`](docs/reference.md) | Every instrument, effect, idiom, scale, and room (generated from code by `node tools/reference.mjs`) |
| [`docs/composing.md`](docs/composing.md) | Harmony, groove, melody, arrangement, and style recipes for writing scores |
| [`docs/vocals.md`](docs/vocals.md) | Render a vocal part offline with an optional local bank |
| [`docs/samples.md`](docs/samples.md) | Play, pitch, and reverse samples or supply audio from a Node.js adapter |
| [`docs/stems.md`](docs/stems.md) | Export pre-master audio for a digital audio workstation |
| [`skill/SKILL.md`](skill/SKILL.md) | Compact agent skill so any coding or chat model can answer "write me a song" or queue a DJ handoff |
| [`examples/tracks.mjs`](examples/tracks.mjs) | Complete scores written by hand |

## Where a language model fits

The score format is structured around three language-model workflows:

1. **Writing a score from scratch.** Use idioms such as `~house`, `~walk`, and `~phase5` for common patterns. Reuse scenes to keep long forms compact. `check()` returns warning messages. Run `vapor-music inspect` for diagnostics with UTF-16 offsets where the editor can locate a problem. [`skill/SKILL.md`](skill/SKILL.md) covers the grammar.
2. **Steering live continuation and DJ transitions.** `evolve(text, {choose})` proposes structural moves (lift, turn, break, peak, and return) within one score. `vapor-music/dj` lets an agent read a playing tab's `brief.json` and submit a beat-aligned next track.
3. **Editing a piece.** Every score is a single line of slash-separated clauses (or an indented multiline buffer in `vapor-music/language`). Edits are ordinary string transformations, and `sceneChanges(track, from, to)` summarizes what changed between scenes.

## Browser playback

Import `vapor-music/element` in a browser bundle to put a player on your page. See the [complete example](examples/element.html) for a button that changes bar three on the next pass.

```html
<vapor-score loop score="v19.Pairs/tempo=112/key=Am/keys:epiano/A=chords:Am9,Fmaj7;keys:~stabs"></vapor-score>
```

```js
import {defineVaporScore} from 'vapor-music/element';
defineVaporScore();
```

For example, call this function from a button while the loop above plays. Both bars keep their rhythm. The second chord changes from F major seventh to F minor seventh on the chosen downbeat.

```js
async function changeAnswer(player) {
  const {score, revision} = player.snapshot();
  const reply = score.replace('Fmaj7', 'Fm7');
  return player.edit(reply, {bar: 2, expectedRevision: revision});
}
```

Pass `document.querySelector('vapor-score')` as `player`. Bar numbers start at 1. One edit can wait at a time. Call `cancelEdit()` before queuing a different change. In a loop, a downbeat that has passed can come around again. When asking an agent for a change, call `snapshot()` once to get the score, revision, bar, and playback time together. Save that revision for `expectedRevision`. Loading a new song on the same element invalidates the old reply.

For your own controls, use `createLivePlayer` from `vapor-music/live`. It supports the same `snapshot()` and `edit()` calls. Supply `expectedRevision` to reject an answer to an older take. The promise resolves on the replacement downbeat. [Try the edit](https://vapor.town/music/docs#embed) or read the [player interface](audio/live.d.mts).

For a long arrangement that grows by adding scenes, use the streaming player with a module worker.

```js
import {createPlayback} from 'vapor-music/play';

// Pass the module Worker URL using standard import.meta.resolve (or `vapor-music/worker?worker` in Vite):
const worker = new Worker(import.meta.resolve('vapor-music/worker'), {type: 'module'});
const playback = createPlayback({worker});
playback.load(text);
await playback.play();          // call inside a user gesture
playback.time;                  // current playhead in seconds
playback.extend(longer);        // send the extension a few seconds before the join
```

## Limits

- **Score limits.** A performance can span up to 30 minutes and 120,000 notes. `form=` accepts up to 1,000 scenes. The performer caps written holds at 96 seconds. When `into:stop` or `into:drop` damps a ringing note (`gate0`), its duration in `performance.events` can exceed that limit.
- **Studio edits.** Send a compact v19 score with up to four minutes of music, 20,000 notes, and 128 scenes. In a single request you can edit up to eight parts or drum lanes within one scene. Keep the request within 128 KiB, the instruction within 2,000 characters, each note or drum clip within 4,096 characters, and the whole JSON reply within 8 KiB. For a dense phrase, select fewer bars before asking.
- **Sharing.** A score path longer than 6,144 characters after URL encoding moves to the fragment after `/music/play/#/`. Anyone with the link can read the notes. Use `scoreURL(text)` to construct the link.
- **DJ handoffs.** The [compact score in a submission link](docs/dj.md) can contain up to 32,768 UTF-16 code units. The full link can use up to 65,536.
- **Older scores.** The browser plays `emma` notes on a sine lead and keeps the labels in MIDI. Node.js users can pass a [local bank](docs/vocals.md#build-a-local-bank) to the renderer.

<a id="verification--architecture"></a>
## Verification & architecture

Three independent layers transform score text into audio samples:

```text
 text ──▶ track/ ──▶ notes ──▶ audio/ ──▶ samples
  ▲
  └────── compose/  (writes and extends text)
```

| Module | Role | Entry files |
| --- | --- | --- |
| `track/` | Reads and formats score text, resolves instruments and idioms, voices chords, applies swing and humanization, provides editor tokenization and completions (`language.mjs`), and plans DJ transitions (`dj.mjs`). | `parse.mjs`, `perform.mjs`, `language.mjs`, `dj.mjs` |
| `audio/` | 145 patches across 10 engines, including a sine guide for `emma`. The mixer balances parts, adds shared effects, edits the last beat of a scene, and processes the master bus. | `mixer.mjs`, `patches.mjs`, `fx.mjs`, `edits.mjs` |
| `samples/` | Load and validate local recordings for the Node.js mixer. | `index.mjs`, `files.mjs`, `wav.mjs` |
| `voice/` | Optional Python tools build a bank with Kokoro or [sing a connected line](docs/vocals.md#record-a-connected-line) as a dry 24-bit WAV. | `build.py`, `pronounce.py`, `line.mjs`, `sing.py`, `words.json` |
| `compose/` | Style recipes, crossover generator, context-aware continuation, melody writer, and `evolve()`, which appends one scene at a time for continuous playback. | `generate.mjs`, `evolve.mjs` |
| `check.mjs` | Reads the score and reports warnings about notation, syllables, settings, and the performance. | `check.mjs` |
| `audio/play.mjs`, `audio/dj-play.mjs`, `audio/worker.mjs` | Browser playback: module Workers synthesize ahead of the playhead while the main thread schedules single-deck or dual-deck transitions on Web Audio. | `play.mjs`, `dj-play.mjs`, `worker.mjs` |
| `runtime/`, `score.mjs`, `sound.mjs` | Archived binary score and sound engines (editions v1 through v18), kept so historical links play forever. See [`docs/legacy.md`](docs/legacy.md). | `score.mjs`, `sound.mjs` |

Data flows in one direction, and every intermediate stage produces inspectable objects or typed arrays:

```js
import {parseTrack, perform} from 'vapor-music/track';
import {createRenderer} from 'vapor-music/audio';

const track = parseTrack(text);            // {title, tempo, key, parts, scenes, form, ...}
const performance = perform(track);        // {events: [{t, d, pitch, vel, part}], sections, parts, warnings}
const renderer = createRenderer(performance);
const [left, right] = renderer.render(44100);   // render the next second; call again to stream
```

### Extending the catalog

Every musical primitive lives in a declarative table verified by `npm test`:

| To add | Edit | Verified by |
| --- | --- | --- |
| Instrument | Add an entry in `track/catalog.mjs` and a matching patch ID in `audio/patches.mjs` | Finite, bounded note-render tests |
| Effect | Add an entry to `insertOrder` in `audio/fx.mjs` alongside its DSP processor | Effect-in-every-room render tests |
| Drum or part idiom | Add a pattern in `track/idioms.mjs` | Idiom well-formedness tests across meters and readings |
| Scale or chord quality | Update `track/theory.mjs` | Chord voicing and key tests |
| Room space | Update `spaces` in `audio/fx.mjs` | Feedback stability bounds across parameter extremes |
| Composer style | Add a recipe in `compose/styles.mjs`, writing rules in `compose/dna.mjs`, and vocabulary in `compose/prompt.mjs` | Style and crossover tests |
| Synthesis engine | Add `audio/engines/<name>.mjs` exporting `render(patch, note, rate)` | Instrument synthesis tests |

After editing any catalog table, regenerate `docs/reference.md` and `skill/SKILL.md` and run the test suite:

```sh
node tools/reference.mjs
npm test
```

Use the offline acoustic inspection scripts to measure mix balance and patch decay:

```sh
node tools/listen.mjs "<link>" --png mix.png --stems     # LUFS, band balance, stereo width, spectrogram, and isolated stems
node tools/audit.mjs pad                                 # spectrum, decay, and stereo width across an instrument family
```

## FAQ

### How does Vapor Music work as a Web Audio synth with zero dependencies?

The JavaScript engines synthesize every browser instrument with oscillators, physical models, and filtered noise. A module worker renders stereo audio ahead of the playhead. The main thread schedules playback and two-deck DJ transitions with Web Audio. The package contains no recorded takes.

### Can I use Vapor Music for generative music in JavaScript and Node.js?

Yes. Use `generate({style: 'hyperpop', with: 'trap', seed: 7})` for a repeatable score. Call `check(text)` for warnings and `render(text)` for stereo samples. Pass the rendered channels and sample rate to `loudness(left, right, rate)` to measure integrated loudness in LUFS.

### How do I use Vapor Music with Claude Code skills or other coding agents?

Point Claude Code, Codex, or Antigravity to [`skill/SKILL.md`](skill/SKILL.md). The bundled skill teaches an agent the URL-safe score grammar, `vapor-music check` acoustic linting, and the `vapor-music dj-context` / `vapor-music submit` workflow so the model can compose, revise, and queue beat-aligned tracks into an open listening tab at [vapor.town/music](https://vapor.town/music).

### Why encode a full music score in a URL?

A slash-separated score fits inside a link with no backend database, sign-in, or audio hosting. You can read, diff, and edit the tempo, key, chords, instruments, and groove idioms as text. Open the link at [vapor.town/music](https://vapor.town/music) and press Play.

## Vapor suite

- **[vapor.town/music](https://vapor.town/music)**: live WebGL roll, score editor, and generative desk powered by this package
- **[vapor](https://github.com/vaportown/vapor)**: pools your coding subscriptions and rotates sessions in place at a quota limit
- **[vapor-mac](https://github.com/vaportown/vapor-mac)**: macOS menu bar app (`⌘⇧V`), desktop session window (`⌘O`), and iOS companion
- **[vapor-trail](https://github.com/vaportown/vapor-trail)**: prices local coding transcripts in cents (`fuel`) and forecasts quota runway
- **[vapor-browser](https://github.com/vaportown/vapor-browser)**: shared, isolated WebKit profiles for coding agents on macOS
- **[vapor-diagrams](https://github.com/vaportown/vapor-diagrams)**: renders matching light and dark architecture SVGs from JSON specs
- **[vapor-forum](https://github.com/vaportown/vapor-forum)**: architecture blueprints for shared project threads, task claims, and saved decisions

## License

MIT. See [LICENSE](LICENSE) and [THIRD_PARTY.md](THIRD_PARTY.md).
