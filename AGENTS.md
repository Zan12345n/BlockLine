# Working on BLOCKLINE

These instructions cover the repository. Read [PROJECT_STATUS.md](PROJECT_STATUS.md) for the architecture, release scope and open issues. Use [README.md](README.md) for the first build. Keep player instructions in [work/Host-Readme.txt](work/Host-Readme.txt) in sync with what ships.

## Development workflow

- Run project commands from `work/` unless a command explicitly changes directory. Install the two locked npm dependency sets with `npm ci` and `npm ci --prefix desktop/build --ignore-scripts`. Keep both lockfiles.
- Edit the JS, CSS, HTML template, assets and Go sources. Run `npm run build` to regenerate the client and the Go embed before Go tests. Never hand-edit the bundled page. `node build.cjs test` enables renderer diagnostics for local checks only. Run a production build again before packaging.
- The supported game is the desktop version. Treat the browser entry point as a development aid. Preserve keyboard and mouse controls and windowed and fullscreen play.
- Keep the repository free of generated releases, runtimes, dependency trees, local profiles, real lobby invites, credentials, signing material and Store identity values. The empty `desktop/store/identity.example.json` is the template. Inspect `git diff --cached --stat` and the staged files before publishing.

## When changing the game

- Keep movement and combat rules in `sim.js`. For a networked action, follow it from `main.js` through input encoding, authority checks, prediction and snapshot reconciliation in `arena.js`. Check the corresponding Go room or message validators. Preserve the ten seat IDs and the renderer’s local-player remapping.
- Add a map in `maps.js` and `map-info.js`, register its thumbnail in `build.cjs`, and update `host/main.go` counts, validators, voting, tests and packaging. Author collision and spawn data consistently across graphics settings. Preserve existing map, mode and weapon IDs in saves and network messages.
- Route actions through `Bindings` in `bindings.js`. Clear held input on pause, focus loss and respawn. Scope Windows Alt+Space handling to the active game window. Preserve normal system shortcuts elsewhere.
- Keep the `blockline://game/` origin stable for desktop profiles. Retain the sandbox, context isolation, content policy, narrow preload bridge and IPC sender checks. Keep the Go server lifetime tied to the desktop process. Validate origin, route, capability and message data at network boundaries.
- Keep the invite-only Internet and discoverable LAN flows separate. Use disposable test rooms. Avoid logging live invite links, codes or private network data.

## Verification

Run the relevant checks from `work/`. Report which ones ran and any platform limitations.

| Change | Checks |
| --- | --- |
| Client or gameplay | `npm run build`, `npm test`, then play a solo match. The suite covers simulation, bots, maps, inputs, prediction, weapons and code play. |
| Audio | `node display-audio-check.mjs` checks the synthesized sound buffers. |
| Rooms or server | `(cd host && go test ./...)`. For concurrency changes also run `(cd host && go test -race ./...)` on a supported Go toolchain. |
| Voting | In one terminal run `(cd host && go run . -preview -no-open -port 7396)`. In another run `node votes-live.mjs 7396` from `work/`. Allow a full minute for the timeout tests. Stop the test host afterward. |
| Windows input | Run the simulation below, then check a Windows desktop build with Alt pressed first, Space pressed first, both release orders, held keys, pause, Alt+Tab and Alt+Enter. |
| Packaging | Run `node desktop/build-check.mjs win32` or `node desktop/build-check.mjs linux` against the corresponding staged build. For the installer run `python3 setup-qa/setup-check.py ../output/Blockline-Setup.exe` with 7-Zip on PATH. |

On Linux the native message fixture uses GCC, Node API headers and a simulated Windows message queue. Keep the fixture include directory out of production builds.

```sh
gcc -std=gnu11 -shared -fPIC -Wall -Wextra -Werror -Ialt-qa -I"${NODE_INCLUDE:-/usr/include/node}" -o alt-qa/native.node alt-qa/test-native.c -ldl
node alt-qa/native.cjs
```

The optional `alt-qa/play-check.py` requires Python Playwright, a running, disposable desktop test profile and a loopback debugging port supplied as the first argument. It changes test bindings and exits the app. Keep debugging disabled in player builds.

## Releases

- Review `package-host.py` when adding files. Its CLIENT, SERVER and test lists define the release source ZIP. Update `desktop/build/bundle.mjs` for packaged app files and the install and uninstall manifest in `desktop/Blockline.nsi` for new runtime files.
- Keep the version consistent across npm manifests and locks, client labels, Go banner, NSIS, desktop checks, player instructions and Store kit. Validate dependency pins and include the corresponding license notices.
- The Store kit is tied to one verified portable ZIP digest. Update the digest only after verifying a new release. Store submission, signing and public distribution are separate from building or committing the source.
