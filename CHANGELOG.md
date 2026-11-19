# Changelog

## 0.1.0 - Unreleased

- Preview local PNG, JPEG, static WebP, and first-frame GIF files above the unmodified Pi editor. Press F8 in regular or fullscreen mode, or click a label or pager arrow in fullscreen mode.
- Recognize quoted, escaped, Finder, and local file URL paths. Try names without trailing sentence punctuation only when the literal path does not exist.
- Keep Finder iCloud path recovery local to the preview. Never transform submitted text or image attachments.
- Decode with a bounded WASM worker, with separate caches for rendered images and failed decodes.
- Add /img-preview-status for local diagnostics without losing the last result when typing the command.
