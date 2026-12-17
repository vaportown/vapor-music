# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT
"""Offline model inference for 'vapor-music media'. Called in an isolated directory."""

from fractions import Fraction
import hashlib
from importlib import metadata
import json
import math
import sys

MODELS = {
    "2c3c1d144bfa61ad236e92e169c13535c880469a12a047d4e73451f2c059a0ec": "basic-pitch",
    "d9fa14133cfcc034a6758923bb3a8ca9f8dfd0b582134643bbf83f72c17576dd": "demucs",
    "d2a1745f0744721f6b8ca5bf469b67c651ea5ed1b52998cab033b2158609d411": "demucs-6s",
}
TOOLS = {
    "numpy": "2.5.4", "scipy": "1.17.1", "onnxruntime": "1.31.0",
    "demucs": "4.1.0", "torch": "2.14.1", "safetensors": "0.8.0",
}


def fail(message):
    raise SystemExit("Music: " + message)


def load_separator(data):
    from demucs.htdemucs import HTDemucs
    import safetensors.torch
    import torch

    torch.set_num_threads(2)
    torch.set_num_interop_threads(1)
    torch.manual_seed(0)
    # The digest covers both parameters and weights. Construct a fixed class.
    # Neither Python pickle nor a dynamic import from the header is needed.
    length = int.from_bytes(data[:8], "little")
    header = json.loads(data[8:8 + length])["__metadata__"]
    config = json.loads(header["kwargs"])
    segment = config["segment"]
    config["segment"] = Fraction(segment["numerator"], segment["denominator"])
    model = HTDemucs(**config)
    model.load_state_dict(safetensors.torch.load(data), strict=True)
    return model.eval()


def resample(samples, rate, target):
    if rate == target:
        return samples
    from scipy.signal import resample_poly

    return resample_poly(samples, target, rate, axis=0, window=("kaiser", 8.0))


def separate(model, audio, rate):
    import numpy as np
    from demucs.apply import apply_model
    from scipy.io import wavfile
    import torch

    mix = np.asarray(resample(audio, rate, model.samplerate), dtype=np.float32)
    center = mix.mean(axis=1)
    scale = max(float(center.std()), .2 * float(mix.std()), 1e-7)
    tensor = torch.from_numpy((mix.T - center.mean()) / scale)
    with torch.inference_mode():
        result = apply_model(model, tensor[None], shifts=0, split=True, overlap=.25, num_workers=0)[0]
    # Put unassigned content in "other". The floating-point tracks then
    # reconstruct the original even after sample-rate conversion.
    residual = audio.copy()
    for name, source in zip(model.sources, result):
        if name == "other":
            continue
        estimate = resample(source.numpy().T, model.samplerate, rate)[:len(audio)] * scale
        residual -= estimate
        with open(name + ".wav", "xb") as out:
            wavfile.write(out, rate, estimate)
    with open("other.wav", "xb") as out:
        wavfile.write(out, rate, residual)


def load_pitch(data):
    import onnxruntime as ort

    config = ort.SessionOptions()
    config.intra_op_num_threads = 2
    config.inter_op_num_threads = 1
    return ort.InferenceSession(data, config, providers=["CPUExecutionProvider"])


def predict(model, samples):
    import numpy as np

    # Use windows aligned to the 256-sample FFT hop. Keep the middle
    # 128 frames of each prediction so overlap never accumulates drift.
    hop, frames, margin, window = 256, 128, 22, 43844
    count = math.ceil(len(samples) / hop)
    padded = np.pad(samples, (margin * hop, window))
    activations = np.zeros((2, count, 88), dtype=np.float32)
    keys = ["StatefulPartitionedCall:1", "StatefulPartitionedCall:2"]
    for start in range(0, count, frames):
        value = padded[start * hop:start * hop + window]
        out = model.run(keys, {model.get_inputs()[0].name: value.reshape(1, window, 1)})
        size = min(frames, count - start)
        for i, matrix in enumerate(out):
            activations[i, start:start + size] = matrix[0, margin:margin + size]
    if not np.isfinite(activations).all():
        fail("The model produced invalid pitch estimates. Try an isolated part")
    return activations


