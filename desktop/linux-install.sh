#!/bin/sh
# Copyright (c) 2026 XTE Industries LLC
# SPDX-License-Identifier: MIT

# Run from an extracted release archive as the desktop user.
set -eu
test "$(id -u)" != 0 || { printf '%s\n' 'Run this as your desktop user.' >&2; exit 1; }
cd -P -- "$(dirname -- "$0")"
version=$(cat version)
test -x './Vapor Music'
test -x resources/pty
printf '%s\n' "$version" | grep -Eq '^(0|[1-9][0-9]{0,5})(\.(0|[1-9][0-9]{0,5})){2}$'
data="${XDG_DATA_HOME:-$HOME/.local/share}"
case "$data" in /*) ;; *) data="$HOME/.local/share" ;; esac
root="$data/vapor-music"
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
# Desktop entries first decode value escapes, then parse the quoted Exec
# argument. Escape both layers without interpolating a home path into code.
desktop_value() {
  MUSIC_FIELD="$1" MUSIC_PATH="$2" awk '
    BEGIN {
      path = ENVIRON["MUSIC_PATH"]
      if (ENVIRON["MUSIC_FIELD"] == "exec") {
        quoted = "\""
        for (i = 1; i <= length(path); i++) {
          c = substr(path, i, 1)
          if (c == "\\" || c == "\"" || c == "$" || c == "`") quoted = quoted "\\"
          if (c == "%") quoted = quoted "%"
          quoted = quoted c
        }
        path = quoted "\""
      }
      for (i = 1; i <= length(path); i++) {
        c = substr(path, i, 1)
        if (c == "\\") printf "\\\\"
        else if (c == "\n") printf "\\n"
        else if (c == "\r") printf "\\r"
        else if (c == "\t") printf "\\t"
        else printf "%s", c
      }
    }'
}
exec_path=$(desktop_value exec "$root/current/Vapor Music")
icon_path=$(desktop_value icon "$root/current/resources/AppIcon.png")
cat > "$data/applications/town.vapor.music.desktop" <<LAUNCHER
[Desktop Entry]
Name=Vapor Music
Comment=Edit and play Vapor Music scores
Type=Application
Categories=AudioVideo;Audio;
Exec=$exec_path
Icon=$icon_path
StartupWMClass=Vapor Music
Terminal=false
LAUNCHER
printf 'Open Vapor Music from your applications menu.\n'
