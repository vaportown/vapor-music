# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT
"""Optional note decoder tests. Run with NumPy, without weights."""

from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bin"))
import media


def take(guitar, *, frame=24, phase=0, gain=1, octave=1, damping=False):
    # A slightly sharp A3 and its first overtone, with an ambiguous onset
    # while the model reports the same pitch throughout the recording.
    rate, hop = 22050, 256
    t = np.arange(48 * hop - 17) / rate
    again = t >= frame * hop / rate
    angle = 2 * np.pi * 221.5 * t + phase * again
    tone = np.sin(angle) * np.where(again, gain, 1)
    tone += .4 * np.sin(2 * angle) * np.where(again, octave, 1)
    if damping:
        tone *= np.exp(-10 * t)
    audio = np.column_stack([tone, tone]).astype(np.float32) * .1
    activity, hits = np.zeros((2, 48, 88), dtype=np.float32)
    key = 57 - 21
    activity[:, key] = .7
    hits[0, key] = .95
    hits[frame, key] = .7
    with patch.object(media, "predict", return_value=(activity, hits)):
        return media.notes(None, audio, rate, guitar=guitar)


class NoteDecoderTests(unittest.TestCase):
    def test_repluck_at_the_first_and_last_supported_frames(self):
        for frame in (6, 24, 42):
            for change in (dict(phase=2), dict(gain=2, octave=2)):
                with self.subTest(frame=frame, change=change):
                    notes = take(True, frame=frame, **change)
                    self.assertEqual([n["pitch"] for n in notes], [57, 57])
                    self.assertAlmostEqual(notes[1]["start"], frame * 256 / 22050)
                    self.assertLessEqual(notes[0]["end"], notes[1]["start"])
                    self.assertTrue(all(1 <= n["velocity"] <= 127 for n in notes))

    def test_held_string_and_an_octave_above_it(self):
        self.assertEqual(len(take(True)), 1)
        self.assertEqual(len(take(True, octave=3)), 1)
        self.assertEqual(len(take(False, phase=2)), 1)

    def test_tape_hiss_cannot_create_a_note_but_a_quiet_melody_survives(self):
        rate = 22050
        t = np.arange(48 * 256) / rate
        hiss = np.random.default_rng(7).uniform(-.0003, .0003, len(t))
        tone = .0001 * np.sin(2 * np.pi * 220 * t)
        activity, hits = np.zeros((2, 48, 88), dtype=np.float32)
        activity[:, 57 - 21] = .75
        hits[0, 57 - 21] = .7
        with patch.object(media, "predict", return_value=(activity, hits)):
            for sound, want in ((hiss, []), (tone, [57]), (tone + hiss, [57])):
                audio = np.column_stack([sound, sound]).astype(np.float32)
                notes = media.notes(None, audio, rate)
                self.assertEqual([note["pitch"] for note in notes], want)

    def test_a_gradual_decay_keeps_the_predicted_duration(self):
        note, = take(True, damping=True)
        self.assertAlmostEqual(note["end"], (48 * 256 - 17) / 22050)

    def test_a_release_cannot_extend_the_recording_after_resampling(self):
        end = (8192 - .25) / 22050
        note = dict(start=0, end=end, pitch=57, confidence=.8)

        def measure(pitch, position):
            if isinstance(position, slice):
                return np.array([[1., 0.]] * 16 + [[.1, 0.]])
            return np.array([1., 0.])

        media.dynamics([note], measure, guitar=True)
        self.assertLessEqual(note["end"], end)


if __name__ == "__main__":
    unittest.main()
