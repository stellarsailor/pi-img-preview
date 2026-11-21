# pi-img-preview

Image previews directly inside the Pi editor, without relying on Kitty, iTerm2, or any terminal-specific graphics protocol. Image paths in the [Pi coding agent](https://pi.dev) editor become one-line labels above your draft. Open one preview at a time with **F8**, or click a label in Pi's fullscreen mode.

**Status:** 0.1.0 is unreleased. Targets macOS and Linux with Node.js 22.19+; developed against Pi 1.5.2. Native Windows paths are not supported by this extension.

## Try it

From a source checkout:

```sh
npm ci --ignore-scripts
npm run build
pi -e ./dist/index.js
```

`-e` loads the extension for this run only. To keep the checkout installed, build it first, then use `pi install /absolute/path/to/checkout`. Remove it with `pi remove /absolute/path/to/checkout`. Restart Pi after rebuilding or upgrading: `/reload` on the tested Pi version can keep older imported modules in memory.

## Use it

1. Paste an image with Pi's existing **Ctrl+V**, drop a local image file into the terminal, or type its path.
2. Press **F8** to open the first preview. Press it again for the next image, and once more after the last image to close it. On keyboards with media keys, use **Fn+F8** if needed.
3. In fullscreen mode, you can also click a label to toggle it. When the labels are too wide for the terminal, `←` and `→` appear at the ends of the row and page through them. Pi's regular mode leaves the mouse to the terminal; use **F8** there.

Illustration of the controls, with the image area omitted:

```text
[expanded image]
▾ landscape.png  ▸ portrait.png  ▸ with spaces.png  ▸ tiny.png
```

Labels sit side by side in draft order, and only one preview is ever open. A row that does not fit is paged instead of stacking one row per image, so a longer draft never costs the preview a line:

```text
[expanded image]
← ▸ portrait.png  ▾ with spaces.png  →
```

Clicking `←` or `→` pages the labels; clicking a label opens it and clicking the open label closes it. Opening a label with **F8** pages it into view. Up to four images are shown, and previews use the available width and a fixed allowance for the editor and footer. Removing a path or submitting the draft clears its preview. The extension **never rewrites your draft or submission**. It does not read the clipboard or attach images to model requests.

### Path examples

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
'./overview.png''./detail.png'
```

Relative paths use the session working directory. Quote or shell-escape spaces in prose. Finder's unquoted absolute paths with spaces also work on their own lines. No shell commands, variable expansion, or globs are evaluated. If an image name ends in punctuation, the literal path is tried first. Only a missing path can fall back to the unpunctuated name.

For the specific `comappleCloudDocs` spelling sometimes produced by a Finder drop, the preview may use the existing file under `com~apple~CloudDocs`. This recovery only affects the preview. Correct the path in your draft if Pi needs to read that file after submission. Remote URLs are never fetched; over SSH the path must exist on the machine running Pi.

### Missing preview?

Wait for decoding, clear the draft, and run `/img-preview-status`. It reports whether the extension is enabled, the displayed image count, and the last decode result, including whether it used a fallback path. It does not include local paths or filenames.

PNG, JPEG, static WebP, and the first GIF frame are supported by content. SVG, HEIC, animated WebP, and unsupported or unreadable files are skipped. JPEG EXIF orientation is not applied.

## How it renders

Every cell of a preview is one `▀` upper half block: its foreground colour carries the pixel above, its background colour the pixel below. Two SGR colour codes per cell, two image pixels per character, and an escape sequence only when the colour pair changes, so a 90-column terminal can show a 90x50 image without asking the terminal for anything beyond colour. There is no graphics protocol to negotiate and nothing to enable.

That is also the compatibility story, because the only thing that varies is colour depth:

| What the terminal reports | What a preview looks like |
| --- | --- |
| 24-bit colour (`COLORTERM=truecolor`, iTerm2, Kitty, WezTerm, Ghostty, VS Code, Windows Terminal, or `PI_TRUE_COLOR=1`) | close to the source file |
| 256 colours only (Apple Terminal, `screen`/`tmux` without a truecolour hint, unrecognised terminals, or `PI_TRUE_COLOR=0`) | snapped to the xterm palette, so gradients band a little |
| No colour (`NO_COLOR` or `TERM=dumb`) | previews stay off instead of printing colour noise |

`PI_IMG_PREVIEW_COLOR=truecolor|256` overrides the detection, which is conservative on purpose: Apple Terminal is treated as 256 colours even where it reports more, and a multiplexer is not assumed to forward 24-bit colour. So a preview needs three things from a terminal: SGR colour, the `▀` glyph (U+2580, present in the usual monospaced fonts), and enough free rows and columns. Where one of those is missing you get a blank or flat-colour row rather than an image, and nothing else about Pi changes. A preview is ordinary coloured text, so it needs no terminal feature beyond SGR colour.

## Colors and transparency

| Variable | Default | Values |
| --- | --- | --- |
| `PI_IMG_PREVIEW_COLOR` | `auto` | `auto`, `truecolor`, `256` |
| `PI_IMG_PREVIEW_BACKGROUND` | `#1e1e1e` | `#RRGGBB` |

Color mode is detected conservatively: Apple Terminal and unknown terminals default to 256 colors. An explicit override takes precedence over Pi's `PI_TRUE_COLOR=0/1`. Set the background to match your terminal if transparent images look wrong, for example `PI_IMG_PREVIEW_BACKGROUND='#ffffff'` for a white profile. `NO_COLOR` or `TERM=dumb` disables previews.

## Limits and development

- Interactive TUI only. Draft changes are polled every 300 ms; decoding adds to that interval. No clipboard polling, file watchers, or timers in print, JSON, or RPC mode.
- Regular files up to 10 MiB and 16 million pixels. One Photon WASM worker at a time per session, with a 5-second decode deadline. Files are read only and changing files are discarded. These limits are safeguards, not a security sandbox.
- Eight decoded rasters and up to 32 failed decodes are cached separately by path and file metadata. Scanning is limited to 32 candidate paths and drafts of at most 65,536 UTF-16 code units.

```sh
npm run check
npm test
npm run demo
npm pack --dry-run --ignore-scripts
```

Tests use the compiled extension and worker. The demo creates synthetic fixtures and prints the current widget using the same renderer; it is not a screenshot of a Pi session. In a source checkout, see `docs/manual-testing.md` for the terminal acceptance checklist.

[MIT](LICENSE). Image decoding uses [Photon](https://github.com/silvia-odwyer/photon), which is Apache-2.0 licensed. Label layout uses Pi's own TUI width utilities.
