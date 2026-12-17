------------------------ MODULE DualDeckTransition ------------------------
EXTENDS Naturals
(*
Bounded model of Vapor Music's dual-deck Web Audio transition transport
(audio/play.mjs and audio/dj-play.mjs).

Two synthesis workers feed one AudioContext:
- `outgoing` plays the active score (`outBuffered`: "ahead", "nearEnd", or "endedAtTail").
- `incoming` renders the queued next score (`inBuffered`: "empty", "partial", "overlap", or "failed").
- `deckOrigin` tracks whether an ahead-of-time auto-DJ cue ("auto") or an explicit
  listener/agent request ("explicit") owns the transition slot, and `incomingGen`
  fences retired workers when a pre-queued auto track is replaced before audible mixing.
*)

CONSTANTS
    RequireIncomingOverlapBuffer,
    GuardPrematureLoop,
    ScheduleAtNaturalEnd,
    HoldPlayingAcrossTailEnd,
    RetireStaleIncomingOnReplace,
    KeepGuardOnReplace

VARIABLES
    ctxState,
    outState,
    outBuffered,
    phase,
    deckOrigin,
    inBuffered,
    guardActive,
    activeGen,
    retiredGenAlive,
    reportedPlaying,
    cueKind

vars == <<ctxState, outState, outBuffered, phase, deckOrigin, inBuffered,
          guardActive, activeGen, retiredGenAlive, reportedPlaying, cueKind>>

ComputePlaying(cState, oState, ph, guard) ==
    /\ cState = "running"
    /\ \/ oState = "playing"
       \/ guard
       \/ (HoldPlayingAcrossTailEnd /\ ph \in {"scheduled", "mixing"})

Init ==
    /\ ctxState = "running"
    /\ outState = "playing"
    /\ outBuffered = "ahead"
    /\ phase = "idle"
    /\ deckOrigin = "none"
    /\ inBuffered = "empty"
    /\ guardActive = FALSE
    /\ activeGen = 0
    /\ retiredGenAlive = FALSE
    /\ reportedPlaying = TRUE
    /\ cueKind = "none"

\* Queue a track ahead of time ("auto" outro cue) or immediately ("explicit" soon cue).
QueueAutoOutro ==
    /\ ctxState = "running"
    /\ outState = "playing"
    /\ phase = "idle"
    /\ activeGen < 2
    /\ phase' = "preparing"
    /\ deckOrigin' = "auto"
    /\ cueKind' = "outro"
    /\ inBuffered' = "empty"
    /\ activeGen' = activeGen + 1
    /\ guardActive' = IF GuardPrematureLoop THEN FALSE ELSE TRUE
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "preparing",
                            IF GuardPrematureLoop THEN FALSE ELSE TRUE)
    /\ UNCHANGED <<ctxState, outState, outBuffered, retiredGenAlive>>

QueueExplicitSoon ==
    /\ ctxState = "running"
    /\ outState = "playing"
    /\ phase = "idle"
    /\ activeGen < 2
    /\ phase' = "preparing"
    /\ deckOrigin' = "explicit"
    /\ cueKind' = "soon"
    /\ inBuffered' = "empty"
    /\ activeGen' = activeGen + 1
    /\ guardActive' = IF GuardPrematureLoop THEN FALSE ELSE TRUE
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "preparing",
                            IF GuardPrematureLoop THEN FALSE ELSE TRUE)
    /\ UNCHANGED <<ctxState, outState, outBuffered, retiredGenAlive>>

QueueNearNaturalEnd ==
    /\ ctxState = "running"
    /\ outState = "playing"
    /\ outBuffered = "nearEnd"
    /\ phase = "idle"
    /\ activeGen < 2
    /\ phase' = "preparing"
    /\ deckOrigin' = "auto"
    /\ cueKind' = "tail"
    /\ inBuffered' = "empty"
    /\ activeGen' = activeGen + 1
    /\ guardActive' = IF GuardPrematureLoop THEN FALSE ELSE TRUE
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "preparing",
                            IF GuardPrematureLoop THEN FALSE ELSE TRUE)
    /\ UNCHANGED <<ctxState, outState, outBuffered, retiredGenAlive>>

