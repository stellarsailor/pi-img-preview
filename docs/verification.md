# Verification scope

- `npm test` builds the extension and exercises the compiled worker. The test suite uses synthetic files and tests quoting, path recovery, decoding limits, caching, editor cleanup, keyboard and mouse handlers, and diagnosis.
- The CI matrix covers macOS and Linux with Node 22 and 24. The workflow's presence is not a claim that those jobs have run.
- `npm pack --dry-run --ignore-scripts` should contain the compiled entry point and worker, package metadata, README, changelog, and license. Terminal fixtures, screenshots, and development notes are not shipped.
- Real terminal mouse input and emulator-specific paste behavior need the checks in [Terminal acceptance checklist](manual-testing.md). Do not count a simulated terminal or old screenshots as acceptance of the current widget.
