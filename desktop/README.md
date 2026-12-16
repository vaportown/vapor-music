# Vapor Music for desktop

Select a phrase and compare two alternatives over the same bars. Vapor Music plays the score locally and can run a [Vapor](https://vapor.town/docs/getting-started) session beside the timeline.

Open Blue Atlas and press **2** to hear the first change. Press **1** to hear the working score, A. Use **F** to hear the change again. **Keep B** saves the proposal as A. **Undo** brings back the previous score and its alternatives. **Home** returns to the start of the song and **H** plays the demo highlight.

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

Choose **Review**. Check the instrument, bars, and prompt. **Request data** shows the clip, timing, chords, and any mix notes. For drums, choose a lane such as Snare. If you cross a scene boundary, choose one of the displayed ranges for the edit. You can loop or share across scenes.

1. Install [Vapor](https://vapor.town/docs/getting-started) and configure your subscription. Start the session and confirm the provider. The app looks for the `vapor` executable on your path and in common local install directories.
2. Read replies, respond to permission prompts, and type follow-ups in the terminal beside the score. Drag its left edge to resize it. **Shift+A** outside the terminal hides or shows it. Hiding the pane leaves the session running.
3. Choose **Hear B** to listen. Orange marks changed notes and outlines show the notes they replaced. A reply waits for you to select it. Ask for another pass, then compare B1 and B2 with **2** and **3** outside the terminal. The editor retains two proposals per revision and protects the take you are hearing when another arrives. Use the two **Hear** buttons in the session to switch between them.
4. **Keep** makes the selected proposal your working score and ends the session. **End session** stops Vapor and closes the terminal. You can hear both proposals after disconnecting. Model names are self-reported.

You can also choose **Copy request**, paste it into another session, and use **Paste a reply from another session** to try its JSON reply.

The [launcher](agent.cjs) writes the request and instructions into a temporary folder. The client can send the request to its provider and use its own tools, permissions, and network access. Vapor starts with automatic approvals and automatic follow-ups off. The [editor](../studio/project.mjs) checks each `take.json` against the request ID, the working score's SHA-256, the scene, the bars, the part, and any selected drum lane. A failed check leaves the score untouched. You can ask the agent to correct the file in the same session. Closing the session removes the request files. A crash or additional files written by the client can leave temporary data behind.

## Edit and share

- Open the folder menu to create a song, edit score A, save a `.vmusic` project, or export MIDI or WAV. **New song** offers a style, a seed, and a four-bar starter. Each song you create or open has its own undo history.
- **Save project** and **Share** name the selected take. Saving B writes its score and credits and leaves A in place. The editor keeps up to 12 revisions, unkept alternatives, and unfinished edits locally. Clip drafts, unsent prompts, and score drafts stay out of project files and links. Open **Clip drafts** in the folder menu to copy an unfinished phrase. If a save fails, **Review saves** lists every unsaved project, even after you switch songs. Open the project and choose **Retry save** when available. If you cannot save locally, save each take to a file and copy your drafts before closing.
- Drag in the overview to seek. With the overview focused, use the arrow keys to move one bar, Shift with an arrow to move four, and Home or End to reach the first or last bar. **Loop** returns to your selected bars. Click the elapsed time to copy the song, take, time, and bar.
- Select a note and use Up or Down to change pitch. Left and Right move a step. Shift with Left or Right changes length. Double-click an empty step to add a note. Delete removes the selected note. Moving or resizing a chord affects every note in the step. **Clip** lets you edit ties, upstrokes, and anticipated chords as text.
- For a kit, choose a bar. Click to toggle a hit, Shift-click to change its accent, or drag it to an empty step. Edits preview one occurrence, even on a repeating pattern. When a tie or glide crosses the selected bars, include the affected bar or use a different ending.
- **−** and **+** change the part gain across the song by one dB per click. **Mute** and **Solo** affect playback. Reset the monitor and let the render finish to export the full mix as WAV.
- Drag in a track and choose **Share selection** to preview an excerpt. **All parts** includes the other instruments. If a cut fails, preview a nearby range and choose **Use cut** to review its link. The original selection stays in place. **Save score** writes a `.v19` file. **Open player** sends the score in the URL to your browser. Anyone with the link can read the score.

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
