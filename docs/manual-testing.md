# Terminal acceptance checklist

Use synthetic images and record the Pi and Node.js versions, terminal, TUI mode, and pass or fail for each check. This checklist covers real terminal behavior; see [Verification scope](verification.md) for automated checks.

## Prepare

From the repository root, run:

```sh
npm ci --ignore-scripts
npm run demo
pi --tui-mode fullscreen -e ./dist/index.js
```

`npm run demo` builds the extension, creates four synthetic images in `.demo/`, and prints their paths. Its output is a renderer demo, not a Pi session. Repeat the keyboard checks in a fresh session with `pi --tui-mode regular -e ./dist/index.js`. Restart Pi after rebuilding; `/reload` may retain older modules.

## In the terminal

- Paste or type two fixture paths on separate lines, including one with a space. Check that both labels appear on one row above the draft in the same order.
- Press **F8** three times. The first press opens the first preview, the second opens the next preview in its place, and the third closes it. The draft stays unchanged. Use **Fn+F8** if your keyboard requires it.
- In fullscreen mode, add all four paths and narrow the window until some labels are offscreen. Click `→` to move forward and `←` to move back. An arrow should appear only when more labels are available in that direction. Check that **F8** brings the newly opened preview's label into view and that clicking an open label closes its preview.
- Type `Compare ./.demo/landscape.png, then "./.demo/with spaces.png".` and confirm that both labels appear. If both the punctuated and unpunctuated paths exist, the literal path should win.
- Remove the path for an open preview and confirm that it closes. Resize the terminal and check that no lines overflow. Run `/reload` without rebuilding, then re-enter the paths and check that the widget does not duplicate.
- After a successful decode, save any draft text you want to keep. Clear the editor, type `/img-preview-status`, wait one second, and submit the command. The last decode result should still be available, but no local paths or filenames should appear.
- Try Pi's **Ctrl+V** bitmap paste and, where supported, drop a local fixture file into the terminal. The extension does not read the clipboard itself.
- Start a fresh session with `PI_IMG_PREVIEW_COLOR=256` and check for `state=active (256)` in `/img-preview-status`. Try `PI_IMG_PREVIEW_COLOR=truecolor` on a terminal that supports 24-bit color. On a white terminal, set `PI_IMG_PREVIEW_BACKGROUND='#ffffff'` and open `with spaces.png` to check transparency.
- Start with `NO_COLOR=1` or `TERM=dumb` and confirm that no preview or labels appear. The status command should report that previews are disabled. The automated submission test checks that text and attachments remain unchanged; no live model request is needed for this checklist.

Only use a current screenshot from a completed terminal run. Crop to the extension, use synthetic fixtures, remove metadata, and check visible paths before sharing.

## Recording the demo GIF

Record a real session only: no composed frames and no simulated motion. If a step does not happen on screen, re-record instead of fixing it afterwards.

1. On macOS, use Terminal with a monospace font and a window about 50 columns by 34 rows. Use all four demo fixtures and narrow the window further if the labels fit on one row without arrows.
2. Start Pi in fullscreen mode from the repository root, as in [Prepare](#prepare).
3. In a separate terminal window, record the Pi content area. Replace `100,100,640,480` with its left, top, width, and height in screen coordinates:

   ```sh
   screencapture -x -v -V30 -R100,100,640,480 take.mov
   ```

   Enter the four fixture paths, press **F8** twice, page the labels, click a label, then click it again to close its preview.
4. Encode the recording and strip metadata:

```sh
mkdir -p assets
ffmpeg -i take.mov -vf "fps=12,scale=896:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5" \
  -loop 0 -map_metadata -1 assets/demo.gif
```

Review the entire GIF before sharing: labels stay on one row, each arrow appears only when there are hidden labels in its direction, and at most one preview is open. Check that no private path or prompt is visible. Keep the GIF under 10 MiB.
