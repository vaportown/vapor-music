# DJ handoffs

An incoming track is an ordinary, self-contained Vapor Music score. A listener can keep its URL, reopen it later, or share it independently of the mix.

## Direct a set on desktop

Play a few tracks, pick the entry point for the next one, and steer an agent by ear. Open **DJ set** in the [desktop app](https://vapor.town/music). Choose **Play set** and pin a track with **Pin next**. To plan four more, run the CLI and paste its JSON into **Paste a set**. Choose **Use queue**.

```sh
vapor-music set --from club --arc lift --count 4
```

**Auto fill** starts on. It chooses more music when the queue has fewer than three tracks. For a planned ending, turn it off. You can change direction for the next agent reply while keeping it off. Use `keep` for a similar energy, `lift` for a rise, `ease` to slow the set down, or `roam` to travel further. The planner tries several runs at once. It compares the closing pulse of each arrangement with the next opening, including half and double time. Tracks with shared scale tones, matching meters, or room for a blend or drum pickup get a higher score. Studio checks the transition again at the chosen cue.

With `lift`, the planner can skip a sparse intro to keep the beat going. In the example above, `garage` starts at bar 9 after `techno`. To keep an intro, mark a bar in it with **More like this**. The planner keeps that intro while the mark is active. List style IDs yourself or use `--fresh` to keep the usual entrances.

In **Start**, pick the first bar you want to hear. Try **Drums first** for a rhythmic pickup. Read the transition description to see which parts can enter together. During playback, **Mix next** asks the mixer to make the change. When paused, **Cue next** loads the bar shown under **Start**. With **Auto** selected, the cue can skip several opening bars of rest. A track already entering the mix stays in place. **Edit a copy** stops the set and opens a separate project.

### Give the agent feedback

1. Under **Direct the set**, describe a transition in up to 1,000 characters. Try “Give me two more tracks with the same kick, then let the bass disappear for eight bars.”
2. Choose **Review request** and check the queue. Start a session or copy the request for your own agent. Starting a session uses your configured subscription. End any open editing session first.
3. At a passage you like, choose **More like this**. Mark a crowded passage with **Less like this**. Ask the agent for another pass in the terminal. A mark identifies the track and bar where you press the button or Space. In a blend, echo, or cut, marks follow the higher fader. A drum pickup counts toward the outgoing track. A mark does not send a message by itself. You can mark up to eight different locations at a time. Marking the same bar again replaces its feedback. A ninth location pushes the oldest one out. **Undo mark** restores the previous list.
4. Check **Up next** after the reply. The player keeps pins in order ahead of agent choices. The player excludes the last eight skips from new suggestions. Pin a skipped track to bring it back. **End session** leaves the accepted queue in place.

You can try this without an agent. Leave **Auto fill** on and mark a sparse bar with **More like this**. Choose **Refill** to reconsider automatic picks. Pins and agent choices stay in place. Mark a busy bar with **Less like this**, review the marks together, and refill again. The same tracks may fit both requests.

Studio measures each marked bar. It counts drum hits, bass attacks, chords, and melody notes per four quarter notes. It also measures how often attacks fall between beats and how much time a sustained note occupies. Recent marks count more. The planner compares those bars with whole tracks, so a sparse passage can lead to another style with similar space.

### Send a set from a script

For a copied request, save its JSON to `request.json`. Use the requested `setId` and increase `revision` on every reply. Without a request, the command begins at revision 1 of the manual set. With no explicit choices, it suggests four tracks by default. The first queue uses published arrangements. The second generates fresh scores.

```sh
vapor-music set --request request.json --revision 1 garage funk disco
vapor-music set --request request.json --revision 2 --fresh --seed 37 gospel blues jazz
```

To choose an entrance, give a track a one-based `bar` or use `"highlight"` on a library track. Set `mix` to `"auto"`, `"drums"`, `"echo"`, or `"cut"`. This example starts a separate manual queue.

```json
{
  "setId": "manual",
  "revision": 1,
  "tracks": [
    {"style": "garage", "bar": "highlight", "mix": "drums"},
    {"style": "funk", "seed": 7, "bar": 5},
    {"style": "dub", "mix": "echo"}
  ]
}
```

Send at most 32 KiB of UTF-8 JSON with one to eight different tracks. To supply an original composition, give a track a `score` containing compact v19 text in place of `style` and `seed`. A stale revision or a reply for another set leaves the queue as it was.

In a desktop session the agent reads `request.json` once and checks `deck.json` on each pass. The latter carries the clock, queue, direction, feedback, and revision. When the music changes, `recent` lists up to eight public style IDs that have appeared on this deck since the session started. A private composition can appear with a null style. The editor keeps its score out of the brief. The agent writes the complete JSON to `take.tmp` and renames it to `take.json`.

In the session folder, use the live snapshot to plan the next revision. Read the fresh file before each handoff. This command prints a proposal for inspection.

```sh
vapor-music set --deck deck.json --count 3
```

The CLI reads the on-air clock when available and follows the last pinned style. It uses the direction, skips, and marks to suggest a run. The live planner leaves out `recent` and varies its choices with the track number. For a repeatable search from a given style, use `--from` and `--seed`. Specify style IDs yourself to choose the music. To send the result, write the JSON to `take.tmp` and rename that file to `take.json`. If a newer reply arrived first, read `deck.json` again before revising. If Studio reports a missed deck update, wait for the warning to clear before planning another change.

For a custom plan, use `request.json` to look up each style’s `groove`, `blend`, and `pickup` entries. Read `grooveGuide` for the units. The transition lists refer to the published arrangements at their usual entrances. A generated score or a cue in a different scene can change the mix.

## From the player to a coding agent

Copy the current DJ context from the listening tab and save its JSON to `brief.json`. The score, instruments, and current scene give an agent material to write against. The measured tempo, key, meter, chord, and energy identify where to join. For a continuous groove, start the next piece with a compatible chord and a distinct downbeat. A new tempo or distant key invites an echo-out.

```sh
vapor-music new --context brief.json --style lofi --with jazz --seed 29 > next.url
vapor-music inspect - < next.url
vapor-music submit - --context brief.json --mix lofi.jazz --id take-29 < next.url
```

The last command **prints** a session-targeted link. Open it in a tab in the listener's browser profile. The player coordinates with the tab that owns the session and reports its result. A new HTTP request, another device, or another browser profile cannot on its own command that tab. There is no server to register with. Reuse the printed link or explicit request ID for retries. Use a distinct ID for each new submission.

To work on a score without a browser, `vapor-music dj-context "<score>" --at 24.5` prints a snapshot at that score time. The browser supplies its own opaque session ID when it copies a live brief. If you already have it, `vapor-music submit "<score>" --session SESSION` also prints the handoff URL.

## JavaScript

```js
import {check} from 'vapor-music';
import {djContext, generateForContext, submissionURL, readSubmission, planTransition} from 'vapor-music/dj';

const outgoing = check(currentScore).performance;
const context = djContext(currentScore, outgoing, playback.time);
const next = generateForContext(context, {style: 'lofi', with: 'jazz', seed: 29});
const submitted = submissionURL(next, {sessionId, requestId: 'take-29', mix: 'lofi.jazz'});

const incoming = check(next).performance;
const plan = planTransition(outgoing, incoming, {at: playback.time, leadSeconds: 1.25});
const result = await playback.transition(next, plan);
```

`djContext(score, performance, at)` returns a version 1 JSON object. Times are seconds. `bar` counts from one across the performed form. `energy` ranges from 0 to 100 and measures note attacks and their velocities in the current bar. `key` uses score syntax, `chord` is a display name, `meter` is the time signature, and `parts` lists the names of parts with clips in the scene. The snapshot includes the entire compact `score`, `title`, `at`, `seconds` (piece duration), `scene`, and `tempo`. A player can attach `sessionId` for submissions. The TypeScript interfaces are exported from the same module. The packaged JSON Schema at `vapor-music/dj/schema` describes version 1 context, submission, and transition objects.

By default, `generateForContext(context, options)` keeps the active scene's key and tempo and the score's meter. Pass `follow: 'camelot'` to let the composer choose the same key or a related one. If the current tempo falls more than 16 bpm outside the selected style's range, Camelot mode also lets the composer choose the tempo and meter.

`submissionURL(score, {sessionId, requestId?, mix?})` accepts compact text, an editor buffer, or a listening URL. Short submission links use `/music/v19.…?submit=1&session=…&id=…` and optionally the style `mix` parameter. The function generates a request ID if you omit it. Both IDs take 1–128 ASCII letters, digits, dots, underscores, or dashes.

Keep the compact score within 32,768 UTF-16 code units. The input to `submissionURL` and the full link passed to `readSubmission` each have a separate limit of 65,536 UTF-16 code units. `readSubmission(url)` returns `{version:1,sessionId,requestId,score,mix?}`, or `null` for ordinary links and malformed requests.

For a path longer than 6,144 characters after URL encoding, the score moves after `#/`. The browser requests the player page and reads the notes from the fragment. A submission keeps its session and request IDs before the fragment. Copy the whole link, including the fragment, or the player will have no score to queue.

The receiving player verifies the addressed session, deduplicates the request ID, and validates that the score plays before scheduling it.

## Planning and playback

`planTransition(outgoing, incoming, {at, leadSeconds, mode})` uses the performances returned by `check`. The plan includes `version:1`, `strategy`, the outgoing cue (`at`), the overlap (`duration`), and the incoming cue (`incomingAt`). It also gives the outgoing bar length (`barSeconds`), both cue tempos (`outgoingBpm` and `incomingBpm`), and the `reason` for the choice.

Timing uses seconds on each score's natural clock. The default mode, `'soon'`, looks for a cue from `at + leadSeconds` onward. Use `mode: 'outro'` to target the final bars or the closing `into:fade` section. The transport accepts overlaps of up to 30 seconds. Near the end of the outgoing score, only its remaining audio is available.

- **Blend** layers one or two bars by default. In outro mode, a blend can also span four bars, with a 12-second limit on the overlap. The planner compares downbeats, phrase position, key, chord changes, and note density. It checks for sustained bass notes a semitone apart in the middle of the overlap. It allows at most an eighth of a beat of drift while both scores keep their written pitch and tempo.
- **Pickup** brings in a phrase of the next kit over the outgoing track in 4/4. Listen for the snare or hats before the incoming bass and kick arrive. Pass `mix: 'drums'` to prefer a pickup, or `drums: true` to try one when the full arrangements cannot blend.
- **Echo** hands the outgoing pulse to the incoming downbeat with a short, tempo-synced decaying tail. The planner uses it when different tempos, meters, or harmonies would compete in a long blend. If a drumless pattern thins out over a single chord, an automatic outro can start the echo two bars earlier to carry the pulse into a busy opening.
- **Cut** uses a short fade for a deliberate drop or for a track with little audio left. An ended or silent score cannot be the source of a planned handoff.

Supply `createWorker` alongside `worker` to `createPlayback` to prepare a second deck on the same audio context. `playback.transition(nextScore, plan, {origin, replace})` returns a promise with `status` equal to `complete`, `cancelled`, or `failed`. Pass `{origin: 'auto'}` for ahead-of-time transitions and `{origin: 'explicit', replace: true}` so deliberate listener or agent cues supersede a pre-queued auto-DJ track before audible mixing starts. `onTransition`, `playback.transitionState`, and `playback.transitionProgress` report preparation, countdown, and overlap progress. Use the scheduled plan reported by the transport when preparation finishes late. The main playback clock and score switch to the incoming deck at handoff. `playback.cancelTransition()` abandons a pending handoff.

Read `playback.levels` with `playback.time` to draw meters for the part of the song you hear. A two-bar pickup at 75 BPM lasts 6.4 seconds. The worker normally renders six seconds ahead in quarter-second slices. While a mix loads, the outgoing deck requests enough audio for the full overlap and a late entrance. The worker caps that request at 34 seconds and finishes the slice it starts. Scheduling or canceling the mix returns the next clock update to the usual window.
