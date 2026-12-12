# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT
"""Build a local bank of pitch-marked British English syllables with Kokoro."""

import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.request import urlopen

MODEL = "hexgrad/Kokoro-82M"
REVISION = "f3ff3571791e39611d31c381e3a41a3af07b4987"
DIGESTS = {
    "config.json": "5abb01e2403b072bf03d04fde160443e209d7a0dad49a423be15196b9b43c17f",
    "kokoro-v1_0.pth": "496dba118d1a58f5f3db2efc88dbdc216e0483fc89fe6e47ee1f2c53f18ad1e4",
    "voices/bf_emma.pt": "d0a423deabf4a52b4f49318c51742c54e21bb89bbbe9a12141e7758ddb5da701",
}
RATE = 24000


def files(root, fetch):
    for name, expected in DIGESTS.items():
        path = root / name
        if fetch and not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            url = f"https://huggingface.co/{MODEL}/resolve/{REVISION}/{name}"
            with tempfile.TemporaryFile(dir=path.parent) as temp:
                with urlopen(url, timeout=120) as response:
                    while block := response.read(1 << 20):
                        temp.write(block)
                        if temp.tell() > 350_000_000:
                            raise ValueError("Model file exceeds the download limit")
                temp.seek(0)
                if hashlib.file_digest(temp, "sha256").hexdigest() != expected:
                    raise ValueError(f"Download failed verification for {name}")
                temp.seek(0)
                with path.open("xb") as out:
                    while block := temp.read(1 << 20):
                        out.write(block)
        if not path.is_file():
            raise ValueError(f"Missing {name}. Run with --fetch to cache the stock voice.")
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"Wrong digest for {name}. Select another model folder.")


def analyse(audio):
    """Measure the vowel and align one pulse per period for overlap-add."""
    import numpy as np
    import pyworld as world

    x = audio.astype(np.float64)
    x -= x.mean()
    # Ignore quiet lead-in and room tone. Preserve fricatives and stop releases.
    env = np.sqrt(np.convolve(x * x, np.ones(120) / 120, mode="same"))
    edges = np.flatnonzero(env > env.max() * 0.028)
    if len(edges) < 1200:
        raise ValueError("Too little sound for a syllable")
    x = x[max(0, edges[0] - 180):edges[-1] + 240]
    if not 1200 <= len(x) <= RATE * 2:
        raise ValueError("Use one syllable per sample")
    x /= np.max(np.abs(x))
    f0, time = world.dio(x, RATE, f0_floor=85, f0_ceil=460, frame_period=5)
    pitch = world.stonemask(x, f0, time, RATE)
    frames = np.flatnonzero(pitch > 0)
    if not frames.size:
        raise ValueError("The syllable needs a voiced vowel")
    # A stop or a puff of air can also register as voiced. Pick the run with
    # the most energy, bridging at most two missing 5 ms frames.
    runs = np.split(frames, np.flatnonzero(np.diff(frames) > 3) + 1)
    run = max(runs, key=lambda a: np.sum(x[a[0] * 120:(a[-1] + 1) * 120] ** 2))
    start, end = int(run[0]) * 120, min(len(x), int(run[-1]) * 120)
    peaks = np.abs(x[start:end])
    if len(peaks) < 960:
        raise ValueError("Vowel shorter than 40 ms. Try a slower take.")
    anchor = int(peaks.argmax()) + start
    polarity = np.sign(x[anchor])
    points = time[run] * RATE
    periods = RATE / pitch[run].clip(85, 460)

    def follow(direction):
        pos, result = anchor, []
        while True:
            period = float(np.interp(pos, points, periods))
            target = pos + direction * period
            if target < start or target >= end:
                break
            # Search near the predicted pulse. The distance penalty keeps the
            # marks on the same glottal peak as the vowel changes shape.
            radius = round(period * 0.26)
            candidates = np.arange(max(start, round(target) - radius), min(end, round(target) + radius + 1))
            values = x[candidates] * polarity
            match = values - 0.45 * np.max(np.abs(values)) * ((candidates - target) / radius) ** 2
            pos = int(candidates[match.argmax()])
            result.append(pos)
        return result

    pulses = follow(-1)[::-1] + [anchor] + follow(1)
    if len(pulses) < 6:
        raise ValueError("Too few pitch marks. Try a slower take.")
    # Stop after the last audible consonant. A few takes have a quiet burst
    # of noise after the word that would click on a repeated sixteenth.
    loud = np.flatnonzero(np.abs(x) > 0.125)
    x = x[:max(pulses[-1] + 120, loud[-1] + 420)]
    # Eight-bit logarithmic companding keeps consonants above the noise floor.
    pcm = (128 + np.rint(np.sign(x) * np.log1p(255 * np.abs(x)) * (127 / np.log(256)))).astype('uint8')
    return {"pulses": pulses, "pcm": base64.b64encode(pcm.tobytes()).decode("ascii")}


def load_model(root):
    os.environ["HF_HUB_OFFLINE"] = "1"
    import torch
    from kokoro import KModel

    torch.set_num_threads(3)
    model = KModel(repo_id=MODEL, config=str(root / "config.json"),
                   model=str(root / "kokoro-v1_0.pth")).to("cpu").eval()
    voice = torch.load(root / "voices/bf_emma.pt", weights_only=True, map_location="cpu")
    return model, voice


def build(root, words, speed):
    import torch

    model, voice = load_model(root)
    samples = {}
    for name, phones in words.items():
        if not re.fullmatch("[a-z]{1,24}", name) or not isinstance(phones, str) or not 1 <= len(phones) <= 40:
            raise ValueError(f"Use a lowercase label and 1 to 40 phonemes for {name}")
        if any(symbol not in model.vocab for symbol in phones):
            raise ValueError(f"Unknown Kokoro phoneme in {name}")
        # Seed each take separately so adding a word leaves the others alone.
        torch.manual_seed(int.from_bytes(hashlib.sha256(name.encode()).digest()[:4], "big"))
        sentence = phones + "."
        with torch.inference_mode():
            audio = model(sentence, voice[len(sentence) - 1], speed).numpy()
        try:
            sample = analyse(audio)
        except ValueError as error:
            raise ValueError(f"{name} ({phones}) failed. {error}") from error
        pulses = sample["pulses"]
        print(name, len(sample["pcm"]) // 32, "ms,", pulses[0] // 24, "to", pulses[-1] // 24,
              "ms voiced,", len(pulses), "pulses", file=sys.stderr)
        samples[name] = sample
    return {"version": 1, "voice": "bf_emma", "rate": RATE, "samples": samples}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", required=True, type=Path)
    parser.add_argument("--fetch", action="store_true", help="Cache and verify the three pinned files, then exit")
    parser.add_argument("--words", type=Path, default=Path(__file__).with_name("words.json"))
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    files(args.model_dir, args.fetch)
    if args.fetch:
        print("Verified Kokoro and bf_emma")
        return
    if not args.out or args.out.exists():
        parser.error("Choose an unused file name with --out")
    if not 0.6 <= args.speed <= 1.3:
        parser.error("--speed must be between 0.6 and 1.3")
    words = json.loads(args.words.read_text(encoding="utf-8"))
    if not isinstance(words, dict) or not 1 <= len(words) <= 96:
        parser.error("Supply a JSON object with 1 to 96 syllables")
    bank = build(args.model_dir, words, args.speed)
    with args.out.open("x", encoding="utf-8") as out:
        json.dump(bank, out, separators=(",", ":"))
        out.write("\n")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as error:
        sys.exit(str(error))
