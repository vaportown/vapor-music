# Dual-deck transition model

Check dual-deck transition scheduling, runout protection, and worker fencing in `audio/play.mjs` and `audio/dj-play.mjs` with [Everystate v0.4.6](https://github.com/mattzcarey/everystate/releases/tag/v0.4.6).

```sh
python3 specs/dj-deck/check.py
```

`DualDeckTransition.tla` models two synthesis workers feeding one `AudioContext` across ahead-of-time outro cues, immediate listener rerolls, natural outgoing tail endings, slow incoming preparation, and OS audio interruptions. Each regression configuration disables one guard and verifies that Everystate produces the expected counterexample.

| Disabled guard | Violated invariant | Counterexample |
| --- | --- | --- |
| `WithoutOverlapBuffer.cfg` | `NoAudibleGap` | Outgoing audio fades down before incoming PCM covers the overlap window. |
| `WithoutPrematureLoopGuard.cfg` | `NoPrematureGuardLoop` | Queuing a track ahead of time arms the emergency loop before outgoing audio approaches runout. |
| `WithoutNaturalEndSchedule.cfg` | `NaturalEndDoesNotDeadlockCue` | A cue near the outgoing score's natural end waits for nonexistent outgoing PCM instead of scheduling. |
| `WithoutTailPlayingHold.cfg` | `PlayingReflectsAudibleOutput` | Outgoing reaches `endAt` during an active crossfade and drops `playing` to `false` while incoming sounds. |
| `WithoutGuardTransfer.cfg` | `GuardCarriesReplacement` | A new track takes the incoming slot after the outgoing deck ends. Retiring the first worker stops the loop that carries the music. |
| `WithoutStaleWorkerFence.cfg` | `SingleActiveIncoming` | Replacing a pre-queued auto-DJ track leaves the retired incoming worker able to mutate transport state. |

## Implementation trace conformance

Record execution traces from `test/dj-play.test.mjs` and check every trace against the model and its regression configurations:

```sh
trace_dir=$(mktemp -d)
VAPOR_MUSIC_TRACE_DIR="$trace_dir" node --test test/dj-play.test.mjs
python3 specs/dj-deck/check.py --traces "$trace_dir"
```

Pass `--checker /path/to/everystate` to replay offline with a verified local copy of Everystate `0.4.6`.
