<p align="center"><a href="https://vapor.town/studio"><img alt="Vapor Music" src="https://vapor.town/studio-icons/music.svg" width="80" height="80" /></a></p>

<h1 align="center">Vapor Music</h1>

<p align="center">
  Write and share music as a URL. Text scores that you and language models can read and edit synthesize directly in a browser, a Worker, and Node.js 20+ with zero dependencies (MIT).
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

```text
https://vapor.town/music/v19.First-Light/tempo=118/key=Am/drums:k909/bass:sub/keys:epiano/A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs
```

Everything after `/music/` is the score: tempo, key, instruments, scenes, chords, and groove idioms encoded in URL-safe ASCII (`-._~,:;=+/`). Open the link at [vapor.town/music](https://vapor.town/music) and it synthesizes and plays live in Web Audio.

## Install

```sh
npm install https://github.com/vaportown/vapor-music/releases/download/v2.7.0/vapor-music-2.7.0.tgz
```

The [DJ handoff guide](docs/dj.md) describes how an AI agent reads what is currently playing, submits the next link, and transitions on the beat. Each GitHub release publishes the immutable `.tgz` package alongside `SHA256SUMS.txt`.

## Quickstart

1. Alias `vapor-music` to the pinned `v2.7.0` release package.
2. Generate a score URL crossing two styles.
3. Inspect its duration, form, warnings, and integrated LUFS loudness.

```sh
alias vapor-music="npx -y https://github.com/vaportown/vapor-music/releases/download/v2.7.0/vapor-music-2.7.0.tgz"
vapor-music new --style club --with jazz
vapor-music check "https://vapor.town/music/v19.First-Light/tempo=118/key=Am/drums:k909/bass:sub/keys:epiano/A=chords:Am9,Fmaj7,C,G;drums:~house;bass:~pump;keys:~stabs"
```

Output from `vapor-music check`:

```text
First Light: 8.1 s, 146 notes, 118 bpm
form:  A(4)
parts: drums=k909 bass=sub keys=epiano
mix:   -14.1 LUFS, peak -3.3 dB, width -18.8 dB; sub -5.7, bass -6.4, lowmid -15.9, mid -16.7, presence -23.8, air -19.1
```

Call the ESM API directly in JavaScript:

```js
import {check, render, encodeWav, generate, evolve} from 'vapor-music';

const text = generate({prompt: 'lofi study beats, vinyl', seed: 7}); // or {style: 'lofi'}, or a handwritten v19.* score
const {warnings} = check(text);                         // diagnostics with exact field locations
const {left, right, rate} = render(text);               // stereo Float32Array samples
const wav = encodeWav(left, right, rate);
const longer = evolve(text).text;                       // append one scene to the piece
```

## CLI commands

| Command | Action |
| --- | --- |
| `vapor-music new [--context brief.json] [--style <id>] [--with <id>] [--seed <n>]` | Generate a standalone score or continue from a copied player DJ brief, and print its URL. |
| `vapor-music check "<link>"` | Validate a score URL and print duration, form, warnings, and LUFS loudness. |
| `vapor-music inspect "<link>" \| - [--offset <N>]` | Emit JSON tokens, symbols, source-range diagnostics, and optional UTF-16 cursor completions. |
| `vapor-music dj-context "<link>" --at <sec>` | Print a JSON DJ brief snapshot at a given playback timestamp. |
| `vapor-music submit "<link>" --context brief.json --id <id>` | Print a session-targeted DJ handoff link for an open listening tab. |
| `vapor-music render "<link>" [--out song.wav]` | Synthesize stereo WAV audio from a score URL. |
| `vapor-music evolve "<link>" [--steps 3]` | Append one or more evolved scenes and print the extended URL. |
| `vapor-music midi "<link>" [--out song.mid]` | Export a Standard MIDI File for a DAW. |
| `vapor-music list instruments\|effects\|idioms\|styles\|spaces` | List available catalog entries. |

## Documentation

| Document | Contents |
| --- | --- |
| [`docs/language.md`](docs/language.md) | Complete specification of the URL score language, scenes, chords, clips, idioms, and editor inspection |
| [`docs/dj.md`](docs/dj.md) | Player DJ briefs, session-targeted track submissions, and two-deck blend, echo, and cut transitions |
| [`docs/reference.md`](docs/reference.md) | Every instrument, effect, idiom, scale, and room (generated from code by `node tools/reference.mjs`) |
| [`docs/composing.md`](docs/composing.md) | Harmony, groove, melody, arrangement, and style recipes for writing scores |
| [`skill/SKILL.md`](skill/SKILL.md) | Compact agent skill so any coding or chat model can answer "write me a song" or queue a DJ handoff |
| [`examples/tracks.mjs`](examples/tracks.mjs) | Six complete scores written by hand |

## Where a language model fits

The score format is structured around three language-model workflows:

1. **Writing a score from scratch.** Symbolic names replace magic numbers, idioms (`~house`, `~walk`, and `~phase5`) express standard patterns, and scene inheritance keeps multi-minute forms compact. Automatic mixing balances parts by role, while `check()` and `inspect` flag mistakes with UTF-16 offsets, and [`skill/SKILL.md`](skill/SKILL.md) packages the grammar into one prompt.
2. **Steering live continuation and DJ transitions.** `evolve(text, {choose})` proposes structural moves (lift, turn, break, peak, and return) within one score. `vapor-music/dj` lets an agent read a playing tab's `brief.json` and submit a beat-aligned next track.
3. **Editing a piece.** Every score is a single line of slash-separated clauses (or an indented multiline buffer in `vapor-music/language`). Edits are ordinary string transformations, and `sceneChanges(track, from, to)` summarizes what changed between scenes.

## Browser playback

```js
import {createPlayback} from 'vapor-music/play';

// Pass the module Worker URL using standard import.meta.resolve (or `vapor-music/worker?worker` in Vite):
const worker = new Worker(import.meta.resolve('vapor-music/worker'), {type: 'module'});
const playback = createPlayback({worker});
playback.load(text);
await playback.play();          // call inside a user gesture
playback.time;                  // current playhead in seconds
playback.extend(longerText);    // append evolved scenes without interrupting audio
```

## Limits

- **Score duration and note caps.** A score plays up to 30 minutes and 120,000 notes, and `form=` accepts up to 1,000 scenes. A sustained note caps at 96 seconds, and DJ submission URLs cap at 16,384 UTF-16 units.
- **Synthesized timbres only.** All ~120 instruments synthesize from oscillators, physical models, and filtered noise; vocal patches (`voice`, `choir`, and `chop`) sing vowels rather than lyrics.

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
| `audio/` | Eight synthesis engines, ~120 instrument patches, insert effects, shared room, echo, and granular cloud buses, automatic role-based level balancing, and master bus processing. | `mixer.mjs`, `patches.mjs`, `fx.mjs` |
| `compose/` | Style recipes, crossover generator, context-aware continuation, melody writer, and `evolve()`, which appends one scene at a time for continuous playback. | `generate.mjs`, `evolve.mjs` |
| `check.mjs` | Static and acoustic linter for writers and models that cannot hear the audio output, with actionable fix suggestions. | `check.mjs` |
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
| Composer style | Add a recipe in `compose/styles.mjs` | Style and style-crossover generation tests |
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

Every instrument patch (~120 patches across eight synthesis engines) synthesizes audio directly from oscillators, physical models, and filtered noise in pure JavaScript. In the browser, `vapor-music/play` renders stereo `Float32Array` samples inside a module Worker ahead of the playhead while the main thread schedules glitch-free Web Audio playback and two-deck DJ transitions.

### Can I use Vapor Music for generative music in JavaScript and Node.js?

Yes. Import `generate`, `evolve`, `check`, `render`, and `encodeWav` from `vapor-music` in Node.js 20+, Cloudflare Workers, or browsers. You can generate seeded style crossovers (`generate({prompt, seed})`), append evolved scenes without stopping playback (`playback.extend(...)`), export stereo WAV or Standard MIDI files, and verify loudness (LUFS) and warnings programmatically with `check()`.

### How do I use Vapor Music with Claude Code skills or other coding agents?

Point Claude Code, Codex, or Antigravity to [`skill/SKILL.md`](skill/SKILL.md). The bundled skill teaches an agent the URL-safe score grammar, `vapor-music check` acoustic linting, and the `vapor-music dj-context` / `vapor-music submit` workflow so the model can compose, revise, and queue beat-aligned tracks into an open listening tab at [vapor.town/music](https://vapor.town/music).

### Why encode a full music score in a URL?

A slash-separated ASCII score fits inside a link with no backend database, sign-in, or audio hosting. Both humans and language models can read, diff, and edit the exact tempo, key, chords, instruments, and groove idioms as UTF-8 text, and opening the link at [vapor.town/music](https://vapor.town/music) plays the piece immediately.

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
