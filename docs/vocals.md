# Render a vocal part offline

Sing `emma` parts offline, make [word chops](samples.md#sing-a-take-and-cut-it), and export the melody to MIDI. The browser generates a sine lead for these parts. To sing the labels on your machine, use the [local bank builder](#build-a-local-bank) or [phrase renderer](#record-a-connected-line).

```text
v19.Wake/tempo=112/key=Em/human=0/auto=off/vox:emma.words=light,night.reg56.formant-3.port95/A=chords:i;vox:K1--.p3---/B=A;vox.reg:68;vox.formant:0/C=B;vox.reg:80;vox.formant:2;vox.bend:-2;vox.flip:20/form=A.B.C
```

This example puts the same pair of labels in three registers. The optional tools use Python and Kokoro’s British English `bf_emma` voice. The package includes pronunciation text. You supply any audio takes to the Node.js renderer.

## Put each syllable on a note

1. Declare a part with `vox:emma.words=go,go,high,low.port85.human0`.
2. Write `A=chords:i,i;vox:~upcut`. This two-bar phrase repeats the root twice, glides up an octave on “high,” lands on the root for “low,” and leaves the second bar open.
3. Add `B=A;vox.words:you,me,oh,ah;vox:~hocket`. The new words enter in the spaces after the downbeats.
4. Put `form=A.B` at the end of the score.

Each attack takes the next word. A chord takes one word for all its pitches. Holds (`-`) and rests (`.`) take none. When a clip repeats inside a scene, the word list keeps moving. Each scene starts at the first word, including repeats in `form=`. Without `words` the renderer looks for `oh` in the supplied bank. The browser accepts labels of 1–24 lowercase ASCII letters.

Use short vowels (`ah`, `ee`, `oh`) for rapid repeats. Give `light` and `night` enough time for their consonants. At 164 bpm a sixteenth lasts about 91 ms and an eighth about 183 ms. If “night” loses its final consonant in a busy passage, add a hold and take the time from the next rest.

## Change the delivery

| Gesture | Write | What changes |
|---|---|---|
| Move the melody | `vox.reg:56`, `vox.reg:68`, `vox.reg:80` | These register centres put `K1` in E minor on E3, E4, and E5. Use `oct1` for a relative octave shift. |
| Reshape the vowel | `vox.formant:-3` | Shift vocal resonances down three semitones while keeping the sung pitch. Range −12 to 12. |
| Connect two attacks | `vox:K1---pu1---` with `port95` | Glide into the second note over up to 95 ms. The glide shortens on a short vowel. |
| Let the pitch fall | `vox.bend:-2` | Bend down two semitones over the latter half of the vowel. Range −24 to 24. |
| Reverse a syllable | `vox.flip:100` | Reverse each sung note. Use 0 for forward playback and 50 to blend equal amounts of both directions. |
| Hold a pitch steady | `vox.vib:0` | Remove vibrato. `vib12` gives a depth of 12 cents on longer vowels. |
| Lock to a roll | `vox.human:0` | Remove timing and velocity variation for this scene. The written swing and lag remain. |

Try `vox:emma.words=stay,stay,oh,ee.formant2.drive18.dly20` over a repeated `fuse` bass. For the answer, put `vox.flip:35` in a second scene and remove the bass for two beats. The voice reverses within each note, so the words stay in their original order.

## Build a local bank

Use Node.js 20+ and Python 3.12 in a new project directory. The first two steps need network access. Afterward you can make new syllables and render them offline.

1. Install the package and the optional builder dependencies in a virtual environment.

   ```sh
   npm install https://github.com/vaportown/vapor-music/releases/download/v2.17.0/vapor-music-2.17.0.tgz
   python3.12 -m venv .venv
   . .venv/bin/activate
   voice=node_modules/vapor-music/voice
   python -m pip install -r "$voice/requirements.txt"
   ```

2. Cache the pinned Kokoro configuration, weights, and `bf_emma` voice. The builder verifies all three files by SHA-256. `--fetch` exits after verification.

   ```sh
   python "$voice/build.py" --model-dir .cache/kokoro --fetch
   ```

3. Look up “sky” and “night” in Misaki’s British English dictionaries on your machine. Review the phonemes in `words.json` before building the bank. This adds “sky” and supplies a slower take of “night.”

   ```sh
   python "$voice/pronounce.py" sky night --out words.json
   cat words.json
   python "$voice/build.py" --model-dir .cache/kokoro --words words.json --speed 0.9 --out sky.json
   ```

4. Use the bank when checking and rendering. The example changes “high” in a shareable score to the local “sky.”

   ```sh
   score='v19.Take/tempo=124/key=Em/auto=off/vox:emma.words=high,night.port90/A=chords:i,i;vox:K1---p5---'
   local_score=$(printf '%s' "$score" | sed 's/high,night/sky,night/')
   ./node_modules/.bin/vapor-music check "$local_score" --voice-bank sky.json
   ./node_modules/.bin/vapor-music render "$local_score" --voice-bank sky.json --out sky.wav
   ```

The lookup chooses the default pronunciation when a word has more than one. Spell an alternative in the JSON file with the [stock phonemes](../voice/words.json) as a guide. For example, use `"close":"klˈQz"` for the verb and `"close":"klˈQs"` for the adjective. Split longer words into syllables and give each one a label to sing it on a separate note.

In a source checkout use `voice=voice` and `node bin/vapor-music.mjs` for the CLI. Leave off `--words` to rebuild the stock list. Select a fresh `--out` path for each take. The builder accepts 1–96 labels of 1–24 lowercase ASCII letters, each with 1–40 phoneme symbols. Use one voiced syllable per label. If a vowel is too short to mark, lower `--speed` within 0.6–1.3.

## Record a connected line

For a longer melody, sing the notes as one dry take. Kokoro speaks adjacent syllables together. The renderer uses the duration of each phoneme to place the vowel on the beat, borrows time for the consonant before it, and stretches the middle of the vowel. WORLD follows the melody with a continuous pulse through each phrase.

After steps 1 and 2 above, save the score as one URL or one line per setting in a text file. Choose a single-note `emma` part.

```sh
printf '%s\n' 'v19.Take/tempo=124/key=Em/auto=off/vox:emma.words=high,night.port90/A=chords:i,i;vox:K1---p5---' > take.txt
python "$voice/sing.py" take.txt --part vox --model-dir .cache/kokoro --out lead.wav
```

The 24-bit mono WAV starts at the beginning of the score, including any rests. A [sample pack](samples.md) places it at time zero on the original part in the mix and [stems](stems.md). Leave a rest before the first syllable for its consonants. Use `--words words.json` to extend or replace the pronunciations, `--seed 7` for another take, and `--speed 0.85` to slow the source speech without changing the tempo.

Each note can last up to 16 seconds. The take starts at time zero and includes any final note that runs past the last bar. Write each harmony as a separate part. The take follows the score’s tempo changes, swing, timing, pitch, velocity, glides, bends, vibrato, and formants. Play it with the part’s inserts and sends. Add a second `emma` part and `--chop bits=vox` to the pack command to reuse its words in another rhythm.

```sh
./node_modules/.bin/vapor-music pack - --take vox=lead.wav < take.txt > pack.json
./node_modules/.bin/vapor-music render - --samples pack.json --stems vocals < take.txt
```

## Load a bank from JavaScript

Print the available words with `./node_modules/.bin/vapor-music list words --voice-bank sky.json`. The same bank works with `check`, `render`, `renderAll`, and `createRenderer`. Save this code as `listen.mjs` beside `sky.json` and run `node listen.mjs`.

```js
import {readFile, writeFile} from 'node:fs/promises';
import {check, createVoiceBank, encodeWav, renderAll} from 'vapor-music';

const voiceBank = createVoiceBank(JSON.parse(await readFile('sky.json', 'utf8')));
const text = [
  'v19.Answer', 'tempo=132', 'key=Dm', 'auto=off',
  'vox:emma.words=sky,night.port80', 'A=chords:i,i;vox:~sigh'
].join('/');
const {performance, warnings} = check(text, {voiceBank});
if (warnings.length) throw new Error(warnings.join('\n'));
const {left, right, rate} = renderAll(performance, {voiceBank});
await writeFile('answer.wav', encodeWav(left, right, rate));
```

Only labels present in the supplied bank use its audio. A missing label gives a warning and plays the sine guide. Share the WAV for the performance or keep the score and JSON bank together for editing. See [exporting stems](stems.md) to move a session into a digital audio workstation.

### How the vowel holds its pitch

The builder synthesizes 24 kHz mono speech on the CPU. WORLD estimates the pitch of the voiced section, and the builder marks one pulse per period. The Node.js renderer overlaps short windows around these marks. Moving the windows closer raises pitch. Changing the read speed within each window shifts the vowel resonances. The consonants at either end play separately so that stretching a sustained note gives most of the extra time to the vowel.

See [third-party notices](../THIRD_PARTY.md) for model provenance and licenses.
