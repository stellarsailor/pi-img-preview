# pi-img-preview

Preview local images in the [Pi coding agent](https://pi.dev) editor before you submit a prompt. Image paths become one-line labels above the draft. Open one at a time with **F8**, or click a label in Pi's fullscreen mode. No Kitty or iTerm2 graphics protocol required.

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
3. In fullscreen mode, you can also click a label to toggle it. When several images are in the draft, click the left or right arrow below the preview to move between them. Pi's regular mode leaves the mouse to the terminal; use **F8** there.

Illustration of the controls, with the image area omitted:

```text
[expanded image]
 1/2                                       ▶
▾ screenshot.png
▸ close-up.jpg
```

Up to four images are shown in draft order, with one preview open at a time. Previews use the available width and a fixed allowance for the editor and footer. Removing a path or submitting the draft clears its preview. The extension **never rewrites your draft or submission**. It does not read the clipboard or attach images to model requests.

### Path examples

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
```

Relative paths use the session working directory. Quote or shell-escape spaces in prose. Finder's unquoted absolute paths with spaces also work on their own lines. No shell commands, variable expansion, or globs are evaluated. If an image name ends in punctuation, the literal path is tried first. Only a missing path can fall back to the unpunctuated name.

For the specific `comappleCloudDocs` spelling sometimes produced by a Finder drop, the preview may use the existing file under `com~apple~CloudDocs`. This recovery only affects the preview. Correct the path in your draft if Pi needs to read that file after submission. Remote URLs are never fetched; over SSH the path must exist on the machine running Pi.

### Missing preview?

Wait for decoding, clear the draft, and run `/img-preview-status`. The status shows the loaded source, whether the extension is enabled, the last path and decode result, and the displayed image count. It is local UI output only. Redact paths before sharing it.

PNG, JPEG, static WebP, and the first GIF frame are supported by content. SVG, HEIC, animated WebP, and unsupported or unreadable files are skipped. JPEG EXIF orientation is not applied.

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

[MIT](LICENSE). [Photon](https://github.com/silvia-odwyer/photon), the only runtime dependency, is Apache-2.0 licensed.
