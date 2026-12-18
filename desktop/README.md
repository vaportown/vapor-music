# Vapor Music for desktop

Select a phrase and compare two alternatives over the same bars. Vapor Music plays the score locally and can run a [Vapor](https://vapor.town/docs/getting-started) session beside the timeline.

Open Blue Atlas and press **2** to hear the first change. Press **1** to hear the working score, A. Use **F** to hear the change again. **Keep B** saves the proposal as A. **Undo** brings back the previous score and its alternatives. **Home** returns to the start of the song and **H** plays the demo highlight.

### Keep a phrase from B

In Blue Atlas, press **2**, then **R** outside the terminal or choose **Pick bars**. Try **All A**, then choose B for **Bars 11–12**. Choose **Selection** and the bar number to hear the descending answer. The slide connects the two bars. **Keep selection** saves that phrase and leaves the earlier bars in A. **Undo** restores both takes.

**Pick bars** appears beside **Keep** when a single part has two or more changes you can compare separately. Ties and slides stay together. Both takes share a pitch scale in each row. Choose **Score text** to compare the written notes. If a choice would change the voicing of another bar, the previous mix stays loaded. Choose **Restore previous selection** to see those picks again.

## Install

Choose your platform on [the Music page](https://vapor.town/music). You can compose, edit, and export without installing an agent.

- **Mac with Apple silicon**. Open the disk image and drag Vapor Music into Applications.
- **Linux x64**. Extract the archive and run `./install.sh` in the folder. Start Vapor Music from your applications menu. You can also open the executable named `Vapor Music` for a portable session. The desktop must allow Chromium to create its user namespace sandbox. On [Ubuntu 24.04](https://documentation.ubuntu.com/release-notes/24.04/), ask your administrator about an AppArmor profile for Vapor Music if the sandbox cannot start.

## Updates

On Mac, open **Vapor Music → Check for updates**. On Linux, open **Help → Check for updates**. The app checks on its own while open. Restart when the update is ready.

On Mac, the updater checks Apple's code signature before installation. On Linux, the installer creates a launcher in your applications menu. Updates verify the downloaded archive against the published SHA-256, stage a version in your user data directory, and switch the launcher for your next launch. Portable Linux copies can check for a newer version and open its download page.

If you installed 0.1.0, download a newer installer once to enable update checks.

## Ask for a take

Drag over bars 9 through 12 of the Blue Atlas lead. Open **Agent**, choose Codex, Claude Code, or Antigravity, and describe the change.

> Give the held note in bar 11 a lower answer. Leave the last beat open.

Choose **Prepare request**. Check the instrument, bars, and prompt. **Request data** shows the clip, timing, chords, and any mix notes. For drums, choose a lane such as Snare. If you cross a scene boundary, choose one of the displayed ranges for the edit. You can loop or share across scenes.

For a change to the rhythm section, open **Edit more parts** and select the bass and kick in the same bars. A request can cover up to eight parts or drum lanes. To give the agent the notes under the melody, choose **Include other playing parts as read-only context**. The agent can only propose changes to the parts you selected.

1. Install [Vapor](https://vapor.town/docs/getting-started) and configure your subscription. Start the session and confirm the provider. The app looks for the `vapor` executable on your path and in common local install directories.
2. Read replies, respond to permission prompts, and type follow-ups in the terminal beside the score. Drag its left edge to resize it. **Shift+A** outside the terminal hides or shows it. Hiding the pane leaves the session running.
3. Choose **Hear B** to listen. Orange marks changed notes and outlines show the notes they replaced. A reply waits for you to select it. Ask for another pass, then compare B1 and B2 with **2** and **3** outside the terminal. The editor retains two proposals per revision and protects the take you are hearing when another arrives. Use the two **Hear** buttons in the session to switch between them. Choose a bar number to hear the latest take from that bar.
4. Keep playing while you edit notes or change the mix. **Keep** makes the selected take your working score. The terminal stays open for another pass. **Undo** restores the previous score and its proposals. **End session** stops Vapor and closes the terminal. You can hear both proposals after disconnecting. Model names are self-reported.

The agent works from the clip you sent. **Copy current A** copies those bars from your latest score for you to paste into a follow-up. Studio combines changes to different bars and leaves your mix in place. If both of you changed the same bar, audition the proposal and choose **Review**. Pick A or B for each shared bar or linked phrase. Use **Hear** to compare A, B, and your combined selection during playback. In **Selection**, each pick updates the mix. Choose **Keep selection** to commit it, or **Cancel** to return to the proposal. A pitch frame applies to a whole clip, so choose one version when the frames differ. If both slots are busy, keep or discard a take, then choose **Try waiting take**. Choose **Skip reply** to pass on it.

Studio holds up to four waiting replies in arrival order. **Try oldest** checks the first against your current A. **Skip oldest** moves to the next one. When the queue fills, Studio rejects another reply. Ask the agent to send it again after you make room. Closing the session discards waiting replies.

If Studio cannot start B while A plays, keep listening to A. Choose B again to retry. A new reply can fill the other slot while you decide.

When a take changes several parts, choose **Review B** to compare them. Use the parts menu to show the bass alone. Pick the bass notes from B but keep A’s kick, then choose **Selection** to hear the two players together. **All A** and **All B** apply to the visible changes. **Keep selection** saves one revision. **Undo** and **Redo** move between revisions.

To work on the sound, select a scene name above the ruler. In **Review edit**, choose **Sound only**. Try “Give the bow more bite, then let the violin recede into the hall.” The agent can suggest up to eight controls for this instrument. For a drum lane, the sound applies to the whole kit. The notes and the shared mix stay fixed.

Choose **Review B** to pick a value for each control. When you and the agent changed the same control, A starts selected. Use **Selection** to hear your combination. Moving a slider in the editor applies your value to all takes. **Copy current A** includes the current settings for a sound request.

For the next phrase, select its bars and choose **New request** in the session. Review the clips from A, describe the change, and choose **Add to session**. Copy the prompt and paste it into the terminal when the agent is ready. The editor saves a separate request file and checks new replies against it. You can keep working while the agent reads it.

You can also choose **Copy request**, paste it into another session, and use **Paste a reply from another session** to try its JSON reply.

The [launcher](agent.cjs) writes the request and instructions into a temporary folder. The client can send the request to its provider and use its own tools, permissions, and network access. Vapor starts with automatic approvals and automatic follow-ups off. The [editor](../studio/project.mjs) checks each `take.json` against the request ID, the SHA-256 of the score you sent, the scene, the bars, the part, and any selected drum lane. Studio checks the changed bars against your latest score before offering a take. A failed check leaves the score untouched. You can ask the agent to correct the file in the same session. Closing the session removes the request files. A crash or additional files written by the client can leave temporary data behind.

## Shape a performance

Type a tempo from 20 to 300 over the number before **bpm**, beside the project name, and press Enter. A decimal such as 97.5 is kept to two places. The score and every take move to it, and playback picks up at the same bar. Studio refuses a tempo that makes the score longer than four minutes. When a scene has beat timing written for the current tempo, Studio names the scene and offers **Edit score**, where you can change both. In a window 880 px wide or narrower, the key, meter, and bar count leave the top bar and the tempo stays. In a scene that sets its own tempo, the line reads **bpm here**. Choose it to open the score with that tempo selected. To change an instrument, select the part and pick from the list beside its name. The list holds the instruments of the same kind that take the sound words of the part, so a piano with pedal marks offers the two pianos. Undo reverses either change in one step.

Loop the same bars while you listen to the sound and phrasing. Select a note and adjust **Velocity** or **Timing**. Try a delay of 12 ms on the upper note of a chord. A negative value anticipates the beat. On a drum kit, use the hit editor to change a single strike.

Select a piano and choose **Ped.** to set when the dampers lift. Give the first chord a long pedal and release it before the bass changes. For other instruments, try leaving the last step of the phrase empty. Compare the rest against a held note.

Choose **Sound** or press **T**. In **Scene**, pick **Room send**, choose **Sweep**, and make the end wetter than the start. The bar range shows which scene you’re editing. **Reset** restores the part setting for that scene.

For a choir part with `vowel=mo.port34`, try **Vowel on slurs** in **Scene**. The slider shows the sound where the slur begins. At 100, the singers keep the **o** on connected notes. At 0, each note starts with **m**.

In **Mix**, pick **Room decay** and listen to the space between phrases. The room, echo, grain cloud, and master settings apply to every part and take. **Reset** restores one control to its default. Choosing a **Room** preset replaces all its custom settings.

While the loop plays, hold the slider at a new position to hear it. Release to save one edit across your takes or press **Escape** before releasing to cancel. Try the **Echo send** in **Scene**, then set **Echo time** and **Echo width** in **Mix**. Listen for the [repeats in the rests](../docs/language.md#fill-a-rest-with-an-echo).

## Try a recording in the song

1. Select the destination bars and choose **Import recording** in the folder menu. Open a WAV. Drag on the waveform to select the passage or enter the times in seconds. **Fit bars** uses your selection and the recording tempo.
2. For a mixed recording, try **Split layers**. Choose the harmonic or percussive layer and press **Listen**. Use **Save WAV** to keep that layer. See [instrument separation](../docs/media.md#separate-instruments-with-demucs) for more sources.
3. Under **Listen for**, choose the part you want to hear. Use **As played** to keep small timing variations in the score or **On grid** to line up the attacks. Choose **Find notes**.
4. Choose **Save MIDI** before leaving the dialog. The file keeps the measured timing with either setting.
5. Listen to the detected phrase with the band. **Try as B** closes the dialog and puts the notes in the selected bars at the song tempo. Check repeated notes, rests, and the first attack before keeping B. The recording stays outside the project.

To edit the transcription on its own, expand **Key and chords for a new project**. **Use selected bars** copies the song’s key and changes. You can also enter `C.mix` and `I13,-,bVII13,-` to hold C13 for two bars and B♭13 for two. Choose **New project** when the score fits. A later agent request includes those changes. **Try as B** keeps the destination’s harmony. For a chordal part, try the [polyphonic transcription guide](../docs/media.md#transcribe-chords-with-basic-pitch).

For several instruments, [combine two or more transcriptions](../docs/media.md#put-the-parts-on-one-timeline). Choose **Open** in the folder menu and select `band/score.txt` to edit the parts together.

## Play a set

Open **DJ set**, choose **Pin next**, and start **Play set**. Use **More like this** or **Less like this** to mark a bar. Choose **Refill** to hear how the marks change the automatic picks. Review the direction and choose an agent to take over the unpinned queue. Read [Direct a set on desktop](../docs/dj.md#direct-a-set-on-desktop) for cue points, transitions, and a way to paste a queue without a session.

## Edit and share

- Open the folder menu to create a song, edit score A, save a `.vmusic` project, or export MIDI or WAV. **New song** offers a style, a seed, and a four-bar starter. Each song you create or open has its own undo history.
- You can keep listening while Studio opens a large project. Press **Escape** to cancel the switch. Picking another song or editing the current one also cancels it. If Studio can’t read the saved history, it leaves the song you’re editing open.
- **Save project** and **Share** name the selected take. Saving B writes its score and credits and leaves A in place. The save dialog starts at the song title and the take, such as `Blue Atlas B.vmusic`. The editor keeps up to 12 revisions, unkept alternatives, and unfinished edits locally. Clip drafts, unsent prompts, and score drafts stay out of project files and links. Open **Clip drafts** in the folder menu to copy an unfinished phrase.
- If a save fails, **Review saves** lists every unsaved project, even after you switch songs. Open the project and choose **Retry save** when available. If you cannot save locally, save each take to a file and copy your drafts before closing.
- Press **P** to play or pause while a note has keyboard focus. **Follow** or **Y** brings the playhead back into view after an edit elsewhere in the song.
- Drag in the overview to seek. With the overview focused, use the arrow keys to move one bar, Shift with an arrow to move four, and Home or End to reach the first or last bar. **Loop** returns to your selected bars. Click the elapsed time to copy the song, take, time, and bar.
- Select a note and use Up or Down to change pitch. Left and Right move a step. Shift with Left or Right changes length. Double-click an empty step to add a note. Delete removes the selected note. Moving or resizing a chord affects every note in the step. **Clip** lets you edit ties, upstrokes, and anticipated chords as text.
- For a kit, choose a bar. Click to toggle a hit, Shift-click to change its accent, or drag it to an empty step. Edits preview one occurrence, even on a repeating pattern. When a tie or glide crosses the selected bars, include the affected bar or use a different ending.
- Drag a gain or pan fader while the song plays. Each drag is one edit. Press **Escape** during a drag to cancel it. **−** and **+** change the part gain across the song by one dB per click. The faders shift the part’s automation across all scenes. **Mute** and **Solo** affect playback. Reset the monitor and let the render finish to export the full mix as WAV.
- During full-song playback, drag in a track to edit without moving the playhead. Drag over the ruler to loop your selection. Choose **Share selection** to preview an excerpt. **All parts** includes the other instruments. If a cut fails, preview a nearby range and choose **Use cut** to review its link. The original selection stays in place. **Save score** writes a `.v19` file. **Open player** sends the score in the URL to your browser. Anyone with the link can read the score.

## Build and test

Use Node.js 24 and a C compiler on macOS or Linux. Run these commands at the repository root.

```sh
npm ci --ignore-scripts
npm run studio:build
npm ci --prefix desktop --ignore-scripts
npm start --prefix desktop
```

The first launch downloads the pinned Electron runtime. Run `npm run studio:build` again after editing the studio source.

```sh
npm test --prefix desktop
npm run smoke --prefix desktop
npm run package --prefix desktop
```

The muted smoke test uses a graphical desktop, a temporary profile, simulated file dialogs, and a local Vapor fixture. Packaging writes an app for the build machine to `desktop/out/`. Local Mac builds and the [desktop workflow](../.github/workflows/desktop.yml) use an ad hoc signature. Distribution requires a separately approved Developer ID build. The [release tool](release.mjs) verifies the signature, notarization tickets, source revision, and archive contents before publishing.

The [Music icon](AppIcon.svg) arranges four curves from the [Vapor app icon](https://github.com/vaportown/vapor-mac/blob/0d3327e1c83776d4d3e4ada968763879fddec169/Sources/VaporApp/Resources/AppIcon.svg) under its [MIT license](LICENSE.icon). To rebuild the Mac icon and Linux PNG on macOS, install librsvg and run `bash desktop/generate-icon.sh`.

Studio takes its surface and text colors, and the height and window button inset of the Mac top bar, from [vapor-ui](https://github.com/vaportown/vapor-ui), the tokens Vapor and Vapor Browser draw with. [`studio/vapor-tokens.css`](../studio/vapor-tokens.css) is a copy of its MIT stylesheet at the commit in [`studio/vapor-ui.json`](../studio/vapor-ui.json). To change a shared value, change it in vapor-ui, run `node tools/vapor-ui.mjs COMMIT` with the full merged commit, and rebuild Studio. `npm test` fails when the copy differs from the pin.
