# Vapor Music for desktop

Open a song, edit a part, and compare two takes over the same bars. Vapor Music plays the score locally and can run a [Vapor](https://vapor.town/docs/getting-started) session beside the timeline.

Press **Play** for the whole song or **H** for the highlight. Drag across the ruler and press **1** for the working score, A, or **2** for the proposal, B. Each demo includes an example edit. **Keep B** saves it as A. **Undo** restores the previous score.

## Install

Choose your platform on [the Music page](https://vapor.town/music). You can compose, edit, and export without installing an agent.

- **Mac with Apple silicon**. Open the disk image and drag Vapor Music into Applications.
- **Linux x64**. Extract the archive and run `./install.sh` in the folder. Start Vapor Music from your applications menu. You can also open the executable named `Vapor Music` for a portable session. The desktop must allow Chromium to create its user namespace sandbox. On [Ubuntu 24.04](https://documentation.ubuntu.com/release-notes/24.04/), ask your administrator about an AppArmor profile for Vapor Music if the sandbox cannot start.

## Updates

On Mac, open **Vapor Music → Check for updates**. On Linux, open **Help → Check for updates**. The app checks on its own while open. Restart when the update is ready.

On Mac, the updater checks Apple's code signature before installation. On Linux, the installer creates a launcher in your applications menu. Updates verify the downloaded archive against the published SHA-256, stage a version in your user data directory, and switch the launcher for your next launch. Portable Linux copies can check for a newer version and open its download page.

If you installed 0.1.0, download a newer installer once to enable update checks.

## Ask for a take

Choose a pitched instrument and a scene. Open **Agent**, choose Codex, Claude Code, or Antigravity, and describe the change. Try this on the lead in the verse of Blue Atlas.

> Keep the first four bars. Give the second phrase a lower answer and leave the last beat open.

Choose **Review**. Check the instrument, bars, and prompt. **Request data** shows the exact clip, timing, chords, and any mix notes. The agent edits the whole scene containing the first selected bar. A shorter selection changes what you loop and share.

1. Install [Vapor](https://vapor.town/docs/getting-started) and configure your subscription. Start the session and confirm the provider. The app looks for the `vapor` executable on your path and in common local install directories.
2. Read replies, respond to permission prompts, and type follow-ups in the terminal beside the score. Drag its left edge to resize it. **Shift+A** outside the terminal hides or shows it. Hiding the pane leaves the session running.
3. Choose **Hear B** to listen. Orange marks changed notes and outlines show the notes they replaced. A reply that arrives during playback waits for **Hear B** or **2**. Ask for another pass on the same part or choose **Keep B**. Keeping it ends the session.
4. **End session** stops Vapor and closes the terminal. You can keep listening to a valid proposal. Only A and its clip credits are saved in your working project. Model names are self-reported.

You can also choose **Copy request**, paste it into another session, and use **Paste a reply from another session** to try its JSON reply.

The [launcher](agent.cjs) writes the request and instructions into a temporary folder. The client can send the request to its provider and use its own tools, permissions, and network access. Vapor starts with automatic approvals and automatic follow-ups off. The [editor](../studio/project.mjs) checks each `take.json` against the request ID, the working score's SHA-256, the scene, and the part. A failed check leaves the score untouched. You can ask the agent to correct the file in the same session. Closing the session removes the request files. A crash or additional files written by the client can leave temporary data behind.

## Edit and share

- Open the folder menu to create a song, edit the score, save a `.vmusic` project, or export MIDI or WAV. **New song** offers a style, a seed, and a four-bar starter. WAV export becomes available when the full render finishes.
- Drag in the overview to seek. With the overview focused, use the arrow keys to move one bar, Shift with an arrow to move four, and Home or End to reach the first or last bar. **Loop** returns to your selected bars. Click the elapsed time to copy the song, take, time, and bar.
- Click a note in the lower editor to raise it one semitone. Shift-click lowers it. **Clip** opens the text for a pitched part. Edit drum lanes in **Edit score**.
- Drag in a track and choose **Share selection** to preview an excerpt. **All parts** includes the other instruments. **Save score** writes a `.v19` file. **Open player** sends the score in the URL to your browser. Anyone with the link can read the score.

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