\* Replace a not-yet-mixing transition (e.g. listener clicks Reroll & fade or Fade now
\* while an ahead-of-time auto track is sitting in preparing or scheduled).
ReplaceBeforeMix ==
    /\ ctxState = "running"
    /\ phase \in {"preparing", "scheduled"}
    /\ activeGen < 2
    /\ phase' = "preparing"
    /\ deckOrigin' = "explicit"
    /\ cueKind' = "soon"
    /\ inBuffered' = "empty"
    /\ outState = "playing" \/ guardActive
    \* A pending guard can be retired only if the outgoing deck can
    \* carry the replacement. An audible guard keeps its beat origin.
    /\ guardActive' \in IF outState = "ended" THEN {KeepGuardOnReplace}
                           ELSE {FALSE, guardActive}
    /\ activeGen' = activeGen + 1
    /\ retiredGenAlive' = IF RetireStaleIncomingOnReplace THEN FALSE ELSE TRUE
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "preparing", guardActive')
    /\ UNCHANGED <<ctxState, outState, outBuffered>>

\* A leaked retired worker attempts to complete after replacement if not fenced.
StaleIncomingCompletes ==
    /\ retiredGenAlive
    /\ phase # "idle"
    /\ phase' = "corrupted"
    /\ UNCHANGED <<ctxState, outState, outBuffered, deckOrigin, inBuffered,
                   guardActive, activeGen, retiredGenAlive, reportedPlaying, cueKind>>

\* Incoming worker delivers partial PCM, then full overlap PCM, or faults.
IncomingBuffersPartial ==
    /\ phase = "preparing"
    /\ inBuffered = "empty"
    /\ inBuffered' = "partial"
    /\ UNCHANGED <<ctxState, outState, outBuffered, phase, deckOrigin,
                   guardActive, activeGen, retiredGenAlive, reportedPlaying, cueKind>>

IncomingBuffersOverlap ==
    /\ phase = "preparing"
    /\ inBuffered \in {"empty", "partial"}
    /\ inBuffered' = "overlap"
    /\ UNCHANGED <<ctxState, outState, outBuffered, phase, deckOrigin,
                   guardActive, activeGen, retiredGenAlive, reportedPlaying, cueKind>>

IncomingWorkerFaults ==
    /\ phase \in {"preparing", "scheduled"}
    /\ phase' = "idle"
    /\ deckOrigin' = "none"
    /\ cueKind' = "none"
    /\ inBuffered' = "empty"
    /\ guardActive' = FALSE
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "idle", FALSE)
    /\ UNCHANGED <<ctxState, outState, outBuffered, activeGen, retiredGenAlive>>

\* Outgoing stream approaches its natural score + reverb tail end, or reaches runout.
OutgoingApproachesEnd ==
    /\ outState = "playing"
    /\ outBuffered = "ahead"
    /\ outBuffered' = "nearEnd"
    /\ UNCHANGED <<ctxState, outState, phase, deckOrigin, inBuffered,
                   guardActive, activeGen, retiredGenAlive, reportedPlaying, cueKind>>

\* Emergency runout protection arms ONLY when outgoing approaches its cue/buffer edge
\* while incoming is still preparing (never while outgoing is comfortably ahead).
ArmRunoutGuardAtEdge ==
    /\ ctxState = "running"
    /\ phase = "preparing"
    /\ outBuffered = "nearEnd"
    /\ ~guardActive
    /\ guardActive' = TRUE
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, phase, TRUE)
    /\ UNCHANGED <<ctxState, outState, outBuffered, phase, deckOrigin, inBuffered,
                   activeGen, retiredGenAlive, cueKind>>

\* Outgoing stream reaches endAt while the runout guard loop keeps the phrase audible.
OutgoingEndsUnderGuard ==
    /\ ctxState = "running"
    /\ phase = "preparing"
    /\ guardActive
    /\ outState = "playing"
    /\ outState' = "ended"
    /\ outBuffered' = "endedAtTail"
    /\ reportedPlaying' = ComputePlaying(ctxState, "ended", phase, TRUE)
    /\ UNCHANGED <<ctxState, phase, deckOrigin, inBuffered, guardActive,
                   activeGen, retiredGenAlive, cueKind>>

