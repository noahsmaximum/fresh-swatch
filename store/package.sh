#!/bin/sh
# Builds the zip to upload to the Chrome Web Store, with only the extension's own files.
set -e
cd "$(dirname "$0")/.."
version=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' manifest.json)
out="dist/fresh-swatch-$version.zip"
mkdir -p dist
rm -f "$out"
zip -qX "$out" manifest.json newtab.html newtab.css newtab.js names.js icons/16.png icons/32.png icons/48.png icons/128.png
echo "$out"
