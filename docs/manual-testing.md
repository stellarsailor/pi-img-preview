# Terminal acceptance checklist

Use synthetic images. Do not paste private paths or credentials. Record the Pi version, Node version, terminal, mode, and pass or fail for each check. A scripted test does not substitute for a real terminal run.

## Prepare

```sh
npm ci --ignore-scripts
npm test
npm run demo
pi --tui-mode fullscreen -e ./dist/index.js
```

Keep the fixture paths printed by the demo. Repeat the keyboard checks with `--tui-mode regular`.

## In the terminal

- Paste or type two fixture paths, including one with a space. Check that two labels appear above the draft.
- Use F8 three times. The first image opens, the second replaces it, and the last preview closes. The draft stays unchanged.
- In fullscreen mode, click the first label, then the right and left pager arrows. Click the open label again to close it. In regular mode, clicks are not required.
- Type a sentence containing an apostrophe and a path followed by a comma or period. Confirm that the right label appears. If both the punctuated and unpunctuated names exist, confirm that the literal name wins.
- Remove a path, resize the terminal, and run /reload. Check that labels update, no lines overflow, and the widget does not duplicate.
- Clear the draft, type /img-preview-status, wait one second, then run it. The last path and decode result should still describe the most recent image.
- Try Pi's existing bitmap paste and, where supported, file drag/drop.
- With a local no-model test harness, submit a draft containing a preview path. Verify that the preview clears and the text and attachments are unchanged. Repeat with NO_COLOR=1.

Only use a current screenshot from a completed terminal run. Crop to the extension, use synthetic fixtures, remove metadata, and check visible paths before sharing.