\* Schedule the crossfade on the shared AudioContext clock.
ScheduleHandoff(keepLoop) ==
    /\ phase = "preparing"
    /\ IF RequireIncomingOverlapBuffer
       THEN inBuffered = "overlap"
       ELSE inBuffered \in {"partial", "overlap"}
    /\ \/ outBuffered = "ahead"
       \/ guardActive
       \/ (ScheduleAtNaturalEnd /\ outBuffered = "nearEnd")
    /\ phase' = "scheduled"
    /\ guardActive' = (keepLoop /\ guardActive)
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "scheduled", guardActive')
    /\ UNCHANGED <<ctxState, outState, outBuffered, deckOrigin, inBuffered,
                   activeGen, retiredGenAlive, cueKind>>

\* Audio clock crosses the scheduled cue downbeat and begins fader + bass-swap envelopes.
ScheduleCrossfade ==
    /\ ctxState = "running"
    /\ ScheduleHandoff(outBuffered = "endedAtTail")

\* A delayed downbeat can fall in the outgoing room decay. Carry the
\* last bar until the incoming deck has taken over the mix.
ScheduleUnderGuard ==
    /\ ctxState = "running"
    /\ outBuffered = "nearEnd"
    /\ guardActive
    /\ ScheduleHandoff(TRUE)

BeginMixing ==
    /\ ctxState = "running"
    /\ phase = "scheduled"
    /\ phase' = "mixing"
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "mixing", guardActive)
    /\ UNCHANGED <<ctxState, outState, outBuffered, deckOrigin, inBuffered,
                   guardActive, activeGen, retiredGenAlive, cueKind>>

\* Outgoing deck reaches its natural endAt during a scheduled or active crossfade
\* while incoming continues carrying the audible mix to completion.
OutgoingEndsDuringHandoff ==
    /\ ctxState = "running"
    /\ phase \in {"scheduled", "mixing"}
    /\ outState = "playing"
    /\ outState' = "ended"
    /\ outBuffered' = "endedAtTail"
    /\ reportedPlaying' = ComputePlaying(ctxState, "ended", phase, guardActive)
    /\ UNCHANGED <<ctxState, phase, deckOrigin, inBuffered,
                   guardActive, activeGen, retiredGenAlive, cueKind>>

\* Audio clock reaches j.end: incoming becomes current cleanly.
CompleteMix ==
    /\ ctxState = "running"
    /\ phase = "mixing"
    /\ phase' = "idle"
    /\ deckOrigin' = "none"
    /\ cueKind' = "none"
    /\ outState' = "playing"
    /\ outBuffered' \in {"ahead", "nearEnd"}
    /\ inBuffered' = "empty"
    /\ guardActive' = FALSE
    /\ reportedPlaying' = ComputePlaying(ctxState, "playing", "idle", FALSE)
    /\ UNCHANGED <<ctxState, activeGen, retiredGenAlive>>

\* Listener cancels queued mix, pauses, or OS interrupts AudioContext (e.g. iOS call/lock).
CancelQueuedOrMixing ==
    /\ phase \in {"preparing", "scheduled", "mixing"}
    /\ outState = "playing"
    /\ phase' = "idle"
    /\ deckOrigin' = "none"
    /\ cueKind' = "none"
    /\ inBuffered' = "empty"
    /\ guardActive' = FALSE
    /\ reportedPlaying' = ComputePlaying(ctxState, outState, "idle", FALSE)
    /\ UNCHANGED <<ctxState, outState, outBuffered, activeGen, retiredGenAlive>>

PauseTransport ==
    /\ reportedPlaying
    /\ outState' = "paused"
    /\ phase' = "idle"
    /\ deckOrigin' = "none"
    /\ cueKind' = "none"
    /\ inBuffered' = "empty"
    /\ guardActive' = FALSE
    /\ retiredGenAlive' = FALSE
    /\ reportedPlaying' = FALSE
    /\ outBuffered' = IF guardActive /\ outState = "ended" THEN "nearEnd" ELSE outBuffered
    /\ UNCHANGED <<ctxState, activeGen>>

\* State change delivered before either clock marker. The final frame
\* belongs to the incoming deck, even if the outgoing player has ended.
InterruptAfterHandoff ==
    /\ ctxState = "running"
    /\ phase \in {"scheduled", "mixing"}
    /\ inBuffered = "overlap"
    /\ ctxState' = "interrupted"
    /\ outState' = "paused"
    /\ outBuffered' = "ahead"
    /\ phase' = "idle"
    /\ deckOrigin' = "none"
    /\ cueKind' = "none"
    /\ inBuffered' = "empty"
    /\ guardActive' = FALSE
    /\ retiredGenAlive' = FALSE
    /\ reportedPlaying' = FALSE
    /\ UNCHANGED activeGen

