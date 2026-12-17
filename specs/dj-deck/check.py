# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT

"""Check DualDeckTransition.tla and implementation traces with Everystate v0.4.6."""

import argparse
import hashlib
import json
from pathlib import Path
import platform
import subprocess
import tarfile
import tempfile
from time import perf_counter


HERE = Path(__file__).resolve().parent
MODEL = "DualDeckTransition.tla"
VERSION = "0.4.6"
ASSETS = {
    ("Darwin", "arm64"): ("darwin-arm64", "2a2d6dbc216a694699d295b882d2448d16b4dcf11b97da4ed2f2d35c09991bc4"),
    ("Darwin", "x86_64"): ("darwin-x64", "1f59512d078e848a1b706e5853e153270e7e1b594d8f54e2320dec29618bedac"),
    ("Linux", "aarch64"): ("linux-arm64", "e659464dd94eb3176a2406ade913e3ee70b04c70a509f089d884996189fb1534"),
    ("Linux", "x86_64"): ("linux-x64", "aa98e9503c5f44e75746a0cbe6521a17f1f31537fef62820beb4550db4d12c9f"),
}
REGRESSIONS = (
    ("WithoutOverlapBuffer.cfg", "NoAudibleGap", "partial-overlap-wait"),
    ("WithoutPrematureLoopGuard.cfg", "NoPrematureGuardLoop", "ahead-outro-blend"),
    ("WithoutNaturalEndSchedule.cfg", "NaturalEndDoesNotDeadlockCue", "natural-end-cue"),
    ("WithoutTailPlayingHold.cfg", "PlayingReflectsAudibleOutput", "tail-end-during-mix"),
    ("WithoutGuardTransfer.cfg", "GuardCarriesReplacement", "replace-under-guard"),
    ("WithoutStaleWorkerFence.cfg", "SingleActiveIncoming", "replace-before-mix"),
)
TRACES = (
    "ahead-outro-blend",
    "drum-pickup",
    "partial-overlap-wait",
    "natural-end-cue",
    "tail-end-during-mix",
    "replace-before-mix",
    "runout-guard-recovery",
    "replace-under-guard",
    "interrupt-and-resume",
    "interrupt-after-handoff",
    "late-room-tail",
    "pause-under-guard",
    "interrupt-under-guard",
)


def download_checker(directory):
    target, digest = ASSETS[(platform.system(), platform.machine())]
    filename = f"everystate-{target}.tar.gz"
    archive = directory / filename
    url = f"https://github.com/mattzcarey/everystate/releases/download/v{VERSION}/{filename}"
    subprocess.run(
        ["curl", "-fsSL", "--connect-timeout", "10", "--max-time", "30", "--retry", "1",
         "--output", archive, url],
        check=True,
        timeout=65,
    )
    if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
        raise RuntimeError(f"SHA-256 mismatch for {filename}")
    checker = directory / "everystate"
    with tarfile.open(archive, "r:gz") as package:
        with package.extractfile("everystate") as executable:
            checker.write_bytes(executable.read())
    checker.chmod(0o700)
    return checker


def expect(checker, args, exit_codes, statuses, name=None):
    run = subprocess.run(
        [checker, *args, MODEL], cwd=HERE, capture_output=True, text=True, timeout=15
    )
    try:
        verdict = json.loads(run.stdout)
    except json.JSONDecodeError:
        verdict = {}
    if (
        run.returncode not in exit_codes
        or verdict.get("status") not in statuses
        or (name is not None and verdict.get("name") != name)
    ):
        command = " ".join(str(arg) for arg in args)
        raise RuntimeError(
            f"everystate {command}: expected {statuses} {name or ''} (exit {exit_codes}), "
            f"got exit {run.returncode}\n{run.stdout}{run.stderr}"
        )
    return verdict


def check(checker, traces):
    version = subprocess.check_output([checker, "--version"], text=True, timeout=10).strip()
    if version != f"everystate {VERSION}":
        raise RuntimeError(f"Expected everystate {VERSION}, got {version}")

    result = expect(checker, ["-json"], {0}, {"ok"})
    print(f"DualDeckTransition passes across {result['distinct']} distinct states ({result['generated']} generated).")
    for config, invariant, _ in REGRESSIONS:
        result = expect(checker, ["-json", "-config", config], {12}, {"invariant"}, invariant)
        steps = " -> ".join(step["action"] for step in result["trace"][1:])
        print(f"{config}: {invariant} counterexample ({steps})")

    if traces is None:
        return
    for name in TRACES:
        trace = traces / f"{name}.json"
        result = expect(checker, ["conform", "-json", "-trace", trace], {0}, {"conforms"})
        if result["matched"] < 2 or result["ignored"] != 0:
            raise RuntimeError(f"{trace}: expected initial state and observed transitions")
        print(f"{trace.name}: {result['matched']} observations conform.")
    for config, _, name in REGRESSIONS:
        if config == "WithoutOverlapBuffer.cfg":
            continue
        trace = traces / f"{name}.json"
        args = ["conform", "-json", "-config", config, "-trace", trace]
        expect(checker, args, {12, 20}, {"invariant", "mismatch"})
        print(f"{config}: {trace.name} rejected as expected under disabled guard.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checker", type=Path, help="use an existing Everystate 0.4.6 executable")
    parser.add_argument("--traces", type=Path, help="check traces from VAPOR_MUSIC_TRACE_DIR")
    args = parser.parse_args()
    traces = args.traces.resolve() if args.traces is not None else None
    start = perf_counter()
    with tempfile.TemporaryDirectory(prefix="vapor-music-everystate-") as directory:
        checker = args.checker.resolve() if args.checker else download_checker(Path(directory))
        check(checker, traces)
    print(f"Dual-deck model checks completed in {perf_counter() - start:.2f}s.")


if __name__ == "__main__":
    main()
