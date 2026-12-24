#!/bin/sh
# Builds the installable folder and a zip. validate.js is copied from the site, so the check digit has one source.
set -e
cd "$(dirname "$0")"
out="${1:-dist}/mosdit-extension"
rm -rf "$out" "$out.zip"; mkdir -p "$out"
cp manifest.json background.js vault.js fill.js popup.html popup.css popup.js "$out/"
cp ../assets/validate.js "$out/"
(cd "$out/.." && zip -qr mosdit-extension.zip mosdit-extension)
echo "$out"