PARTIAL_WINDOW = round(.082 * 22050)


def harmonics(samples):
    import numpy as np

    # Project only the requested frames onto the fundamental and octave.
    window = np.hanning(PARTIAL_WINDOW)
    padded = np.pad(samples, (PARTIAL_WINDOW // 2, PARTIAL_WINDOW))
    frames = np.lib.stride_tricks.sliding_window_view(padded, PARTIAL_WINDOW)
    kernels = {}

    def measure(pitch, position):
        if pitch not in kernels:
            hz = 440 * 2 ** ((pitch - 69) / 12)
            wave = np.exp(2j * np.pi * hz / 22050 * np.arange(PARTIAL_WINDOW))
            kernels[pitch] = (np.stack([wave, .5 * wave ** 2]) * window).astype(np.complex64)
        return frames[position] @ kernels[pitch].T

    return measure


def replucked(measure, pitch, frame):
    import numpy as np

    # Compare both partials across the attack. An octave played above a
    # held string can raise one of them without a new pluck on this pitch.
    span = slice((frame - 6) * 256, (frame + 5) * 256, 512)
    a, b, before, at, early, c = measure(pitch, span)
    floor = np.minimum.reduce([abs(b), abs(before), abs(at)])
    louder = np.maximum(abs(early), abs(c)) > 1.35 * floor
    # Extrapolate phase from a and b to c, four 512-sample steps ahead.
    # A quieter pluck can reset the phase even as the amplitude falls.
    expected = b * np.exp(4j * np.angle(b * a.conj()))
    shifted = abs(np.angle(c * expected.conj())) > np.pi / 4
    return np.all(louder | shifted)


def dynamics(events, measure, guitar):
    import numpy as np

    # Pitch salience measures certainty. Use each note's energy for
    # velocity so a chord can have different accents on the same frame.
    if not events:
        return
    strengths = []
    for event in events:
        pitch = event["pitch"]
        at, stop = round(event["start"] * 22050), round(event["end"] * 22050)
        strengths.append(float(np.linalg.norm(measure(pitch, at + PARTIAL_WINDOW // 2))))
        if stop - at < .14 * 22050:
            continue
        # Suppress ringing after a steep release. Inspect the last second
        # of this pitch only, so a held chord cannot hide a single key lift.
        tail = max(at, stop - 22050)
        levels = np.linalg.norm(measure(pitch, slice(tail, stop + 1, 512)), axis=1)
        peak = float(levels.max())
        for i in range(len(levels) - 1, 4, -1):
            if levels[i] >= peak * .55:
                break
            # A plucked string decays while the note is held. Wait for a
            # deeper drop, and keep its damping transient in the note.
            if levels[i] < levels[i - 3] * (.30 if guitar else .53) and levels[i - 3] > peak * .2:
                release = (tail + (i if guitar else i - 2) * 512) / 22050
                event["end"] = min(event["end"], release)
    strong = [level for level, e in zip(strengths, events) if e["confidence"] >= .4]
    reference = max(1e-7, float(np.median(strong or strengths)))
    for event, strength in zip(events, strengths):
        event["velocity"] = min(127, max(1, round(90 * (strength / reference) ** .55)))


def noise_floor(samples, frame):
    import numpy as np

    # The model can turn steady tape hiss into a low note, especially in
    # a long fade. Below -66 dBFS RMS, keep quiet tones by looking for a
    # spectral peak carrying at least 4% of the window's energy. A weak
    # fundamental is fine: an overtone can supply that peak.
    window = samples[frame * 256:frame * 256 + PARTIAL_WINDOW]
    energy = float(window @ window)
    if energy == 0:
        return True
    if energy >= len(window) * .0005 ** 2:
        return False
    peak = np.abs(np.fft.rfft(window, n=2048)[1:]).max()
    return 2 * peak ** 2 < .04 * len(window) * energy


def notes(model, audio, rate, guitar=False):
    import numpy as np

    mono = audio.mean(axis=1)
    if mono.std() < .2 * audio.std():
        mono = audio[:, np.argmax(audio.std(axis=0))]
    if mono.std() < 1e-6:
        return []
    samples = resample(mono, rate, 22050)
    activity, onsets = predict(model, samples)
    period = 256 / 22050
    duration = len(audio) / rate
    measure = harmonics(samples)
    threshold = .45 if guitar else .83
    events = []
    for key in range(88):
        level, hits = activity[:, key], onsets[:, key]
        hot = np.flatnonzero(level >= .28)
        if not len(hot):
            continue
        # Bridge three quiet frames. The onset head places the attack
        # closer to the transient than the first sustained frame does.
        for group in np.split(hot, np.flatnonzero(np.diff(hot) > 4) + 1):
            start, stop = int(group[0]), int(group[-1]) + 1
            if stop - start < 6:
                continue
            low = max(start - 3, 0)
            attack = low + int(hits[low:min(stop, start + 8)].argmax())
            if hits[attack] < .48:
                attack = start
            anchors = [attack]
            # Allow a key to sound again before its tail has decayed.
            # A chord change can produce weak onsets in held tones.
            for i in range(attack + 6, stop - 5):
                if i - anchors[-1] >= 6 and hits[i] >= threshold and hits[i - 1] < hits[i] >= hits[i + 1]:
                    rise = level[i:i + 6].mean() - level[i - 5:i].mean()
                    strong = hits[i] >= .83 and (hits[i] >= .92 or rise > .05)
                    if strong or (guitar and hits[i] + .5 * rise >= .62 and replucked(measure, 21 + key, i)):
                        anchors.append(i)
            for begin, end in zip(anchors, anchors[1:] + [stop]):
                region = level[begin:end]
                onset, peak = float(hits[begin]), float(region.max())
                if end - begin < 4 or (onset < .35 and peak < .48):
                    continue
                if noise_floor(samples, begin):
                    continue
                held = np.flatnonzero(region >= max(.28, (.55 if guitar else .67) * peak))
                if len(held) and held[-1] >= 4:
                    end = min(end, begin + int(held[-1]) + 2)
                events.append(dict(
                    start=begin * period, end=min(duration, end * period), pitch=21 + key,
                    confidence=float(region.mean()) * (.65 + .35 * onset),
                ))
                if len(events) > 50000:
                    fail("Use --from and --to to select a shorter phrase")
    dynamics(events, measure, guitar)
    return events


def main(action, guitar=False):
    versions = {}
    for name in TOOLS:
        try:
            versions[name] = metadata.version(name)
        except metadata.PackageNotFoundError:
            versions[name] = None
    data = sys.stdin.buffer.read(84_025_441)
    if not data and action == "doctor":
        return {"python": sys.version.split()[0], "packages": versions, "tested": TOOLS}
    digest = hashlib.sha256(data).hexdigest()
    engine = MODELS.get(digest)
    if engine is None:
        fail("Unknown model SHA-256. Choose a model listed in docs/media.md")
    pitch = engine == "basic-pitch"
    if action not in ("doctor", "notes" if pitch else "stems"):
        fail("Choose a Basic Pitch model for notes or a Demucs model for stems")
    required = ("numpy", "scipy") + (("onnxruntime",) if pitch else ("demucs", "torch", "safetensors"))
    missing = [name for name in required if not versions[name]]
    if missing:
        fail("Install the missing packages listed in docs/media.md (" + ", ".join(missing) + ")")
    runtime = "onnxruntime" if pitch else "demucs"
    if versions[runtime] != TOOLS[runtime]:
        fail("Use " + runtime + "==" + TOOLS[runtime] + " for this model")
    model = load_pitch(data) if pitch else load_separator(data)
    del data
    info = {"engine": engine, "modelSha256": digest, "packages": {name: versions[name] for name in required}}
    if action == "doctor":
        return info
    from scipy.io import wavfile

    rate, audio = wavfile.read("input.wav", mmap=True)
    if pitch:
        info["events"] = notes(model, audio, rate, guitar)
    else:
        separate(model, audio, rate)
    return info


if __name__ == "__main__":
    try:
        print(json.dumps(main(sys.argv[1], guitar=sys.argv[2:] == ["guitar"]), allow_nan=False))
    except (ImportError, OSError, RuntimeError, ValueError) as error:
        fail("Local model inference failed (" + type(error).__name__ + "). Check the setup in docs/media.md")
