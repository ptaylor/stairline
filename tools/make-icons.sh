#!/usr/bin/env bash
set -euo pipefail

# Rasterise icons/icon.svg into the PNG set the README and (once the app exists)
# the browser need. icons/icon.svg is the single source of the artwork: change
# it, run this, and commit the SVG and the PNGs in one commit.
#
# Requires ImageMagick (`magick`). The SVG deliberately uses flat colours and no
# transforms — ImageMagick's built-in renderer ignores gradients and rotate(),
# and silently draws a rotated group in the wrong place (or not at all).
#
# Generated with Claude Code (deepseek-flash, effort: high), 2026-12-13.

cd "$(dirname "$0")/.."
SVG="icons/icon.svg"
BG="#101b26"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Render once at high resolution, then downscale: this keeps the stroke joins
# and the circle edges clean at every size.
magick -background none -density 288 "$SVG" -resize 1024x1024 "$TMP/base.png"

for size in 64 192 256 512; do
  magick "$TMP/base.png" -resize "${size}x${size}" -depth 8 "icons/icon-${size}.png"
done

# iOS applies its own mask, so the touch icon is full-bleed: the same background
# colour, with the artwork inside the safe area.
magick -size 180x180 "xc:${BG}" \
  \( "$TMP/base.png" -resize 180x180 -resize 86% \) -gravity center -composite \
  -depth 8 PNG32:"icons/apple-touch-icon.png"

# Browsers still ask for /favicon.ico; include the small sizes in one file.
magick "$TMP/base.png" -resize 16x16 "$TMP/favicon-16.png"
magick "$TMP/base.png" -resize 32x32 "$TMP/favicon-32.png"
magick "$TMP/base.png" -resize 48x48 "$TMP/favicon-48.png"
magick "$TMP/favicon-16.png" "$TMP/favicon-32.png" "$TMP/favicon-48.png" \
  "icons/favicon.ico"

echo "wrote:"
ls -1 icons/icon-*.png icons/apple-touch-icon.png icons/favicon.ico
