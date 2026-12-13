# Legacy binary editions (v1 to v18)

Vapor Music editions 1 through 18 compose instrumental scores and synthesize their performances using signed binary URLs (`vapor-music/score` and `vapor-music/sound`). Both ESM entry points work independently in Node.js 20+ and modern browsers with zero runtime dependencies. For the URL-encoded ASCII score language (`v19`), see the [README](../README.md). [Listen to the player](https://vapor.town/music)

```sh
npm install https://github.com/vaportown/vapor-music/releases/download/v2.10.0/vapor-music-2.10.0.tgz
npx -y https://github.com/vaportown/vapor-music/releases/download/v2.10.0/vapor-music-2.10.0.tgz midi --seed 14 --bars 16 --out ballad.mid
```

The CLI writes a 16-bar Standard MIDI File by default. To hear the included browser example, serve the package from an HTTP server and open `/examples/`.

```sh
python3 -m http.server 8080 --directory node_modules/vapor-music
```

## Generate and replay a score

```js
import {createScore, midiFile, addressOf, readAddress, replay} from 'vapor-music/score';

const composer = createScore({seed: 21, blend: 3, harmony: 3, density: 3, atmosphere: 1});
const first = composer.nextPair();
const second = composer.nextPair({density: 1});
const midi = midiFile([...first, ...second]); // Uint8Array
const path = await addressOf(composer.take());
const sameBars = replay(await readAddress(path));
```

Seeds are unsigned 32-bit integers. Each call writes two measures. Changes take effect at that phrase boundary. Set `skip: true` to write a transition into the next movement. The four numeric guides run from 0 to 4. Blend moves from Chamber to Club, Harmony from bare to extended, Density from sparse to full, and Atmosphere through Off, Light pad, Pad, Ambient, and Drone. The default binary edition is 18. Set `edition` to 1–17 to replay an earlier grammar.

`take()` captures the current movement's origin, guides, and performed phrase decisions. After a movement transition the next pair starts a fresh bookmark. `addressOf` writes the versioned, SHA-256-verified path. `readAddress` validates it, and `replay` reconstructs its performed bars. Saved model decisions and rule decisions replay offline. Use `Score.fromAddress(take)` and `playEntry(entry)` to step through an archived performance.

Edition 16 can open with interlocking phased arpeggios, a harp nocturne, broken-beat variations, antiphonal exchanges, a slow chorale, or a two-part invention. A movement returns to its opening material and develops it over later phrases. The guides influence the choice. Drone sustains its pedal, fifth, and color voices. Inspect `bar.writing` for the writing family and `bar.arrangement` for its display name.

A phrase rule can change part of the closed musical grammar. Its random stream is derived from the cue, independently of the composer's other random choices. Return a partial plan using the exported `Plan` type. Keep custom rules deterministic by using the supplied random function.

```js
const score = createScore({
  seed: 21,
  rule(cue, plan, random) {
    return {answer: cue.bridge ? 'hold' : plan.answer,
      interplay: random() < .3 ? 'turn' : 'follow'};
  }
});
```

Rules can request a writing family using `writing` (`auto`, `phase`, `nocturne`, `breakbeat`, `dialogue`, `chorale`, `counterpoint`, `city-pop`, or `electro-pop`). The `development` choices are `return`, `mirror`, `climb`, and `pause`. The composer also exports the invention writer for use in other instruments or composition tools. Its subject stores scale steps and onsets as fractions of a measure. Its answer, countersubject, episodes, and cadences follow an eight-measure cycle.

```js
import {counterpointSubject, composeCounterpoint, inspectCounterpoint} from 'vapor-music/score';

const subject = counterpointSubject(21);
const phrase = composeCounterpoint({
  subject, key: {pc: 0, minor: false}, chord: [60, 64, 67], position: 6
});
const reading = inspectCounterpoint(phrase);
console.log(reading.suspensions, reading.parallelPerfects); // 1, 0
```

The analyzer reads sounding intervals, including notes held over a new attack. It counts crossing, spacing, parallel and exposed perfect intervals, unresolved dissonances, independent attacks, and resolved suspensions. Pass `upperVoice` and `lowerVoice` to inspect a different pair of seats.

### Develop a phrase

In edition 17 a movement has an original four-note subject. A rule can ask for
`technique: 'recall' | 'displace' | 'fragment' | 'sequence' | 'stretch'` and
`cadential: 'linger' | 'interrupt' | 'resolve'`. The closing bars prepare the
bass and an upper voice for the destination. Returning sections can bring the
first rhythm back with different harmony underneath. A pure drone keeps its
continuous texture. The two decisions take one additional byte in a signed plan.

The optional local conductor hears whether the last phrase returned or varied
the subject, reached a cadence, or crowded the foreground. It proposes a
continuation with familiar words. The arranger weights those choices using
the measured foreground, repetition, and previous landing. At eligible phrase boundaries the composer
performs alternatives and evaluates the notes for masking, abrupt leaps,
repetition, sustained clashes, and rhythmic dialogue. A public rule can inspect
`cue.motif` or override the plan. `inspectPhrase(bars)` counts the performed
subject attacks, answers, masked attacks, and wide leaps within a statement.

The writing draws on DAWN's *LOCALHOST* sessions and *Glass Current* study.
A quiet clock can continue when the main figure leaves. A second instrument
can catch a previous figure later and lower. In selected grooves the kick and
sub withdraw under a continuing upper arrangement, then return. The melodic
attack stays dry enough to distinguish, a nearby held instrument dips and
recovers around it, and a short stereo echo answers in a long rest. The
fundamental of an electronic bass stays steady as its upper harmonics change.
Tunebuild's interlocking study informs the two clocks and their common return.
The melodies, performances, and environmental sounds are generated.

### Play a city-pop or electronic arrangement

Edition 18 adds two arrangements to automatic writing. You can also ask for one
through a rule. Both use the usual harmony and density guides and share the
movement's melodic material. Their choices travel in a signed link.

```js
import {createScore} from 'vapor-music/score';

const song = createScore({seed: 42, harmony: 3, density: 2,
  rule: () => ({writing: 'city-pop'})});
const [first, second] = song.nextPair();
// Use writing: 'electro-pop' for the sequenced arrangement.
```

`popHarmony('city-pop', {minor: false}, 4, {level: 3})` gives the chord for
the fifth bar of the local phrase. Its root and keyboard pitches are offsets in
semitones from the tonic. The generator transposes and voice-leads them for its
current players. The electronic family can set a separate bass pedal under an upper chord.

The city-pop ensemble leaves the bass room to anticipate a chord. The keys
lead the inner harmony and can pass a melodic figure to a second instrument.
Taeko Onuki's *Sunshower* credits document how the keyboard, guitar, bass, and
percussion colors change with the arrangement. Hiromi describes trading
foreground and accompaniment within a band. These are arranging principles
you can hear in original, newly generated phrases.
[Sunshower session credits](https://onukitaeko.jp/en/project/sunshower/)
· [Hiromi on listening and switching roles](https://cso.org/experience/article/22963/for-jazz-pianist-composer-hiromi-curiosity-is)

The electronic arrangement builds a repeating pulse from short synth notes.
The two timbres leave gaps for each other, while the drums can answer and
return to time. Hideki Matsutake describes programming the individual bounce
of parts in Yellow Magic Orchestra and working with Yukihiro Takahashi's
drumming. The keyboard, bass, and drum patches here synthesize their sound
from oscillators, noise, and envelopes.
[Matsutake on the YMO sessions](https://news.j-wave.co.jp/2019/08/89ymo.html)

## Write an original performed phrase

Use `createPhraseWriter` to write performed notes. It receives the source bars, the previous phrase as performed, the phrase index, the seed, and a repeatable random function. This example offsets a quiet harp against the previous phrase. The input score stays available for another arrangement.

```js
import {createBar, createPhraseWriter, createPerformance} from 'vapor-music/score';
import {readPerformance} from 'vapor-music/sound';

const write = createPhraseWriter({id: 'example/harp-phase-v1', seed: 14,
  write({bars, previous, index}) {
    const pitch = previous.at(-1)?.notes[0]?.pitch ?? 72;
    return bars.map((bar, i) => createBar({number: bar.number, meter: bar.meter, qpm: bar.qpm, notes: [
      {voice: 4, instrument: 'celestial-harp', pitch, velocity: 48,
        at: ((index + i) % 3) / 4, length: .5}
    ]}));
  }});
const performance = createPerformance(write(composer.nextPair()));
const restored = readPerformance(JSON.stringify(performance)); // restored.bars plays or writes MIDI
```

The JSON envelope `{format: 'vapor-music', version: 1, bars: […]}` includes the performed events, stock instrument indices, custom patch IDs, ties, and automation. Pass its bars to either engine. An application can replay this file without installing its author's writing rules. The compact signed score URLs above store stock grammar decisions instead.

## Optional TinyStories conductor

The composer uses deterministic rules when you omit `conductor`. To use model decisions, supply the matching model and tokenizer as `ArrayBuffer` or typed-array views, or host both files in a directory. The loader checks their exact lengths and pinned SHA-256 hashes before creating a conductor. File or verification errors reject the load. Both files and their license are identified in the [third-party notices](../THIRD_PARTY.md).

```js
import {createScore, loadConductor} from 'vapor-music/score';

// const conductor = await loadConductor({model: modelBytes, tokenizer: tokenBytes});
const conductor = await loadConductor({baseURL: new URL('/models/', location.href)});
const score = createScore({seed: 21, conductor});
score.nextPair(); // reproducible seeded opening
score.nextPair(); // infer the next phrase from its musical cue
```

The expected filenames are `stories260K.bin` and `tok512.bin`. Inference runs in the caller's thread. A host with a low-latency audio loop can load the conductor in a module worker and submit the result to `nextPair({plan})`. The distribution also includes the original conductor and resonator workers in `runtime/musicbox/`. Preserve the relative runtime layout when self-hosting.

## Perform handwritten music

```js
import {createBar, createTransport} from 'vapor-music/sound';

const bar = createBar({qpm: 84, meter: [3, 4], notes: [
  {voice: 3, instrument: 'muted-synth-bass', pitch: 48, at: 0, length: 2.9, velocity: 62},
  {voice: 4, instrument: 'celestial-harp', pitch: 67, at: 1, length: .75, velocity: 55}
]});
const context = new AudioContext(); // from a user gesture
const transport = createTransport(context, [bar]);
await transport.play();
// transport.pause(); await transport.play(); transport.close();
```

The same `Bar[]` plays through Web Audio or exports through `midiFile`. The legacy `instruments` catalog has 60 timbres covering percussion, keyboards, strings, winds, guitar, bass, synthesizers, and historical voices. `instrument('sine-pluck')` looks up its stock tone and General MIDI program. `voices` lists the 15 seats and zero-based MIDI channels. Stock compositions in these editions are instrumental. The drum kit uses seat 6 and General MIDI percussion pitches. The analog drone uses seat 14 and one of the roles `pedal`, `fifth`, or `colour`. Use the [v19 vocal guide](vocals.md) to write sung phrases with Emma.

| Field | Unit or meaning |
| --- | --- |
| `qpm`, `meter`, `beats` | Quarter notes per minute, written time signature, and quarter notes in the measure |
| `voice`, `tone` | Seat and stock instrument indices. `createBar` also accepts a named `instrument` |
| `at`, `length` | Onset from the start of the bar and key-down duration, in quarter notes |
| `pitch`, `velocity` | MIDI note 0–127 and strike velocity 1–127 |
| `mix`, `room`, `taps` | Relative level, room send, and optional quarter-note tape heads |
| `course`, `fret`, `strumDirection` | Guitar string numbered from the lowest at 0, fret numbered from open at 0, and upstroke or downstroke |
| `bend` | Pairs of fractional note duration and pitch offset in cents. The glide synth approaches the destination pitch through this curve |
| `grain` | Optional delay gesture with a 32-bit seed, amount from 0 to 1, and motion `repeat`, `lift`, or `reverse` |
| `environment` | Optional bar event for `wind`, `brook`, `insects`, or `surf`, with onset and length in quarter notes, a 32-bit seed, stereo pan from −1 to 1, and level from 0 to 1 |
| `palette` | One stock tone per seat in each measure. Vacant seats contain `null` |

An acoustic strum uses damped strings and body resonances. The `clean` electric guitar patch models a pickup and amp response. Each stroke contains individual notes with distinct onset, pitch, string, and velocity. The glide synth connects a repeating middle-register line. MIDI preserves the guitar strokes and synth bends. Granular delay and environmental synthesis play through the sound engine and are preserved in the performance JSON and signed score. The delay takes its input from the played instrument or drum. Four moving heads can repeat, pitch, or reverse short pieces of the attack. The wind, water, and insect voices are generated from noise and oscillators.

`createTransport` takes an iterable or async iterable of bars. `play()` resolves when it schedules the first bar. `pause()` silences its graph and the next play resumes from the start of the interrupted measure. A finite source reaches `ended` and its tails can ring until `close()`. Closing releases the timer, voices, and source iterator. The caller owns the audio context.

To use your own clock or an `OfflineAudioContext`, call `createInstrument(context)`, await `prepare(bars)`, then call `bar(bar, startInContextSeconds)` for each prepared measure. Advance the clock by `bar.beats * 60 / bar.qpm`. `volume(level)` sets the output level from 0 to 1. `diagnostics()` reports synthesis, cache, and active voices. Call `close()` after the release tails.

For an unpitched timeline, `environmentRegions([{bar, start}, ...])` from `vapor-music/sound` accepts chronological measures in context seconds. It returns `{kind, start, end, pan, bar}`. Editions 16 onward expose the scheduled wind, brook, insects, and surf, including the source-duration cap. Ambient editions 13–15 expose the shore swells and release; these use moving stereo pan (`pan: null`). A window beginning inside an archived scene may include `shoreStart`, the context time where its contiguous same-seed shore began. `instrument.environmentAt(context.currentTime)` returns each sounding source’s automated linear channel gain and stereo pan. The archived shore combines its body and foam branches by power. Silence returns an empty array.

## Add an instrument

A patch descriptor gives an instrument a stable ID, a playable MIDI pitch range, and bounded expressive controls. Register it with `createInstrument`, and pass the same descriptor to `createBar`. Each performed note carries its patch ID, control settings, and fallback MIDI program as structured JSON values. MIDI export writes that program for the seat and restores the stock program when the seat changes instrument.

```js
import {createBar, createInstrument, definePatch} from 'vapor-music/sound';

const bell = definePatch({
  id: 'soft-bell', name: 'Soft bell', range: [48, 96],
  controls: {brightness: {min: 0, max: .3, default: .16}},
  midi: {instrument: 'celesta', program: 14},
  render({pitch, seconds, sampleRate, controls}) {
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    return Float32Array.from({length: Math.ceil((seconds + .25) * sampleRate)}, (_, i) => {
      const phase = 2 * Math.PI * hz * i / sampleRate;
      return (.5 * Math.sin(phase) + controls.brightness * Math.sin(2 * phase)) *
        Math.exp(-5 * i / sampleRate);
    });
  }
});
const sound = createInstrument(context, {patches: [bell]});
const custom = createBar({notes: [
  {voice: 0, instrument: bell, controls: {brightness: .25},
    pitch: 72, velocity: 64, at: 0, length: .75}
]});
await sound.prepare([custom]);
sound.bar(custom, context.currentTime + .08);
```

A renderer returns nonempty mono `Float32Array` samples between −1 and 1. It receives a seeded `random()` for reproducible variation. The engine caches each distinct pitch, velocity, gate, and set of control values, then applies the performed timing, expression, routing, and release. Omit `midi.program` to use the stock fallback instrument's General MIDI program. Use separate seats for independent MIDI programs in one bar.

For a deployable browser example, copy the two entry modules, `runtime/`, and `examples/` to the same public directory and serve them over HTTPS or localhost. The included import map resolves both package names without a bundler. TypeScript declarations ship with both entry points. The repository runs `npm test` and `npm run typecheck`. Set `VAPOR_MODEL_DIR` to a local directory containing the two model files to include their inference in the tests.
