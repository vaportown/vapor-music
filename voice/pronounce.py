# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT
"""Look up British English words for an Emma bank or a sung line, offline."""

import argparse
from importlib import resources
import json
from pathlib import Path
import re
import sys


def pronunciations(words):
    if not 1 <= len(words) <= 96:
        raise ValueError("Look up 1 to 96 words at a time")
    if any(not re.fullmatch("[a-z]{1,24}", name) for name in words):
        raise ValueError("Use 1 to 24 lowercase letters per word")
    result = dict.fromkeys(words)
    for file in ("gb_gold.json", "gb_silver.json"):
        entries = json.loads(resources.files("misaki.data").joinpath(file).read_text(encoding="utf-8"))
        for name in result:
            if result[name]:
                continue
            value = entries.get(name)
            if isinstance(value, dict):
                value = value.get("DEFAULT")
            if isinstance(value, str) and 1 <= len(value) <= 40:
                result[name] = value
        if all(result.values()):
            break
    missing = [word for word, value in result.items() if not value]
    if missing:
        raise ValueError("Supply phonemes by hand for " + ", ".join(missing))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("word", nargs="+", help="One lowercase word per argument")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    result = pronunciations(args.word)
    with args.out.open("x", encoding="utf-8") as stream:
        json.dump(result, stream, ensure_ascii=False, indent=2)
        stream.write("\n")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as error:
        sys.exit(str(error))
