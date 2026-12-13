# Play recordings in a score

Turn one vocal take into a lead and a second part that plays individual syllables. The score carries the melody. A sample pack beside it maps part names to local WAVs and slices of those WAVs.

```sh
vm=./node_modules/.bin/vapor-music
"$vm" pack - --take lead=line.wav --chop bits=lead < song.txt > pack.json
"$vm" render - --samples pack.json --rate 48000 --stems mix < song.txt
```

Run the commands in the folder with the recordings, using a new pack name and an unused output path. Send `mix/mix.wav` for listening. To let someone edit the samples, give them `song.txt`, `pack.json`, and the WAVs together. A browser opening the score URL plays the instruments and the `emma` sine guide. The score contains no sample paths and cannot ask the CLI to open recordings.

## Sing a take and cut it

After [setting up the local singer](vocals.md#build-a-local-bank) through step 2, run the following in the same directory. The first bar sings “light, night.” The second answers with the words in the other order.

```sh
vm=./node_modules/.bin/vapor-music
printf '%s\n' 'v19.Flash/tempo=120/key=Am/human=0/auto=off/lead:emma.words=light,night.gate95/bits:emma.words=night,light,night.dly20/d:k909/A=chords:Am,Am;lead:K.1--3---,.;bits:K.,5.7.5---;d.k:Xxxx' > song.txt
python node_modules/vapor-music/voice/sing.py song.txt --part lead --model-dir .cache/kokoro --out line.wav
"$vm" pack - --take lead=line.wav --chop bits=lead < song.txt > pack.json
"$vm" check - --samples pack.json < song.txt
"$vm" render - --samples pack.json --out flash.wav < song.txt
```

Supply a dry take aligned to time zero, with the opening rest and any final note beyond the bar intact. A whole take can play on a part with no notes. You can use your own recording or any offline singer. Repeat `--take` for harmonies. Each `--chop` binds a second `emma` part to one of those takes. It looks up the labels the second part plays, picks the longest matching note up to the next attack, and keeps up to 50 ms of consonant pickup when there is room. A missing word stops the command. For finer cuts, edit `start` and `end` in the JSON.

The CLI pins each WAV’s bytes in `sha256` and each take’s performed part in `hash`. A new file, tempo, lyric, or melody can put a take out of sync. Check and render reject a changed pin. After changing a line, record it again and make a fresh pack. Volume and pan edits leave the take valid. Chopped parts can play a new melody with the same cuts.

## Map your own sounds

Write a UTF-8 JSON file with `version` and `parts`. This example routes the lead through its score effects, cuts two words, and plays a bell in place of a keyboard. Use part names from your score.

```json
{
  "version": 1,
  "parts": {
    "lead": {"take": "line.wav"},
    "bits": {"slices": {
      "light": {"file": "line.wav", "start": 0.21, "end": 0.90, "root": 57},
      "night": {"file": "line.wav", "start": 0.98, "end": 1.89, "root": 60, "reverse": true}
    }},
    "keys": {"slices": {"default": {"file": "bell.wav", "root": 72, "gain": 0.7}}}
  }
}
```

- A `take` plays once from time zero. Include the rests and all repeated sections in the file. It plays at its recorded speed until the file or the render ends.
- For `slices`, `emma` selects the sung label, a kit selects the drum lane such as `k` or `s`, and other parts use `default`. A missing slice falls back to `default` if present. Otherwise the renderer names the missing slice and stops. A supplied pack takes precedence over a voice bank for the parts it binds.
- Set `start` and `end` in seconds from the beginning of the file. They default to the file boundaries. Each slice lasts 4 frames to 30 seconds in the source.
- A pitched note changes playback speed relative to `root`, the recorded MIDI pitch from 0 to 127, default 60. An octave up plays twice as fast. The note gate can shorten the slice. Ringing notes and kit hits play the full slice, and kit hits keep the recorded pitch. Set `reverse` to `true` to play backward. The default is `false`. Linear `gain` runs from 0 to 4 and defaults to 1.
- On disk, `sha256` is optional. If present it must cover every referenced WAV with its lowercase SHA-256 digest. A `take` accepts an optional `hash` from `takeHash(performance, partId)`. Handwritten packs without those fields skip the corresponding identity checks.

## Connect another source in Node.js

The `vapor-music/samples` entry point loads local WAV files or accepts decoded audio from your own sampler. Pass the same `samples` object to the checker and mixer.

```js
import {readFile} from 'node:fs/promises';
import {check, renderStems} from 'vapor-music';
import {readSamplePack} from 'vapor-music/samples';

const samples = await readSamplePack('pack.json');
const score = (await readFile('song.txt', 'utf8')).trim();
const {performance, warnings} = check(score, {samples});
if (warnings.length) throw new Error(warnings.join('\n'));
const mix = renderStems(performance, {samples, rate: 48000});
console.log([...mix.stems.keys()]);
```

Use `await pinSamplePack(manifest, directory)` to validate files and return a copy with WAV digests before saving a pack. To feed decoded audio directly, supply a map of filenames to channels. The adapter copies the samples when you create the pack. Omit disk hashes in this form.

```js
import {createSamplePack} from 'vapor-music/samples';
import {render} from 'vapor-music';

const rate = 24000;
const left = Float32Array.from({length: rate}, (_, i) =>
  .3 * Math.sin(2 * Math.PI * 440 * i / rate) * Math.exp(-5 * i / rate));
const parts = {keys: {slices: {default: {file: 'tone.wav', root: 69}}}};
const samples = createSamplePack({version: 1, parts}, new Map([['tone.wav', {rate, left}]]));
const mix = render('v19.Ring/keys:piano/A=chords:Am;keys:K1.3.5.8.', {samples});
console.log(mix.rate, mix.left.length);
```

## File and memory limits

A pack holds 1 to 64 parts, at most 1,024 slices, and up to 64 distinct WAV files. The JSON limit is 1 MiB. Use 1 to 24 lowercase letters per slice label.

Keep WAVs beside the JSON file. Give each a name up to 128 characters including `.wav`, starting with an ASCII letter or digit. The rest can contain ASCII letters, digits, dots, spaces, underscores, and hyphens. Avoid Windows device names. Sample files and the JSON file must be regular files without symbolic links.

Use mono or stereo WAVs with 16-, 24-, or 32-bit PCM or 32-bit float at an integer rate from 8,000 to 96,000 Hz. Each file can run up to 30 minutes. Keep source WAVs within 256 MiB total and decoded float channels within a separate 256 MiB total. Float samples must be finite and between -16 and 16. The [stem output limit](stems.md#render-stems-in-javascript) applies separately.