InterruptContext ==
    /\ ctxState = "running"
    /\ ctxState' = "interrupted"
    /\ outState' = IF outState = "playing" \/ guardActive THEN "paused" ELSE outState
    /\ outBuffered' = IF guardActive /\ outState = "ended" THEN "nearEnd" ELSE outBuffered
    /\ phase' = "idle"
    /\ deckOrigin' = "none"
    /\ cueKind' = "none"
    /\ inBuffered' = "empty"
    /\ guardActive' = FALSE
    /\ retiredGenAlive' = FALSE
    /\ reportedPlaying' = FALSE
    /\ UNCHANGED activeGen

ResumeAfterInterrupt ==
    /\ ctxState = "interrupted"
    /\ ctxState' = "running"
    /\ outState' = "playing"
    /\ outBuffered' = "ahead"
    /\ reportedPlaying' = TRUE
    /\ UNCHANGED <<phase, deckOrigin, inBuffered, guardActive, activeGen, retiredGenAlive, cueKind>>

Next ==
    \/ QueueAutoOutro
    \/ QueueExplicitSoon
    \/ QueueNearNaturalEnd
    \/ ReplaceBeforeMix
    \/ StaleIncomingCompletes
    \/ IncomingBuffersPartial
    \/ IncomingBuffersOverlap
    \/ IncomingWorkerFaults
    \/ OutgoingApproachesEnd
    \/ ArmRunoutGuardAtEdge
    \/ OutgoingEndsUnderGuard
    \/ ScheduleCrossfade
    \/ ScheduleUnderGuard
    \/ BeginMixing
    \/ OutgoingEndsDuringHandoff
    \/ CompleteMix
    \/ CancelQueuedOrMixing
    \/ PauseTransport
    \/ InterruptContext
    \/ InterruptAfterHandoff
    \/ ResumeAfterInterrupt

Spec == Init /\ [][Next]_vars

TypeOK ==
    /\ ctxState \in {"running", "interrupted"}
    /\ outState \in {"playing", "paused", "ended"}
    /\ outBuffered \in {"ahead", "nearEnd", "endedAtTail"}
    /\ phase \in {"idle", "preparing", "scheduled", "mixing", "corrupted"}
    /\ deckOrigin \in {"none", "auto", "explicit"}
    /\ inBuffered \in {"empty", "partial", "overlap"}
    /\ guardActive \in BOOLEAN
    /\ activeGen \in 0..2
    /\ retiredGenAlive \in BOOLEAN
    /\ reportedPlaying \in BOOLEAN
    /\ cueKind \in {"none", "outro", "soon", "tail"}

\* Incoming fader never opens without full overlap PCM buffered.
NoAudibleGap ==
    phase \in {"scheduled", "mixing"} => inBuffered = "overlap"

\* Healthy outgoing audio ahead of the cue is never trapped in an early runout loop.
NoPrematureGuardLoop ==
    outBuffered = "ahead" => ~guardActive

\* A cue near the natural end of the outgoing score can always schedule once incoming
\* overlap PCM is ready, without blocking for nonexistent outgoing audio past endAt.
NaturalEndDoesNotDeadlockCue ==
    (ctxState = "running" /\ phase = "preparing" /\ inBuffered = "overlap" /\ outBuffered = "nearEnd")
        => ENABLED ScheduleCrossfade

\* Playback never flickers false mid-handoff when outgoing ends slightly before j.end,
\* and never stays true while the AudioContext is interrupted.
PlayingReflectsAudibleOutput ==
    /\ (ctxState = "running" /\ phase \in {"scheduled", "mixing"}) => reportedPlaying
    /\ ctxState = "interrupted" => ~reportedPlaying

GuardCarriesReplacement ==
    (phase = "preparing" /\ outState = "ended") => (guardActive /\ reportedPlaying)

\* Replacing an ahead-of-time track disposes the retired worker so it cannot corrupt state.
SingleActiveIncoming ==
    /\ ~retiredGenAlive
    /\ phase # "corrupted"

=============================================================================
