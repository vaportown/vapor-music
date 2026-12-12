# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT
"""Optional DSP tests. Use the environment from docs/vocals.md, without weights."""

import sys
from pathlib import Path
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "voice"))
from build import analyse, RATE
from pronounce import pronunciations
from sing import curve, level_vowels, phrases, remap, render, windows


def event(t, d=.4):
    return dict(t=t, d=d, word="oh", vel=.8, pitch=69, vib=0, bend=0, glide=.09)


class SingerTests(unittest.TestCase):
    def test_dictionary_preserves_order_and_uses_the_default_reading(self):
        self.assertEqual(list(pronunciations(["sky", "read", "fits", "sky"]).items()),
                         [("sky", "skˈI"), ("read", "ɹˈiːd"), ("fits", "fˈɪts")])

    def test_dictionary_requires_valid_words_and_reports_missing_ones(self):
        for labels in ([], ["hey!"], ["x" * 25], ["go"] * 97, ["zzxxyyzz"]):
            with self.assertRaises(ValueError):
                pronunciations(labels)

    def test_vowel_levelling_leaves_final_stops_and_leading_silence_alone(self):
        audio = np.repeat([.04, .15, .19], RATE)
        notes = [event(i, 1) for i in range(3)]
        level_vowels(audio, notes)
        self.assertEqual(audio[0], .04)
        self.assertGreater(audio[RATE // 2], .08)
        self.assertLess(audio[RATE * 5 // 2], .19)
        self.assertEqual(audio[RATE - 1], .04)
        self.assertEqual(audio[-1], .19)

    def test_syllable_timing_does_not_overwrite_neighbours(self):
        notes = [event(0, .08), event(.08), event(.48, .12)]
        sources = [[.3, .45, .6, .71], [.71, .96, 1.2, 1.22], [1.22, 1.4, 1.6, 1.7]]
        end = 0
        for source, target, n in zip(sources, windows(notes, sources, 0, .60), notes):
            self.assertGreaterEqual(target[0], end)
            self.assertEqual(target[1], n["t"])
            self.assertLess(target[1], target[2])
            times = remap(np.linspace(target[0], target[3], 1000), source, target)
            self.assertTrue(np.all(np.diff(times) >= 0))
            end = target[-1]

    def test_final_lag_carries_the_sung_vowel_past_the_bar(self):
        # At 180 bpm a sixteenth on the last step with lag120 starts at 1.37 s.
        line = {"seconds": 4 / 3, "notes": [dict(event(1.37, .08), formant=0)]}
        tone = np.sin(2 * np.pi * 220 * np.arange(RATE) / RATE)
        with patch("sing.load_model", return_value=(None, None)), \
                patch("sing.take", return_value=(tone, [[.1, .11, .6, .62]])):
            audio = render(line, {"oh": "ˈQ"}, None, .9, 1)
        self.assertGreaterEqual(len(audio), round(1.45 * RATE))
        self.assertGreater(np.max(np.abs(audio[round(1.37 * RATE):])), .1)

    def test_gaps_split_phrases_and_glides_land_on_pitch(self):
        notes = [event(0), event(.4), event(2)]
        self.assertEqual([len(g) for g in phrases(notes, {"oh": "ˈQ"})], [2, 1])
        with self.assertRaises(ValueError):
            list(phrases(notes, {}))
        n = dict(notes[0], glideFrom=57, bend=-12)
        np.testing.assert_allclose(curve(n, np.array([0., .1, .4]), 60), [220, 440, 220])

    def test_pulses_match_a_known_period_and_silence_is_rejected(self):
        t = np.arange(RATE // 2) / RATE
        bank = analyse(np.sin(2 * np.pi * 200 * t))
        self.assertAlmostEqual(float(np.median(np.diff(bank["pulses"]))), RATE / 200)
        with self.assertRaises(ValueError):
            analyse(np.zeros(RATE // 2))


if __name__ == "__main__":
    unittest.main()
