# Split a recording or turn it into MIDI

Use `media stems` for a mixed recording. Use `media notes` for one instrument, voice, or drum kit. If you have the score, [render its parts directly](stems.md) to keep each sound isolated.

Try both paths with a four-second phrase. Run these commands in a fresh directory with Vapor Music installed. From a source checkout, use `node bin/vapor-music.mjs` in place of `"$vm"`.

```sh
vm=./node_modules/.bin/vapor-music
score='v19.Take/tempo=120/human=0/auto=off/bass:fingerbass/piano:piano/drums:k909/A=chords:C,F;bass:C2-E2-G2-E2-,F2-A2-C3-A2-;piano:C4+E4+G4---,C4+F4+A4---;drums.k:x...x...;drums.s:..x...x.;drums.h:.x.x.x.x'
"$vm" render "$score" --stems source
"$vm" media stems source/mix.wav --to 4 --out layers
"$vm" media notes source/01-bass.wav --to 4 --kind bass --patch ubass --bpm 120 --key C --chords 'C,F' --out take
"$vm" render - --stems playback < take/score.txt
"$vm" brief - --section 1 --part line1 --instruction "Hold the last note" < take/score.txt
```

Listen to `layers/harmonic.wav` and `layers/percussive.wav` together from time zero. [Median filtering](https://www.audiolabs-erlangen.de/resources/aps-w23/papers/2010_FitzGerald_HarmonicPercussiveSep_DAFx.pdf) favors sustained tones in one file and attacks in the other. A piano can appear in both. Use the [optional models](#install-the-optional-models) when you need a separate bass or vocal.

Import `take/notes.mid` to keep the measured timing. Listen to `playback/mix.wav` for the same pitches on a score grid with an upright bass. The final command prints an edit request for the first part of the score. The recording stays on your machine.

## Put the parts on one timeline

Try the drum track against the bass you recovered above. Give `media arrange` two to eight `notes.json` files from recordings with a common start. Include up to one drum kit.

```sh
"$vm" media notes source/03-drums.wav --to 4 --kind drums --out kit
"$vm" media arrange take/notes.json kit/notes.json --bpm 120 --grid 8 --key C --chords 'C,F' --out band
"$vm" brief - --section 1 --part bass --instruction "Answer the snare in bar 2" < band/score.txt
```

Open `band/score.txt` from Studio’s folder menu. Solo the bass, bring the drums back in, and compare the space on either side of the snare. To hear both parts right on the grid, repeat the arrangement with `--timing grid --out straight`. The default, `played`, keeps small shifts in the attacks. The two MIDI files have the same timing.

- `band/notes.mid` is a type 1 MIDI file with one track per input and a tempo track. The earliest **selection start** sets time zero. If the bass selection starts at 2 seconds and the drums at 3, the drum track starts a second later. Select matching ranges on separate files exported from the same mix. The command cannot infer where unrelated recordings start.
- `band/arrangement.json` records each track’s offset, source and report digests, and notes on the common clock. Read `tracks[].notes[].part` to find the score part. Overlapping releases can split a piano into `piano` and `pianov2`. The command computes a new grid from the measured times, so you can change meter or tempo without analyzing the audio again.
- Keep the reports within 32 MiB combined, the selections within one ten-minute span, and the total at or below 50,000 notes. Check `warnings` before opening the score. A score longer than four minutes can render in the CLI. Choose a shorter selection for Studio, which also limits edits to 64 KiB of score text, 20,000 notes, and 128 scenes.

## Give an agent the changes

Listen to the turn from C to F in bar 2. `--chords 'C,F'` puts that change in the score and in the edit request. A bass line alone can fit several harmonies. Enter the changes you know. Omitting both options gives the score a C major placeholder.

Both `media notes` and `media arrange` accept `--key` and `--chords`. Set them on the combined take even if one part already has a chart. The arrangement reads only measurements and instrument settings from each input. The report includes `harmony` when you supply either option. The detected pitches, attack times, and MIDI stay the same.

For a four-bar vamp, try `--key C.mix --chords 'I13,-,bVII13,-'`. Bar 4 holds B♭13 in C Mixolydian. A period divides one bar into equal parts, so `Dm7.G7,Cmaj7` gives D minor and G dominant two beats each in 4/4. See the [score language](language.md) for more chord symbols.

## Choose the passage and instrument

Each command writes to a new directory under a parent you choose. Use a local disk that supports hard links. An occupied path stops the run. The JSON index appears last. Wait for a successful exit before reading the take.

Use a regular local WAV file with one or two channels, 8000 to 96000 Hz, and 16-, 24-, or 32-bit PCM or 32-bit float samples. An installed FFmpeg adds MP3, FLAC, AIFF, and Ogg input. These decode to two channels at 44100 Hz. MP3 input uses FFmpeg’s [cache protocol](https://ffmpeg.org/ffmpeg-protocols.html#cache) to read gapless timing from the file. A recording without that timing may include padding at the end. For a loop, use a PCM WAV or set `--to` to the end of the phrase. The CLI rejects recording URLs and symbolic links to files.

Each input file and its decoded samples must fit separately in 256 MiB. The source can last up to 30 minutes. Select up to 10 minutes with `--from` and `--to` in seconds. The selected stereo float WAV must also fit in 256 MiB. The start becomes beat zero, so trim a count-in before asking for a score. Use the same range and tempo across parts.

| Option | Meaning |
|---|---|
| `--kind` | `melody`, `bass`, `guitar`, `piano`, `vocals`, `other`, or `drums`. A matching filename such as `bass.wav` sets the default. Other names use `melody`. |
| `--patch` | Playback instrument from `vapor-music list instruments`. Choose a kit for drums or a pitched instrument for a melody. |
| `--bpm` | Quarter notes per minute, 20 to 300. Without this option, repeated attacks suggest a tempo between 60 and 200. A weak pulse falls back to 120. Check for half or double tempo. |
| `--beats` | Quarter notes per bar, 1 to 24. The default is 4. |
| `--meter` | Use a time signature such as `7/8` in place of `--beats`. Count 1 to 24 units of 2, 4, 8, or 16. Choose a grid that gives a whole number of steps per bar. The tempo counts quarter notes in every meter. |
| `--grid` | Score steps per quarter note, 2, 3, 4, 6, or 8. Use 3 for triplets or the default 4 for sixteenth notes. |
| `--timing` | `grid` snaps each attack to the closest step. Choose `played` to keep a drummer’s push or a late guitar entry within 99 ms of that step, rounded to the nearest millisecond. The default is `grid`. |
| `--key` | Score key such as `Dm`, `F#m`, or `C.mix`, up to 64 characters. A key on its own uses the tonic chord. |
| `--chords` | Commas separate bars, a period splits a bar, and `-` holds a chord. Start with a chord. The pattern repeats from the start of the selection. Use up to 4,096 characters, 256 bars after expanding repeats such as `G7*2`, and 16 slots per bar. |
| `--min-confidence` | A cutoff from 0 to 1. Defaults to 0 for built-in analysis, 0.4 for Basic Pitch, and 0.5 for Basic Pitch on bass. Lower it for missing notes or raise it to reject bleed. |

For a performance with quick releases, try `--timing played --grid 8`. The finer grid separates more of the attacks. For a pitched note no longer than 70% of one step, played timing adds the short mark `q` to lift the finger partway through the step. Compare against the companion MIDI file to check the release.

The built-in [YIN pitch detector](https://pubmed.ncbi.nlm.nih.gov/12002874/) follows one note at a time. For overlapping pitches on one instrument, use Basic Pitch.

For a bass line, use `--kind bass`. It looks for a steady pitch inside short, isolated notes. A lower tone at the attack can put a note an octave too low, so the tracker also checks the pitch as the note dies away. On a short bend it checks the last cycles for a stable landing. To find a soft attack, it looks back from the steady pitch for earlier cycles of the same note. A synth’s suboscillator can sound a second pitch an octave below the part. If an octave sounds wrong, solo that bar and compare it with the bass recording.

For isolated drums, `--kind drums` estimates kick, snare, and hi-hat from changes in spectral energy. Include at least eight similar snare accents so the tracker can learn the sound of the head and wires. Listen for soft strokes between them. Start with the dry track when you can. Delay can register as extra hits. If eight different accents each return with the same delay and gain, the tracker can mistake deliberate copies for echoes.

A hat starts on the closed lane (`h`). When its tone matches the short strokes and a later strike or a quick pedal closure cuts off the ring, the tracker can mark it open (`o`, MIDI 46) and extend it to the closure. Check for missed ghost notes and open hats. Toms, cymbals, and simultaneous hits can confuse it.

## Read a take as an agent

Both `media stems` and `media notes` print one JSON object. `input.sha256` identifies the original file, and `input.startFrame`, `input.frames`, and `input.rate` locate the selection in decoded audio. `engine` identifies the analysis method. Model runs include `modelSha256` and package versions.

- `stems.json` lists each file, its SHA-256 digest, peak, and RMS. Keep the files aligned at unity gain. Stereo float samples can exceed full scale. The estimates sum to the selected input within floating-point rounding. Demucs puts unassigned audio in `other.wav`.
- `notes.json` holds every retained note. Standard output previews up to eight. Compare `candidateCount` with `noteCount`, inspect `warnings`, and check `tempo.source` for `given`, `estimated`, or `fallback`. Confidence measures periodicity, band dominance, or model activity. Compare it within one method.
- Each note has a MIDI `pitch`, `name`, `velocity`, `confidence`, local `start` and `end` in seconds, and `beat` and `lengthBeats` before quantization. YIN includes a cents estimate. Drums include a lane. `notes.mid` preserves the timing to the nearest tick at 480 ticks per quarter, with drums on channel 10. The end of each track includes the final rest. A note at the cut lasts at least one tick.
- `score.txt` uses absolute pitches and a fixed tempo. Whole bars of silence at the end of a selection stay available for editing. For a whole number of bars, `--timing played` can place a pickup on the last free step with a delay of up to 99 ms. If rounding adds a bar, use the MIDI to loop the selection. The key and chord symbols give an agent context for later edits. `step` starts at zero and `steps` gives the rounded duration. Independent releases can occupy different parts. `scoreTiming` tells you which timing mode produced the score. Check `warnings` for shifts that exceed 99 ms. A drum lane plays once per grid cell. If several hits share a cell, the strongest wins. Use a finer grid for repeated strikes. Use a note’s `part`, one-based `section`, and global one-based `bar` to locate it for an edit.

Silence or a cutoff that removes every event stops the command. Select a shorter phrase for more than 50,000 candidate notes. If the score would need more than 32 independent voices or exceed a [score limit](reference.md#limits), the command preserves MIDI and JSON, reports `score: null`, and explains the omission in `warnings`.

## Analyze WAV data in JavaScript

Try this with the bass stem from the first example. The same functions accept WAV bytes from a browser’s File API.

```js
import {readFile, writeFile} from 'node:fs/promises';
import {decodeWav, splitRecording, transcribeRecording} from 'vapor-music/recording';

const audio = decodeWav(await readFile('source/01-bass.wav'));
const {harmonic} = await splitRecording(audio, {from: 0, to: 4});
const take = await transcribeRecording(harmonic, {
  kind: 'bass', bpm: 120, meter: [4, 4], grid: 8, timing: 'played', key: 'C', chords: 'C,F',
});
console.log(take.notes.map(note => [note.name, note.start]));
await writeFile('phrase.mid', take.midi, {flag: 'wx'});
if (take.score) console.log(take.score);
```

The split returns `harmonic` and `percussive`, each with a sample rate in `rate` and two float channels in `left` and `right`. Pass either to `encodeFloatWav` to save a stereo WAV. Both analysis functions accept a time range in seconds and an `AbortSignal` in `signal`. Run them in a worker to keep the editor responsive. They use the built-in analysis. The optional models run through the CLI.

To build a score in the browser or a Node.js tool, pass the measured notes and a start offset in seconds for each track. When both selections start together, omit the offsets. Pass each take’s `duration` in seconds to keep its final rest. The example passes the full transcriptions with their durations.

```js
import {arrangeTranscriptions} from 'vapor-music/recording';

const drums = await transcribeRecording(decodeWav(await readFile('source/03-drums.wav')), {
  kind: 'drums', to: 4,
});
const band = arrangeTranscriptions([
  {...take, patch: 'ubass'},
  drums,
], {bpm: 120, grid: 8, key: 'C', chords: 'C,F'});
await writeFile('band.mid', band.midi, {flag: 'wx'});
console.log(band.warnings, band.tracks.map(track => track.id));
```

## Install the optional models

Analysis runs locally on the CPU. Vapor Music ships no weights and downloads nothing at analysis time. The setup below uses [uv](https://docs.astral.sh/uv/) and curl in a POSIX shell. Keep the directory printed by the first command. Use the same shell for the following examples.

```sh
tools=$(mktemp -d ./recording-tools.XXXXXXXX)
printf '%s\n' "$tools"
uv venv --python 3.12 "$tools/venv"
. "$tools/venv/bin/activate"
uv pip install --only-binary=:all: numpy==2.5.4 scipy==1.17.1
"$vm" media doctor
```

The CLI uses `python3` from your active environment on macOS and Linux. On Windows it looks for `python`. `media doctor` reports installed and tested versions. With `--model` it verifies a pinned SHA-256 digest and loads the model. An unsupported file, missing dependency, or mismatched runtime stops the model run. You can run the built-in methods with Node alone.

### Transcribe chords with Basic Pitch

[Basic Pitch](https://arxiv.org/abs/2203.09893) estimates note activity and onsets. The helper uses Spotify’s [ONNX model](https://pypi.org/project/basic-pitch/0.4.0/) and [ONNX Runtime](https://github.com/microsoft/onnxruntime/blob/main/docs/Privacy.md) with telemetry disabled before startup.

```sh
uv pip install --only-binary=:all: onnxruntime==1.31.0
curl -q --proto '=https' --proto-redir '=https' -fsSL --no-clobber --max-filesize 230444 \
  -o "$tools/nmp.onnx" https://raw.githubusercontent.com/spotify/basic-pitch/9991303bba609a3b93089d13ec80d1d495083596/basic_pitch/saved_models/icassp_2022/nmp.onnx
"$vm" media doctor --model "$tools/nmp.onnx"
"$vm" media notes source/02-piano.wav --to 4 --kind piano --bpm 120 --model "$tools/nmp.onnx" --out chords
```

### Keep repeated guitar strokes

Try the nylon guitar in bars 5 through 8 of the bossa arrangement. Listen for the upper notes over the change in bass. A new stroke can start while the string is ringing. With Basic Pitch and `--kind guitar`, Vapor Music checks for a change in level or phase at the fundamental and its octave. It also waits for a steeper drop before cutting the tail.

```sh
"$vm" demo bossa a | "$vm" excerpt - --part gtr --start 5 --end 8 |
  "$vm" render - --out guitar.wav
"$vm" media notes guitar.wav --model "$tools/nmp.onnx" --kind guitar \
  --patch nylon --bpm 112 --grid 8 --timing played --out plucks
"$vm" render - --out replay.wav < plucks/score.txt
```

Compare `guitar.wav` and `replay.wav`. On this four-bar example, the score has 26 attacks. If a held note turns into two, try `--min-confidence 0.43` with a different output directory. Listen again for soft notes that dropped out. Check `plucks/notes.json` for the measured times before changing the grid.

### Separate instruments with Demucs

[Hybrid Transformer Demucs](https://arxiv.org/abs/2211.08553) estimates instruments from the mix. The [four-part model](https://huggingface.co/adefossez/HTDemucs) produces drums, bass, vocals, and other. The [six-part model](https://huggingface.co/adefossez/HTDemucs-6s) adds guitar and piano. These estimates can leak into one another. Inspect quiet parts before transcribing them.

```sh
uv pip install --only-binary=:all: torch==2.14.1 safetensors==0.8.0 demucs==4.1.0
curl -q --proto '=https' --proto-redir '=https' -fsSL --no-clobber --max-filesize 54885744 \
  -o "$tools/5c90dfd2.safetensors" https://huggingface.co/adefossez/HTDemucs-6s/resolve/3c5ee475be622df764938de97e4281a7b07ffa58/5c90dfd2.safetensors
"$vm" media doctor --model "$tools/5c90dfd2.safetensors"
"$vm" media stems source/mix.wav --to 4 --out parts --model "$tools/5c90dfd2.safetensors"
"$vm" media notes parts/bass.wav --bpm 120 --out bass
```

For the four-part model, use this file instead.

```sh
curl -q --proto '=https' --proto-redir '=https' -fsSL --no-clobber --max-filesize 84025440 \
  -o "$tools/955717e8.safetensors" https://huggingface.co/adefossez/HTDemucs/resolve/cbc8a9b1a87023b7fd74e7b3412e6321c0eab003/955717e8.safetensors
"$vm" media doctor --model "$tools/955717e8.safetensors"
"$vm" media stems source/mix.wav --to 4 --out quartet --model "$tools/955717e8.safetensors"
```

Review the terms for the recordings and weights you use. The [Basic Pitch](https://github.com/spotify/basic-pitch/blob/main/LICENSE) and [Demucs](https://pypi.org/project/demucs/4.1.0/) software licenses cover their respective code. The model cards linked above are separate sources for the weights.

## Measure the result from a source checkout

Run `node tools/media-bench.mjs` for an eight-second synthetic quartet. Add `--separator "$tools/5c90dfd2.safetensors"` and `--pitch "$tools/nmp.onnx"` to exercise the local models. The script compares each output with isolated signals from the same performance. Higher [SI-SDR](https://arxiv.org/abs/1811.02508) means less distortion after accounting for gain. A [note match](https://mir-eval.readthedocs.io/latest/api/transcription.html) requires the same MIDI pitch and an onset within 50 ms. `hitsWithOffset` also checks the release within 50 ms or 20% of the played duration, whichever is larger. Drum MIDI uses short triggers.
