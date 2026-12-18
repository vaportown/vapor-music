# Export stems for a remix

Move a score into a digital audio workstation with one stereo WAV per part. Vapor Music renders the parts together so the bass ducks under the same kicks as in the mix.

```sh
score='v19.Slip/tempo=165/key=Gm/d:kimpact/b:fuse.duck75/v:filament.port90.warp55.dly25/A=chords:i,bVI;d:~four;b:11111111;v:K1---p5---;into:chop4'
vapor-music render "$score" --rate 48000 --stems slip
```

Use a new directory for each take. From a source checkout, replace `vapor-music` with `node bin/vapor-music.mjs`. The CLI accepts 44100, 48000, or 96000 Hz and defaults to 44100.

Add `--voice-bank file.json` to use [local syllables](https://github.com/vaportown/vapor-music/blob/v2.15.1/docs/vocals.md#build-a-local-bank).

Add `--samples pack.json` to [play local recordings](https://github.com/vaportown/vapor-music/blob/v2.15.1/docs/samples.md). Each whole take or set of slices uses the original part’s stem. The JavaScript equivalent is the `samples` option.

## Line up the tracks

1. Import the numbered files together at the start of the session. Turn off automatic warping and normalization. Keep each file in stereo at 0 dB.
2. Listen with `00-returns.wav` enabled. It carries the shared echo, granular cloud, and room, including their tails. Mute it to replace those effects.
3. Play `mix.wav` alone to hear the master processing. Keep its start aligned with the numbered files. The renderer compensates for the limiter’s 3 ms lookahead.
4. If the score uses tape on the master, its delay varies around 8 ms. Set `tape0` in `master` and render again to compare attack timing.

| File | Signal |
|---|---|
| `01-d.wav`, `02-b.wav`, `03-v.wav` | The drum kit, bass, and voice, each with its own inserts, pan, ducking, and level changes |
| `00-returns.wav` | One stereo return for all parts, so a muted voice can leave echoes here |
| `mix.wav` | The mastered 16-bit reference. In stem mode, `--out path.wav` puts it at another unused path. |

The numbered files use 32-bit float WAV to preserve peaks above 0 dBFS. Their sum reproduces the signal entering the master, within floating-point rounding. The automatic mix trim and scene edits (`chop`, `brake`, `cut`, and `fade`) apply to each file. Master effects such as `pump`, saturation, and limiting apply to the reference alone.

Each declared part gets a file, including silent parts. A kit occupies one stereo track. To separate a kick from the hats, write them on two kit parts. Transition sounds can add a part called `fx`, or `@fx` if the score uses `fx` already. Numbers preserve score order even when names differ only in case. File names include the first 64 characters of the part name.

## Render stems in JavaScript

```js
import {parseTrack, perform, renderStems} from 'vapor-music';

const performance = perform(parseTrack('v19.Fall/tempo=160/v:shard.warp30.rev30/A=chords:Am;v:K1---p5---'));
const mix = renderStems(performance, {rate: 48000, tail: 6});
const voice = mix.stems.get('v');
console.log(voice.left.length, mix.returns.left.length, mix.left.length);
```

`renderStems` is also available from `vapor-music/audio`. Every track has `left` and `right` arrays of 32-bit floats and a `rate` in Hz. The top-level arrays hold the mastered mix. The `stems` map keeps full part names and `returns` holds the shared effects.

Use a whole sample rate from 8000 to 96000 Hz and a nonnegative `tail` in seconds. The default tail is four seconds. You can pass a note `cache` and a `voiceBank`. Render the whole score without `solo` or `from` so every part shares one clock and balance.

The renderer limits output arrays to 1 GiB. Each frame takes eight bytes per stereo track, counting all parts, the return, and the mix. Leave extra memory for the note cache, effects, and WAV encoding. If the score exceeds the limit, shorten the arrangement or tail, remove parts, or lower the sample rate.
