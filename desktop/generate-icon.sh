#!/usr/bin/env bash
# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT

# Run on macOS with librsvg. Render each resolution from the same curves.
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
icons="$work/AppIcon.iconset"
mkdir "$icons"
for size in 16 32 128 256 512; do
  rsvg-convert -w "$size" -o "$icons/icon_${size}x${size}.png" AppIcon.svg
  rsvg-convert -w "$((size * 2))" -o "$icons/icon_${size}x${size}@2x.png" AppIcon.svg
done
iconutil -c icns -o AppIcon.icns "$icons"
cp "$icons/icon_512x512.png" AppIcon.png
