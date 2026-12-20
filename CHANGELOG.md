# Changelog

## 0.2.0 - 2026-12-19

- Recognize Markdown image and link targets (`![alt](./shot.png)`, `[see](/tmp/a.png)`), parenthesized/bracketed/angle-bracketed paths, CLI flags and `key=value` assignments (`--image=/tmp/a.png`, `src="./a.png"`), and case-insensitive `file://` schemes.
- Replace nearest-neighbor point sampling in `renderHalfBlocks` with area-weighted box resampling so thin UI lines and text strokes stay visible when downscaling screenshots.
- Apply JPEG EXIF orientation (`1`–`8`, both little- and big-endian TIFF headers) during worker decoding so portrait photos render upright.
- Cancel obsolete in-flight worker decodes immediately when a path is removed from the draft or cleared, and start decoding updated draft paths without waiting for the previous worker or poll tick.
- Reserve additional terminal rows dynamically when a multi-line draft grows in the editor instead of assuming a fixed 12-row chrome height.

## 0.1.1 - 2026-11-21

- Add Korean, Japanese, Simplified Chinese, French, Spanish, and Brazilian Portuguese READMEs.
- Document npm installation and align the terminal checklist and package verification with the current behavior.

## 0.1.0 - 2026-11-21

- Preview local PNG, JPEG, static WebP, and first-frame GIF files above the unmodified Pi editor. Press **F8** in regular or fullscreen mode, or click a label in fullscreen mode.
- Show labels for up to four images on one row in draft order. In fullscreen mode, click the edge arrows to page through labels that don't fit.
- Recognize quoted, escaped, Finder, and local file URL paths, including adjacent quoted image paths with no space. Try names without trailing sentence punctuation only when the literal path does not exist.
- Keep Finder iCloud path recovery local to the preview. Never transform submitted text or image attachments.
- Decode with a bounded WASM worker, with separate caches for rendered images and failed decodes.
- Add `/img-preview-status` for local diagnostics without exposing paths or losing the last decode result when typing the command.
