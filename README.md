# Fresh Swatch

A browser extension for Chrome and Edge that fills every new tab with a freshly generated color palette.

![A new tab showing five named colors with their hex codes](screenshot.png)

Palettes are generated locally. The extension asks for no permissions and makes no network requests.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` or `edge://extensions` and turn on Developer mode.
3. Click **Load unpacked** and choose this folder.

After changing or updating the files, click the reload arrow on the extension's card.

## Use

Click a color to copy its hex code. Point at a color to keep it, see its shades, or move it. Point at **New palette** to open the full options bar, which sets the color harmony and strength, and saves, adjusts and exports palettes.

| Key | Action |
| --- | --- |
| Space | New palette |
| Left arrow | Previous palette |
| C | Copy all five colors |
| S | Save the palette |
| H | Hide or show the controls |

A new tab starts with the cursor in the address bar, so click the page once before using the keys.

Saved palettes and settings are stored in the browser's local storage for the extension.

## How palettes are made

- Colors are built in OKLCH, where equal steps in lightness look equal.
- Each palette follows a harmony. Auto favors a single hue or neighboring hues over strong contrasts.
- The colors share one chroma level, with a slightly stronger accent.
- Light colors lean toward yellow and dark ones toward blue.
- Palettes are redrawn if two colors are too close, in normal vision or in simulated protanopia or deuteranopia.
- New colors are built around the hue of a kept color.

## Files

- `newtab.js`: palette generator and interface
- `names.js`: everyday color names
- `newtab.html`, `newtab.css`: page and styles

Fresh Swatch is an independent project and is not affiliated with Coolors.

## License

[MIT](LICENSE)
