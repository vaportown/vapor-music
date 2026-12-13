# DJ handoffs

An incoming track is an ordinary, self-contained Vapor Music score. A listener can keep its URL, reopen it later, or share it independently of the mix.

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

`submissionURL(score, {sessionId, requestId?, mix?})` accepts compact text, an editor buffer, or a listening URL. Version 1 URLs use `/music/v19.…?submit=1&session=…&id=…` and optionally the style `mix` parameter. The function generates a request ID if you omit it. Both IDs take 1–128 ASCII letters, digits, dots, underscores, or dashes.

Keep the compact score within 16,384 UTF-16 code units. The input to `submissionURL` and the full link passed to `readSubmission` each have a separate limit of 65,536 UTF-16 code units. `readSubmission(url)` returns `{version:1,sessionId,requestId,score,mix?}`, or `null` for ordinary links and malformed requests.

The receiving player verifies the addressed session, deduplicates the request ID, and validates that the score plays before scheduling it.

## Planning and playback

`planTransition(outgoing, incoming, {at, leadSeconds, mode})` uses the performances returned by `check`. The plan includes `version:1`, `strategy`, the outgoing cue (`at`), the overlap (`duration`), and the incoming cue (`incomingAt`). It also gives the outgoing bar length (`barSeconds`), both cue tempos (`outgoingBpm` and `incomingBpm`), and the `reason` for the choice.

Timing uses seconds on each score's natural clock. The default mode, `'soon'`, looks for a cue from `at + leadSeconds` onward. Use `mode: 'outro'` to target the final bars or the closing `into:fade` section. The transport accepts overlaps of up to 30 seconds. Near the end of the outgoing score, only its remaining audio is available.

- **Blend** layers one or two bars by default. In outro mode, a blend can also span four bars, with a 12-second limit on the overlap. The planner compares downbeats, phrase position, key, chord changes, and note density. It allows at most an eighth of a beat of drift while both scores keep their written pitch and tempo.
- **Echo** hands the outgoing pulse to the incoming downbeat with a short, tempo-synced decaying tail. The planner uses it when different tempos, meters, or harmonies would compete in a long blend.
- **Cut** uses a short fade for a deliberate drop or for a track with little audio left. An ended or silent score cannot be the source of a planned handoff.

Supply `createWorker` alongside `worker` to `createPlayback` to prepare a second deck on the same audio context. `playback.transition(nextScore, plan, {origin, replace})` returns a promise with `status` equal to `complete`, `cancelled`, or `failed`. Pass `{origin: 'auto'}` for ahead-of-time transitions and `{origin: 'explicit', replace: true}` so deliberate listener or agent cues supersede a pre-queued auto-DJ track before audible mixing starts. `onTransition`, `playback.transitionState`, and `playback.transitionProgress` report preparation, countdown, and overlap progress. Use the scheduled plan reported by the transport when preparation finishes late. The main playback clock and score switch to the incoming deck at handoff. `playback.cancelTransition()` abandons a pending handoff.
