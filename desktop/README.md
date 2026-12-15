# Vapor Music desktop preview

Loop a passage, change a note, and compare it with the original on macOS or Linux. The app runs the bundled score editor and synthesizer locally. To build from source, use Node.js 24 and run these commands at the repository root.

```sh
npm ci --ignore-scripts
npm run studio:build
npm ci --prefix desktop --ignore-scripts
npm start --prefix desktop
```

The first launch downloads the pinned Electron runtime. Run `npm run studio:build` again after editing the studio source.

Press **Play** on a demo. A loops a passage from the published arrangement. Switch to B to hear a Codex edit in one part. **Keep B** commits the proposal to A. **Undo** restores the previous take. **Save project** writes A and its clip credits to a `.vmusic` file.

Click or drag in the overview above the tracks to seek. Use the arrow keys to move one bar, Shift with an arrow to move four, and Home or End to reach the first or last bar. Press **Loop** to return to your selected bars. Click the elapsed time to copy the song, take, time, and bar for feedback.

Choose **New** to compose a song. Try **Surprise**, choose a style with an optional seed, or use the four-bar starter. The published demos include arrangement and mix edits after composition. Edits to demos from the previous preview appear as saved projects in the song menu.

Drag across the bar numbers, choose a part, and use **Share selection** to preview a standalone excerpt. **Save score** writes a `.v19` file. **Open player** sends the score in the URL to the web player through your browser. Anyone with the link can read the score.

## Ask for a take

Choose a pitched part, describe a change, and select **Review request**. Inspect the clip, chords, and instructions before sharing them. A take covers one scene of that part.

- **Copy request** lets you paste the request into a session you choose. Paste its JSON reply back into the editor and choose **Try reply**.
- **Launch** opens a terminal after confirmation. Install [Vapor](https://vapor.town/docs/getting-started) and configure the subscription you want to use with Codex, Claude Code, or Antigravity first. The app looks for `vapor` on its search path and in common local install directories. On Linux, install a terminal such as GNOME Terminal, Konsole, or xterm.

The [launcher](agent.cjs) gives the session a temporary folder with `request.json` and `AGENTS.md`. The folder separates the request from your project. The client retains its own tools, permissions, and network access and may send the request to its provider. Vapor starts with folder auto-approval and permission review off. Check the prompts in the terminal.

The editor validates the returned `take.json` against the requested score, scene, and part. Listen to B before keeping it. Model labels come from the agent. **Cancel request** stops the editor waiting and retires access to the reply. Close the terminal session separately to stop the agent. A crash or files created by the agent can leave temporary data behind.

## Test and package

Run these from the repository root after building the editor. The unit tests use a fake Vapor executable. The muted smoke test opens a window with a temporary profile and simulates the file dialogs. It needs a graphical desktop.

```sh
npm test --prefix desktop
npm run smoke --prefix desktop
npm run package --prefix desktop
```

The package command writes an app for the build machine to `desktop/out/`. The [desktop workflow](../.github/workflows/desktop.yml) builds preview archives for Apple silicon and Linux x64. The macOS preview uses an ad hoc signature and lacks notarization. macOS may block downloaded builds. Use the source instructions above to run locally.

The [Vapor app icon](https://github.com/vaportown/vapor-mac/blob/0d3327e1c83776d4d3e4ada968763879fddec169/Sources/VaporApp/Resources/AppIcon.icns) and its embedded PNG use the [MIT license](LICENSE.icon) from that revision.
