# Verification scope

## Automated checks

From the repository root, run the same commands as [CI](../.github/workflows/ci.yml):

```sh
npm ci --ignore-scripts
npm run check
npm test
npm pack --dry-run --ignore-scripts
```

CI runs on macOS and Linux with Node.js 22 and 24. The supported minimum is Node.js 22.19. `npm test` builds the extension before Vitest runs. Tests use synthetic files, exercise the compiled image worker, and cover path parsing and recovery, decoding limits, caching, keyboard and mouse handlers, submission cleanup, and `/img-preview-status`.

## Package contents

Pack from the build produced by `npm test`, or run `npm run build` first. The dry run should list the compiled extension and image worker, `package.json`, all seven READMEs, `CHANGELOG.md`, and `LICENSE`. Tests, the demo script and its fixtures, screenshots, and `docs/` are not shipped. Check the working tree's dry run separately from any version already published on npm.

## Real terminal checks

`npm run demo` prints the widget using the same renderer as the extension, but it does not run Pi. Follow the [Terminal acceptance checklist](manual-testing.md) to verify real keyboard and mouse input, terminal sizing, color modes, and clipboard paste and drag-and-drop behavior. Automated tests and demo output do not replace a real terminal run.
