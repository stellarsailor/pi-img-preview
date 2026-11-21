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

- Paste or type two fixture paths, including one with a space. Check that both labels appear side by side on one row above the draft.
- Use F8 three times. The first image opens, the second replaces it, and the last preview closes. The draft stays unchanged.
- In fullscreen mode, click the first label, then the `←` and `→` arrows at the ends of the label row, which only appear once the names are cut off. Narrow the terminal until the arrows appear, open a label with F8, and check that its own label is paged into view. Click the open label again to close it. In regular mode, clicks are not required.
- Type a sentence containing an apostrophe and a path followed by a comma or period. Confirm that the right label appears. If both the punctuated and unpunctuated names exist, confirm that the literal name wins.
- Remove a path, resize the terminal, and run /reload. Check that labels update, no lines overflow, and the widget does not duplicate.
- Clear the draft, type /img-preview-status, wait one second, then run it. The last decode result should remain available without showing any local paths or filenames.
- Try Pi's existing bitmap paste and, where supported, file drag/drop.
- With a local no-model test harness, submit a draft containing a preview path. Verify that the preview clears and the text and attachments are unchanged. Repeat with NO_COLOR=1.

Only use a current screenshot from a completed terminal run. Crop to the extension, use synthetic fixtures, remove metadata, and check visible paths before sharing.

## Recording the demo GIF

Record a real session only: no composed frames and no simulated motion. If a step does not happen on screen, re-record instead of fixing it afterwards.

1. Terminal.app, Pro profile, Menlo 13, a window about 70 columns by 34 rows, and three synthetic fixtures whose names overflow that width so the paging arrows are on camera.
2. `pi --tui-mode fullscreen -e ./dist/index.js` in the fixture directory.
3. Record the content area with `screencapture -x -v -V 30 -R<x,y,w,h> take.mov`, then type the three paths, press F8 twice, page the labels, click a label, and click it again to close it.
4. Encode it and strip metadata:

```sh
ffmpeg -i take.mov -vf "fps=12,scale=896:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5" \
  -loop 0 -map_metadata -1 assets/demo.gif
```

Review the entire GIF before committing: the labels stay on one row, the arrows swap ends when the names are cut off, one preview is open at a time, and no private path or prompt is visible. Keep it under GitHub's 10 MiB image limit.
