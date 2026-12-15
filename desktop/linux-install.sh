#!/bin/sh
# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT

# Run from an extracted release archive as the desktop user.
set -eu
test "$(id -u)" != 0 || { printf '%s\n' 'Run this as your desktop user.' >&2; exit 1; }
cd -P -- "$(dirname -- "$0")"
version=$(cat version)
test -x './Vapor Music' && test -x resources/pty
printf '%s\n' "$version" | grep -Eq '^(0|[1-9][0-9]{0,5})(\.(0|[1-9][0-9]{0,5})){2}$'
data="${XDG_DATA_HOME:-$HOME/.local/share}"
case "$data" in /*) ;; *) data="$HOME/.local/share" ;; esac
root="$data/vapor-music"
case "$root" in
  *[!a-zA-Z0-9/_.\ -]*) printf '%s\n' 'Use a data directory with letters, numbers, spaces, or punctuation ._-.' >&2; exit 1 ;;
esac
mkdir -p "$root/versions" "$data/applications"
if test -L "$root/current" && test "$(readlink "$root/current")" != "versions/$version"; then
  printf '%s\n' 'A different version is installed. Open Vapor Music to update it.' >&2
  exit 1
fi
if ! test -d "$root/versions/$version"; then
  temp=$(mktemp -d "$root/.install.XXXXXX")
  trap 'rm -rf -- "$temp"' EXIT
  mkdir "$temp/bundle"
  cp -a -- ./. "$temp/bundle/"
  mv -T -- "$temp/bundle" "$root/versions/$version"
  ln -s "versions/$version" "$temp/current"
  mv -Tf -- "$temp/current" "$root/current"
fi
if ! test -L "$root/current"; then
  ln -s "versions/$version" "$root/current"
fi
cat > "$data/applications/town.vapor.music.desktop" <<LAUNCHER
[Desktop Entry]
Name=Vapor Music
Comment=Edit and play Vapor Music scores
Type=Application
Categories=AudioVideo;Audio;
Exec="$root/current/Vapor Music"
Icon=$root/current/resources/AppIcon.png
StartupWMClass=Vapor Music
Terminal=false
LAUNCHER
printf 'Open Vapor Music from your applications menu.\n'
