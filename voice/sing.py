# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT
"""Sing one monophonic Emma part into a time-aligned, dry 24-bit WAV."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import wave

import numpy as np
import pyworld
import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from build import files, load_model, RATE

FRAME = .005
VOWELS = frozenset("AIOQWYaeiouæɑɒɔəɛɜɪʊʌᵻɐᵊ")


def phrases(notes, words):
    """Keep neighbouring sounds in a single take for coarticulation."""
    group, length = [], 0
    for note in notes:
        key = note["word"]
        text = words.get(key)
        if not isinstance(text, str) or not 1 <= len(text) <= 40:
            raise ValueError(f"Supply 1 to 40 Kokoro phonemes for {key!r} in --words")
        if not 0 <= note["t"] < 1800 or not 0 < note["d"] <= 16:
            raise ValueError("Use notes up to 16 seconds long within the first 30 minutes")
        if group and (note["t"] - group[-1]["t"] - group[-1]["d"] > .11
                      or note["t"] - group[0]["t"] > 6 or length + len(text) > 140):
            yield group
            group, length = [], 0
        group.append(dict(note, phones=text))
        length += len(text) + 1
    if group:
        yield group


def take(model, voice, notes, speed, seed):
    sentence = " ".join(n["phones"] for n in notes) + "."
    if any(c not in model.vocab for c in sentence):
        raise ValueError(f"Unknown Kokoro phoneme in {sentence!r}")
    key = hashlib.sha256(f"{seed}|{sentence}".encode()).digest()
    torch.manual_seed(int.from_bytes(key[:4], "big"))
    with torch.inference_mode():
        result = model(sentence, voice[len(sentence) - 1], speed, return_output=True)
    x = result.audio.numpy().astype(np.float64)
    # Duration units span two 12.5 ms decoder frames. The first and last
    # tokens bracket the sentence. Kokoro includes three lead-in units.
    times = np.maximum(0, result.pred_dur.numpy().cumsum()[:-1] - 3) * .025
    if len(times) != len(sentence) + 1:
        raise ValueError("The model and pronunciation lengths differ")
    intervals, i = [], 0
    for note in notes:
        text = note["phones"]
        nuclei = [j for j, c in enumerate(text) if c in VOWELS]
        a = nuclei[0] if nuclei else 0
        b = nuclei[-1] + 1 if nuclei else len(text)
        while a and text[a - 1] in "ˈˌ":
            a -= 1
        while b < len(text) and text[b] == "ː":
            b += 1
        end = i + len(text)
        begin = (times[i] + times[i - 1]) / 2 if i else max(0, times[i] - .03)
        stop = (times[end] + times[end + 1]) / 2
        intervals.append([begin, times[i + a], times[i + b], stop])
        i = end + 1
    return x, intervals


def windows(notes, intervals, start, stop):
    """Fit leading sounds before the beat and reserve time for each coda."""
    starts = []
    for i, (n, (a, v, _, _)) in enumerate(zip(notes, intervals)):
        room = n["t"] - start if not i else (n["t"] - notes[i - 1]["t"]) * .4
        starts.append(n["t"] - min(.19, max(0, room), v - a))
    starts.append(stop)
    for i, (n, (_, _, w, b)) in enumerate(zip(notes, intervals)):
        beat = n["t"]
        end = min(starts[i + 1], beat + n["d"])
        yield (starts[i], beat, end - min(b - w, (end - beat) * .38), end)


def remap(t, source, target):
    """Stretch the stable centre. Reserve up to 90 ms for each vowel edge."""
    def knots(a, b, c, d):
        edge = min(.09, .3 * (c - b))
        return [a, b, b + edge, c - edge, c, d]
    return np.interp(t, knots(*target), knots(*source))


def curve(note, t, previous):
    """Move through a consonant, or draw an explicit portamento after it."""
    at = t - note["t"]
    length = note["d"]
    u = np.clip(at / length, 0, 1)
    pitch = note["pitch"]
    if "glideFrom" in note and note["glide"]:
        start, slide = note["glideFrom"], np.clip(at / min(.8 * length, note["glide"]), 0, 1)
    else:
        start, slide = previous, np.clip((at + .034) / .05, 0, 1)
    y = np.clip(2 * u - 1, 0, 1)
    tremble = np.sin(2 * np.pi * at * 5.4) * np.clip((at - .18) / .25, 0, 1)
    midi = (pitch + (start - pitch) * (1 - slide) ** 2
            + note["bend"] * y ** 2 * (3 - 2 * y) + tremble * note["vib"] / 100)
    return np.clip(440 * 2 ** ((midi - 69) / 12), 65, 1350)


def synthesize(notes, source, intervals, bounds):
    """Render an entire phrase in WORLD so adjacent notes share a pulse train."""
    f, time = pyworld.dio(source, RATE, f0_floor=80, f0_ceil=450, frame_period=FRAME * 1000)
    f = pyworld.stonemask(source, f, time, RATE)
    spectrum = pyworld.cheaptrick(source, f, time, RATE)
    air = pyworld.d4c(source, f, time, RATE)
    windows_ = list(windows(notes, intervals, *bounds))
    start = windows_[0][0]
    t = np.arange(0, windows_[-1][-1] - start + .025, FRAME) + start
    f0 = np.zeros(len(t))
    sp = np.full((len(t), spectrum.shape[1]), 1e-12)
    ap = np.ones_like(sp)
    bins = np.arange(sp.shape[1])
    previous = notes[0]["pitch"] - .32
    for n, src, dst in zip(notes, intervals, windows_):
        a, v, w, b = src
        # Move from the duration predictor to the nearest voiced vowel edge.
        pulse = time[(time >= max(a, v - .025)) & (time <= w) & (f > 0)]
        if pulse.size >= 3:
            v = min(pulse[0], v + .07)
            w = max(pulse[-1], w - .06)
        span = (t >= dst[0]) & (t < dst[-1])
        tt = t[span]
        at = remap(tt, (a, v, w, b), dst) / FRAME
        idx = np.clip(at.astype(int), 0, len(time) - 2)
        weight = np.clip(at - idx, 0, 1)[:, None]
        voiced = f[idx + (weight[:, 0] > .5).astype(int)] > 0
        pitch = curve(n, tt, previous)
        previous = n["pitch"] + n["bend"]
        f0[span] = pitch * voiced
        ap[span] = (1 - weight) * air[idx] + weight * air[idx + 1]
        envelope = (1 - weight) * spectrum[idx] + weight * spectrum[idx + 1]
        # Keep the first resonance in reach of the fundamental up high. Leave
        # breath and unvoiced consonants at their spoken spectral envelope.
        shift = 2 ** (n["formant"] / 12) * np.clip((pitch / 405) ** .35, 1, 1.42)
        for j in np.flatnonzero(voiced):
            if shift[j] != 1:
                envelope[j] = np.interp(bins / shift[j], bins, envelope[j], right=1e-12)
        # Nudge the vowel toward a common level. Consonants keep their dynamics.
        power = envelope.sum(axis=1)
        reference = np.median(power[voiced]) if voiced.any() else 1
        even = np.where(voiced, np.clip((reference / np.maximum(power, 1e-12)) ** .6, .4, 5), 1)
        sp[span] = envelope * (even * n["vel"] ** 2)[:, None]
    audio = pyworld.synthesize(f0, sp, np.clip(ap, 0, 1), RATE, FRAME * 1000)
    audio = audio[:round((windows_[-1][-1] - start) * RATE)]
    fade = min(len(audio) // 3, round(RATE * .006))
    if fade:
        audio[:fade] *= np.linspace(0, 1, fade)
        audio[-fade:] *= np.linspace(1, 0, fade)
    return round(start * RATE), audio


def level_vowels(audio, notes):
    """Correct losses from sparse high harmonics without lifting the stops."""
    cores = []
    for i, n in enumerate(notes):
        stop = notes[i + 1]["t"] if i + 1 < len(notes) else len(audio) / RATE
        duration = min(stop - n["t"], n["d"])
        a = round(n["t"] * RATE)
        b = min(len(audio), round((n["t"] + .78 * duration) * RATE))
        if b - a < 96:
            continue
        body = audio[a + (b - a) // 5:b - (b - a) // 5]
        power = np.sqrt(np.mean(body ** 2)) / n["vel"]
        if power > 1e-6:
            cores.append((a, b, power))
    if not cores:
        return
    target = np.median([level for _, _, level in cores])
    for a, b, level in cores:
        gain = np.clip((target / level) ** .65, .58, 2.4)
        edge = min(round(.045 * RATE), (b - a) // 4)
        ramp = .5 - .5 * np.cos(np.linspace(0, np.pi, edge))
        envelope = np.ones(b - a)
        envelope[:edge] = ramp
        envelope[-edge:] = ramp[::-1]
        audio[a:b] *= 1 + (gain - 1) * envelope


def render(line, words, root, speed, seed):
    groups = list(phrases(line["notes"], words))
    # A positive lag or long gate can carry the final vowel beyond the bar.
    last = groups[-1][-1]
    seconds = max(line["seconds"], last["t"] + last["d"])
    samples = np.zeros(math.ceil(seconds * RATE))
    model, voice = load_model(root)
    for i, notes in enumerate(groups):
        source, intervals = take(model, voice, notes, speed, seed)
        edge = groups[i + 1][0]["t"] if i + 1 < len(groups) else seconds
        start = groups[i - 1][-1] if i else None
        left = start["t"] + start["d"] if start else 0
        at, audio = synthesize(notes, source, intervals, (left, edge))
        length = min(len(audio), len(samples) - at)
        samples[at:at + length] += audio[:length]
    level_vowels(samples, line["notes"])
    peak = np.max(np.abs(samples))
    if not np.isfinite(peak) or peak < 1e-6:
        raise ValueError("The vocal take has no usable signal")
    return samples * (.88 / peak)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("score", type=Path, help="Text file with a v19 score or URL")
    parser.add_argument("--part", required=True)
    parser.add_argument("--model-dir", required=True, type=Path)
    parser.add_argument("--words", type=Path, help="Extra syllables and their Kokoro phonemes")
    parser.add_argument("--speed", type=float, default=.9)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if args.out.exists() or not .6 <= args.speed <= 1.3:
        parser.error("Choose an unused output file and a speed between 0.6 and 1.3")
    task = subprocess.run(["node", str(HERE / "line.mjs"), args.part],
                          input=args.score.read_bytes(), stdout=subprocess.PIPE, check=True)
    words = json.loads((HERE / "words.json").read_text(encoding="utf-8"))
    if args.words:
        extra = json.loads(args.words.read_text(encoding="utf-8"))
        if not isinstance(extra, dict):
            parser.error("Use a JSON object with one entry per syllable")
        words.update(extra)
    files(args.model_dir, False)
    audio = render(json.loads(task.stdout), words, args.model_dir, args.speed, args.seed)
    frames = np.rint(audio * 8388607).astype("<i4").view("u1").reshape(-1, 4)[:, :3].tobytes()
    with args.out.open("xb") as stream, wave.open(stream, "wb") as wav:
        wav.setparams((1, 3, RATE, 0, "NONE", "NONE"))
        wav.writeframes(frames)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
