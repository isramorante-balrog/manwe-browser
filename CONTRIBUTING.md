# Contribuir / Contributing

1. `npm ci` and `npm start` (Node 24 or later).
2. Add or adjust a test for what you change.
3. Run `npm run check`, `npm run build`, `npm run test:e2e` and `npm run test:claude` before opening a pull request. On a Linux without a screen, put `xvfb-run -a` in front of the last two. `ONLY=word` runs only the tests whose name has that word.
4. Every visible text goes through `L('español', 'English')`.
5. Describe the change in `CHANGELOG.md`. The release notes come from there.
6. After changing a shipped dependency, run `npm run notices`. After changing the interface, `node scripts/shots.mjs docs/img` takes the pictures again (Linux, with ffmpeg).

| Folder | Contents |
|---|---|
| `src/main` | Window, tabs, ads, permissions, downloads, calls, schedule. The only code with access to the system |
| `src/main/claude` | The API: agent loop, browser tool, prices and limits, projects, folder |
| `src/main/native` | Speech recognition, in its own process |
| `src/preload/page.ts` | Runs apart in every frame: hides ads, reads and touches the page for Claude |
| `src/renderer` | Interface |
| `src/shared` | Types and rules without access to the system |
| `test/e2e` | Drive the real browser against a small web and a stand-in for the Claude API |

`npm run test:call` needs the speech model: `node scripts/speech-model.mjs speech`, then set `MANWE_SPEECH` to that folder and `MANWE_VOICE` to its `en.wav`.
